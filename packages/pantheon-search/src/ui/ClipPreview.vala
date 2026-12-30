/* The selected history entry in full, beside the list. */
public class PantheonSearch.ClipPreview : Gtk.Box {
    /* Laying out a megabyte of text takes seconds, and nobody reads it here. */
    private const int SHOWN = 4000;

    private Gtk.Stack stack = new Gtk.Stack () { vexpand = true, hhomogeneous = false, vhomogeneous = false };
    private Gtk.Label text = new Gtk.Label ("") {
        xalign = 0, yalign = 0, wrap = true, wrap_mode = Pango.WrapMode.WORD_CHAR, selectable = false,
        css_classes = {"preview-text"}
    };
    private TextureView picture = new TextureView ();
    private Gtk.Label about = new Gtk.Label ("") {
        xalign = 0, ellipsize = Pango.EllipsizeMode.END, css_classes = {"dim-label", "subtitle"}
    };

    construct {
        orientation = Gtk.Orientation.VERTICAL;
        spacing = 8;
        add_css_class ("preview");
        stack.add_named (new Gtk.ScrolledWindow () {
            child = text, hscrollbar_policy = Gtk.PolicyType.NEVER, focusable = false
        }, "text");
        stack.add_named (picture, "picture");
        append (stack);
        append (about);
    }

    public void show_entry (ClipEntry? clip) {
        visible = clip != null;
        if (clip == null) {
            return;
        }
        string[] facts = {};
        var app = clip.app == "" ? null : new DesktopAppInfo (clip.app);
        if (app != null) {
            facts += app.get_display_name ();
        }
        facts += relative_time (clip.time, get_real_time () / 1000000);

        var texture = clip.kind == IMAGE ? Row.texture_of (clip) : null;
        if (texture != null) {
            picture.texture = texture;
            stack.visible_child_name = "picture";
            facts += "%d × %d".printf (texture.width, texture.height);
        } else {
            var shown = clip.text;
            if (clip.kind == FILES) {
                string[] paths = {};
                foreach (unowned var uri in parse_uris (clip.text)) {
                    paths += File.new_for_uri (uri).get_parse_name ();
                }
                shown = string.joinv ("\n", paths);
                facts += paths.length == 1 ? "1 item" : "%d items".printf (paths.length);
            } else {
                int characters = shown.char_count ();
                facts += characters == 1 ? "1 character" : "%d characters".printf (characters);
                if (characters > SHOWN) {
                    shown = shown.substring (0, shown.index_of_nth_char (SHOWN)) + "…";
                }
            }
            text.label = shown;
            stack.visible_child_name = "text";
        }
        about.label = string.joinv ("  ·  ", facts);
    }
}
