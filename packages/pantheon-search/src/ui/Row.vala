/* One result in the list. */
public class PantheonSearch.Row : Gtk.ListBoxRow {
    public Item item { get; construct; }
    /** The heading above the row; "" for none. */
    public string heading = "";

    public Row (Item item) {
        Object (item: item);
    }

    construct {
        add_css_class ("result");
        focusable = false;

        bool answer = item.section == ANSWER;
        var title = new Gtk.Label (item.title) {
            xalign = 0,
            ellipsize = Pango.EllipsizeMode.END,
            css_classes = {answer ? "answer" : "title"}
        };
        var texts = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) { hexpand = true, valign = Gtk.Align.CENTER };
        if (answer) {
            texts.append (new Gtk.Label (item.subtitle) { xalign = 0, css_classes = {"dim-label", "subtitle"} });
        }
        texts.append (title);
        if (!answer && item.subtitle != "") {
            texts.append (new Gtk.Label (item.subtitle) {
                xalign = 0,
                ellipsize = item.section == FILES ? Pango.EllipsizeMode.MIDDLE : Pango.EllipsizeMode.END,
                css_classes = {"dim-label", "subtitle"}
            });
        }

        var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        if (item.clip != null) {
            box.append (clip_picture (item.clip));
        } else {
            var icon = item.icon ?? new ThemedIcon ("application-default-icon");
            box.append (item.section == FILES ? type_picture (icon) : new Gtk.Image.from_gicon (icon) { pixel_size = 32 });
        }
        box.append (texts);
        var hint = new Gtk.Label (item.verb + "  ↵") { css_classes = {"dim-label", "hint"}, visible = false };
        box.append (hint);
        state_flags_changed.connect (() => hint.visible = Gtk.StateFlags.SELECTED in get_state_flags ());
        child = box;
    }

    /** What stands for a history entry: the image itself, the colour, or the icon of the app it is from. */
    private static Gtk.Widget clip_picture (ClipEntry clip) {
        if (clip.kind == IMAGE) {
            var texture = texture_of (clip);
            if (texture != null) {
                return new TextureView () {
                    texture = texture, cover = true, width_request = 40, height_request = 32,
                    halign = Gtk.Align.CENTER, valign = Gtk.Align.CENTER, css_classes = {"thumbnail"}
                };
            }
        }
        if (clip.kind == COLOR) {
            var swatch = new Swatch (clip.text.strip ()) { width_request = 32, height_request = 32 };
            swatch.valign = Gtk.Align.CENTER;
            return swatch;
        }
        Icon icon = new ThemedIcon (clip.kind == LINK ? "insert-link" : (clip.kind == FILES ? "folder-documents" : "edit-paste"));
        if (clip.kind == FILES) {
            var uris = parse_uris (clip.text);
            if (uris.length == 1) {
                return type_picture (ContentType.get_icon (ContentType.guess (Uri.unescape_string (uris[0]) ?? uris[0], null, null)));
            }
        } else if (clip.app != "") {
            var app = new DesktopAppInfo (clip.app);
            if (app != null && app.get_icon () != null) {
                icon = app.get_icon ();
            }
        }
        return new Gtk.Image.from_gicon (icon) { pixel_size = 32 };
    }

    /* The icon of a file type, drawn by librsvg: GTK's own SVG renderer leaves many of elementary's blank. */
    private static Gtk.Widget type_picture (Icon icon) {
        var display = Gdk.Display.get_default ();
        int scale = 1;
        for (int i = 0; i < display.get_monitors ().get_n_items (); i++) {
            scale = int.max (scale, ((Gdk.Monitor) display.get_monitors ().get_item (i)).scale_factor);
        }
        var file = Gtk.IconTheme.get_for_display (display).lookup_by_gicon (icon, 32, scale, Gtk.TextDirection.NONE, 0).file;
        if (file != null && file.get_path () != null) {
            try {
                var pixbuf = new Gdk.Pixbuf.from_file_at_size (file.get_path (), 32 * scale, 32 * scale);
                return new TextureView () {
                    texture = Gdk.Texture.for_pixbuf (pixbuf), cover = true, width_request = 32, height_request = 32,
                    halign = Gtk.Align.CENTER, valign = Gtk.Align.CENTER
                };
            } catch (Error e) {
                debug ("%s: %s", file.get_path (), e.message);
            }
        }
        return new Gtk.Image.from_gicon (icon) { pixel_size = 32 };
    }

    public static Gdk.Texture? texture_of (ClipEntry clip) {
        var texture = clip.get_data<Gdk.Texture> ("texture");
        if (texture == null) {
            try {
                texture = Gdk.Texture.from_bytes (clip.data["image/png"]);
                // Decoded once, however often the list is filled.
                clip.set_data<Gdk.Texture> ("texture", texture);
            } catch (Error e) {
                debug ("Not an image: %s", e.message);
            }
        }
        return texture;
    }
}

/* A copied colour, as a rounded square of it. */
public class PantheonSearch.Swatch : Gtk.Widget {
    private Gdk.RGBA color = { 0, 0, 0, 1 };

    public Swatch (string code) {
        color.parse (code);
        add_css_class ("thumbnail");
        overflow = Gtk.Overflow.HIDDEN;
    }

    public override void snapshot (Gtk.Snapshot snapshot) {
        snapshot.append_color (color, {{0, 0}, {get_width (), get_height ()}});
    }
}

/* An image at the size of its place. A Gtk.Picture asks for the image's own size, and a screenshot is wider than the
   window. */
public class PantheonSearch.TextureView : Gtk.Widget {
    public bool cover { get; set; default = false; }

    private Gdk.Texture? _texture = null;
    public Gdk.Texture? texture {
        get { return _texture; }
        set {
            _texture = value;
            queue_draw ();
        }
    }

    construct {
        overflow = Gtk.Overflow.HIDDEN;
    }

    public override void snapshot (Gtk.Snapshot snapshot) {
        if (texture == null || get_width () == 0 || get_height () == 0) {
            return;
        }
        double across = (double) get_width () / texture.width;
        double down = (double) get_height () / texture.height;
        double scale = cover ? double.max (across, down) : double.min (1, double.min (across, down));
        float width = (float) (texture.width * scale);
        float height = (float) (texture.height * scale);
        snapshot.append_scaled_texture (texture, Gsk.ScalingFilter.TRILINEAR, {
            {(get_width () - width) / 2, (get_height () - height) / 2}, {width, height}
        });
    }
}
