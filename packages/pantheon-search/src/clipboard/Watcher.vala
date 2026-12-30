/*
 * Records what is copied. Wayland shows the clipboard only to the focused
 * window, and Gala has no protocol for clipboard managers. X11 shows it to
 * everyone, and Mutter mirrors the Wayland clipboard to it whatever has the
 * focus, so this listens on a second, X11, connection to the same session.
 */
public class PantheonSearch.Watcher : Object {
    private const size_t MAX_TEXT = 2 * 1024 * 1024;
    private const size_t MAX_IMAGE = 32 * 1024 * 1024;
    /* Password managers without the secret marker (browser extensions) clear the clipboard after this long, at most. */
    private const int64 CLEARED_WITHIN = 5 * 60;

    public History history { get; construct; }
    public Settings settings { get; construct; }

    private Gdk.Display? display = null;
    private Gdk.Clipboard? clipboard = null;
    private uint generation = 0;
    /* What the last change recorded, if it recorded anything. */
    private ClipEntry? latest = null;

    public Watcher (History history, Settings settings) {
        Object (history: history, settings: settings);
    }

    construct {
        settings.changed["clipboard-history"].connect (update);
        settings.changed["clipboard-retention"].connect (update);
        update ();
        Timeout.add_seconds (60, () => {
            history.expire (now ());
            return Source.CONTINUE;
        });
    }

    private static int64 now () {
        return get_real_time () / 1000000;
    }

    private void update () {
        history.retention = settings.get_int ("clipboard-retention");
        history.expire (now ());
        if (!settings.get_boolean ("clipboard-history")) {
            history.clear ();
            latest = null;
            return;
        }
        if (clipboard != null) {
            return;
        }
        display = Gdk.Display.get_default ();
        if (!(display is Gdk.X11.Display)) {
            // Starts XWayland if nothing else has.
            display = Gdk.X11.Display.open (Environment.get_variable ("DISPLAY"));
        }
        if (display == null) {
            warning ("No X11 display: the clipboard history stays empty");
            return;
        }
        clipboard = display.get_clipboard ();
        clipboard.changed.connect (() => record.begin ());
        message ("Clipboard history: watching %s", display.get_name ());
    }

    private async void record () {
        uint current = ++generation;
        if (!settings.get_boolean ("clipboard-history")) {
            return;
        }
        var types = clipboard.formats.get_mime_types ();
        var previous = latest;
        latest = null;
        if (types == null || types.length == 0) {
            // An app that empties the clipboard shortly after filling it wants what it put there forgotten.
            // It is also empty for a moment between two apps' copies, so this is only true if it stays empty.
            Timeout.add (1000, record.callback);
            yield;
            if (current == generation && previous != null && previous.kind == TEXT
                && now () - previous.time < CLEARED_WITHIN) {
                debug ("The clipboard was cleared: forgetting its last entry");
                history.remove (previous);
            }
            return;
        }
        // An app that does not answer is not given the benefit of the doubt.
        string[]? targets = null;
        try {
            targets = yield read_targets ();
        } catch (Error e) {
            debug ("Targets not read: %s", e.message);
        }
        if (targets == null || current != generation || is_secret (targets)) {
            debug ("Not kept: marked as secret, or gone");
            return;
        }

        // Asked before reading, while the app that copied still has the focus.
        var window = yield Desktop.focused_window ();
        var entry = new ClipEntry () { time = now (), app = window == null ? "" : window.app };
        foreach (unowned var ignored in settings.get_strv ("clipboard-ignored-apps")) {
            if (ignored != "" && entry.app.down ().contains (ignored.down ())) {
                return;
            }
        }

        try {
            if ("text/uri-list" in types || "x-special/gnome-copied-files" in types) {
                unowned var type = "text/uri-list" in types ? "text/uri-list" : "x-special/gnome-copied-files";
                var bytes = yield read (type, MAX_TEXT);
                var uris = bytes == null ? new string[0] : parse_uris (text_of (bytes));
                // A browser's copied link is also a uri-list; that one is text.
                if (uris.length > 0 && uris[0].has_prefix ("file://")) {
                    entry.kind = FILES;
                    entry.text = string.joinv ("\n", uris);
                }
            }
            if (entry.kind != FILES) {
                Bytes? text = null;
                foreach (unowned var type in new string[] {"text/plain;charset=utf-8", "UTF8_STRING", "text/plain", "STRING"}) {
                    if (type in types) {
                        text = yield read (type, MAX_TEXT);
                        break;
                    }
                }
                if (text != null && text_of (text).strip () != "") {
                    entry.text = text_of (text);
                    entry.kind = classify (entry.text);
                    if ("text/html" in types) {
                        var html = yield read ("text/html", MAX_TEXT);
                        if (html != null) {
                            entry.data["text/html"] = html;
                        }
                    }
                } else if ("image/png" in types) {
                    var image = yield read ("image/png", MAX_IMAGE);
                    if (image == null) {
                        return;
                    }
                    entry.kind = IMAGE;
                    entry.data["image/png"] = image;
                } else {
                    return;
                }
            }
        } catch (Error e) {
            debug ("Clipboard not read: %s", e.message);
            return;
        }
        if (current == generation) {
            history.add (entry);
            latest = entry;
        }
    }

    private static string text_of (Bytes bytes) {
        // Not NUL-terminated, and not to be trusted to be UTF-8.
        var text = ((string) bytes.get_data ()).make_valid ((ssize_t) bytes.get_size ());
        return text;
    }

    /* Every name the clipboard is offered under. GDK's own list leaves out those that are not MIME types, and the
       marker of password managers is one of them. */
    private async string[]? read_targets () throws Error {
        var bytes = yield read ("TARGETS", MAX_TEXT);
        if (bytes == null) {
            return null;
        }
        var atoms = (X.Atom*) bytes.get_data ();
        string[] names = {};
        for (int i = 0; i < bytes.get_size () / sizeof (X.Atom); i++) {
            // GDK's lookup survives a number that is no atom; Xlib's would end the process.
            unowned string? name = atoms[i] == 0 ? null : ((Gdk.X11.Display) display).get_xatom_name (atoms[i]);
            if (name != null) {
                names += name;
            }
        }
        return names;
    }

    /* The clipboard as `type`; null if it is empty or larger than `limit`. */
    private async Bytes? read (string type, size_t limit) throws Error {
        string found;
        var stream = yield clipboard.read_async ({type}, Priority.DEFAULT, null, out found);
        var array = new ByteArray ();
        while (true) {
            var chunk = yield stream.read_bytes_async (256 * 1024);
            if (chunk.get_size () == 0) {
                break;
            }
            array.append (chunk.get_data ());
            if (array.len > limit) {
                yield stream.close_async ();
                return null;
            }
        }
        yield stream.close_async ();
        return array.len == 0 ? null : ByteArray.free_to_bytes ((owned) array);
    }
}
