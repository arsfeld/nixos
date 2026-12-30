/* Puts a history entry back on the clipboard, and presses Ctrl+V for the user. */
public class PantheonSearch.Paster : Object {
    private const string REMOTE = "org.gnome.Mutter.RemoteDesktop";
    private const string SESSION = "org.gnome.Mutter.RemoteDesktop.Session";
    /* Terminals keep Ctrl+V for the program inside them. */
    private const string[] TERMINALS = {
        "terminal", "ghostty", "ptyxis", "kitty", "alacritty", "foot", "wezterm", "konsole", "xterm", "tilix", "console"
    };

    public static void copy (ClipEntry entry, bool plain = false) {
        Gdk.ContentProvider[] providers = {};
        switch (entry.kind) {
            case IMAGE:
                providers += new Gdk.ContentProvider.for_bytes ("image/png", entry.data["image/png"]);
                break;
            case FILES:
                var uris = entry.text;
                // Files' own type first. Always a copy: a cut must not move the files a second time.
                providers += new Gdk.ContentProvider.for_bytes (
                    "x-special/gnome-copied-files", new Bytes (("copy\n" + uris).data));
                providers += new Gdk.ContentProvider.for_bytes (
                    "text/uri-list", new Bytes ((uris.replace ("\n", "\r\n") + "\r\n").data));
                string[] paths = {};
                foreach (unowned var uri in parse_uris (uris)) {
                    paths += File.new_for_uri (uri).get_parse_name ();
                }
                providers += text_provider (string.joinv ("\n", paths));
                break;
            default:
                if (!plain && "text/html" in entry.data) {
                    providers += new Gdk.ContentProvider.for_bytes ("text/html", entry.data["text/html"]);
                }
                providers += text_provider (entry.text);
                break;
        }
        Gdk.Display.get_default ().get_clipboard ().set_content (new Gdk.ContentProvider.union (providers));
    }

    public static void copy_text (string text) {
        Gdk.Display.get_default ().get_clipboard ().set_text (text);
    }

    private static Gdk.ContentProvider text_provider (string text) {
        var value = Value (typeof (string));
        value.set_string (text);
        return new Gdk.ContentProvider.for_value (value);
    }

    /** Paste into the window that gets the focus back once the launcher is gone. */
    public static async void paste () {
        Desktop.Window? target = null;
        for (int i = 0; i < 20 && target == null; i++) {
            Timeout.add (25, paste.callback);
            yield;
            target = yield Desktop.focused_window ();
        }
        if (target == null) {
            debug ("Nothing has the focus: left on the clipboard");
            return;
        }
        bool terminal = false;
        foreach (unowned var name in TERMINALS) {
            terminal = terminal || target.app.down ().contains (name);
        }
        try {
            // Mutter's own virtual keyboard, the one screen sharing uses.
            var bus = yield Bus.get (BusType.SESSION);
            var reply = yield bus.call (
                REMOTE, "/org/gnome/Mutter/RemoteDesktop", REMOTE, "CreateSession",
                null, new VariantType ("(o)"), DBusCallFlags.NONE, 2000);
            var session = reply.get_child_value (0).get_string ();
            yield bus.call (REMOTE, session, SESSION, "Start", null, null, DBusCallFlags.NONE, 2000);
            uint[] keys = {Gdk.Key.Control_L};
            if (terminal) {
                keys += Gdk.Key.Shift_L;
            }
            keys += terminal ? Gdk.Key.V : Gdk.Key.v;
            for (int i = 0; i < keys.length; i++) {
                yield press (bus, session, keys[i], true);
            }
            for (int i = keys.length - 1; i >= 0; i--) {
                yield press (bus, session, keys[i], false);
            }
            yield bus.call (REMOTE, session, SESSION, "Stop", null, null, DBusCallFlags.NONE, 2000);
            message ("Pasted into %s", target.app);
        } catch (Error e) {
            // It is on the clipboard all the same.
            warning ("Could not paste: %s", e.message);
        }
    }

    private static async void press (DBusConnection bus, string session, uint key, bool down) throws Error {
        yield bus.call (
            REMOTE, session, SESSION, "NotifyKeyboardKeysym", new Variant ("(ub)", key, down),
            null, DBusCallFlags.NONE, 2000);
    }
}
