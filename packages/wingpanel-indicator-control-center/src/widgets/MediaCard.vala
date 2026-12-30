/* What is playing, with its cover and the transport buttons. */
public class ControlCenter.MediaCard : Gtk.Box {
    public Media media { get; construct; }
    public signal void raised ();

    private const int ART = 48;

    private Gtk.Image art;
    private Gtk.Label track;
    private Gtk.Label artist;
    private Gtk.Button previous;
    private Gtk.Button play;
    private Gtk.Button next;
    // What the picture on show was made from, so a slow download cannot replace a newer one.
    private string art_key = "";

    public MediaCard (Media media) {
        Object (media: media, orientation: Gtk.Orientation.HORIZONTAL, spacing: 0);
    }

    construct {
        get_style_context ().add_class ("cc-card");
        no_show_all = true;

        art = new Gtk.Image () {
            pixel_size = 32
        };
        art.set_size_request (ART, ART);
        track = label ("cc-title");
        artist = label ("cc-detail");
        var text = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            valign = Gtk.Align.CENTER
        };
        text.add (track);
        text.add (artist);
        var content = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 9);
        content.add (art);
        content.add (text);
        var open = new Gtk.Button () {
            child = content,
            hexpand = true
        };
        open.get_style_context ().add_class ("cc-main");
        open.clicked.connect (() => {
            if (media.current != null) {
                media.current.raise ();
                raised ();
            }
        });
        add (open);
        open.show_all ();

        previous = control ("media-skip-backward-symbolic", "Previous", "Previous");
        play = control ("media-playback-start-symbolic", "Play", "PlayPause");
        next = control ("media-skip-forward-symbolic", "Next", "Next");

        media.changed.connect (update);
        update ();
    }

    private static Gtk.Label label (string style) {
        var made = new Gtk.Label (null) {
            xalign = 0,
            ellipsize = Pango.EllipsizeMode.END,
            width_chars = 1,
            max_width_chars = 1,
            hexpand = true
        };
        made.get_style_context ().add_class (style);
        return made;
    }

    private Gtk.Button control (string icon, string text, string method) {
        var button = new Gtk.Button.from_icon_name (icon, Gtk.IconSize.BUTTON) {
            valign = Gtk.Align.CENTER,
            tooltip_text = text
        };
        button.get_accessible ().accessible_name = text;
        button.get_style_context ().add_class ("cc-icon");
        button.clicked.connect (() => {
            if (media.current != null) {
                media.current.control (method);
            }
        });
        add (button);
        button.show_all ();
        return button;
    }

    private void update () {
        var player = media.current;
        visible = player != null;
        if (player == null) {
            return;
        }
        var name = player.identity != "" ? player.identity : "Unknown player";
        var by = Model.track_artist (player.metadata);
        track.label = Model.track_title (player.metadata, name);
        artist.label = by != "" ? by : name;
        track.tooltip_text = track.label;
        var playing = player.status == "Playing";
        ((Gtk.Image) play.image).icon_name = playing ? "media-playback-pause-symbolic" : "media-playback-start-symbolic";
        play.tooltip_text = playing ? "Pause" : "Play";
        play.get_accessible ().accessible_name = play.tooltip_text;
        previous.sensitive = player.can_go_previous;
        next.sensitive = player.can_go_next;

        var url = Model.track_art (player.metadata);
        var key = "%s\n%s\n%s".printf (player.bus_name, player.desktop_entry, url ?? "");
        if (key != art_key) {
            art_key = key;
            show_app_icon (player);
            if (url != null) {
                load_art.begin (url, key);
            }
        }
    }

    private void show_app_icon (Player player) {
        Icon icon = new ThemedIcon ("multimedia-audio-player");
        if (player.desktop_entry != "") {
            var app = new DesktopAppInfo (player.desktop_entry + ".desktop");
            icon = app != null && app.get_icon () != null ? app.get_icon () : new ThemedIcon.from_names ({player.desktop_entry, "multimedia-audio-player"});
        }
        art.gicon = icon;
    }

    /* Local files, and remote covers through GVfs. On any failure the app's icon stays. */
    private async void load_art (string url, string key) {
        try {
            var stream = yield File.new_for_uri (url).read_async ();
            var size = ART * scale_factor;
            var picture = yield new Gdk.Pixbuf.from_stream_at_scale_async (stream, -1, size, true);
            if (key != art_key || picture == null) {
                return;
            }
            art.set_from_surface (rounded (picture, size));
        } catch (Error e) {
            debug ("cover: %s", e.message);
        }
    }

    /* The middle square of the picture, with round corners. */
    private Cairo.Surface rounded (Gdk.Pixbuf picture, int size) {
        var surface = new Cairo.ImageSurface (Cairo.Format.ARGB32, size, size);
        var cr = new Cairo.Context (surface);
        var radius = size / 8.0;
        cr.arc (size - radius, radius, radius, -Math.PI / 2, 0);
        cr.arc (size - radius, size - radius, radius, 0, Math.PI / 2);
        cr.arc (radius, size - radius, radius, Math.PI / 2, Math.PI);
        cr.arc (radius, radius, radius, Math.PI, 1.5 * Math.PI);
        cr.close_path ();
        cr.clip ();
        // Scaled to the target height; a picture taller than wide is stretched to fill the width.
        var fill = double.max (1, (double) size / picture.width);
        cr.scale (fill, fill);
        Gdk.cairo_set_source_pixbuf (cr, picture, (size / fill - picture.width) / 2, (size / fill - picture.height) / 2);
        cr.paint ();
        surface.set_device_scale (scale_factor, scale_factor);
        return surface;
    }
}
