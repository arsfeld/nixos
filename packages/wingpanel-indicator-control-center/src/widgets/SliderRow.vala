/* An icon, a 0 to 100 slider and, with a page behind it, an arrow. */
public class ControlCenter.SliderRow : Gtk.Box {
    public string title { get; construct; }
    public bool has_page { get; construct; }
    /* Whether the icon is a button (mute) rather than only a picture. */
    public bool icon_clickable { get; construct; }
    public double minimum { get; construct; }

    /* Only for changes made by the user, never for set_value. */
    public signal void moved (double value);
    public signal void icon_clicked ();
    public signal void page_requested ();

    private Gtk.Image image;
    private Gtk.Scale scale;
    private Gtk.Button? icon_button = null;
    private bool syncing = false;
    // When the user last moved it. Reports of older values arrive for a moment
    // after that, and would pull the handle back under the pointer.
    private int64 moved_at = 0;
    private uint settle = 0;
    private double reported = 0;

    public SliderRow (string title, bool icon_clickable = false, bool has_page = false, double minimum = 0) {
        Object (title: title, icon_clickable: icon_clickable, has_page: has_page, minimum: minimum,
            orientation: Gtk.Orientation.HORIZONTAL, spacing: 3);
    }

    construct {
        get_style_context ().add_class ("cc-slider");
        image = new Gtk.Image () {
            pixel_size = 16
        };
        if (icon_clickable) {
            icon_button = new Gtk.Button () {
                child = image,
                valign = Gtk.Align.CENTER
            };
            icon_button.get_style_context ().add_class ("cc-icon");
            icon_button.clicked.connect (() => icon_clicked ());
            add (icon_button);
        } else {
            image.get_style_context ().add_class ("cc-icon");
            add (image);
        }

        scale = new Gtk.Scale.with_range (Gtk.Orientation.HORIZONTAL, minimum, 100, 5) {
            draw_value = false,
            hexpand = true,
            tooltip_text = title
        };
        scale.get_accessible ().accessible_name = title;
        scale.value_changed.connect (() => {
            if (syncing) {
                return;
            }
            moved_at = get_monotonic_time ();
            moved (scale.get_value ());
        });
        add (scale);

        if (has_page) {
            var arrow = new Gtk.Button.from_icon_name ("pan-end-symbolic", Gtk.IconSize.BUTTON) {
                tooltip_text = "%s options".printf (title),
                valign = Gtk.Align.CENTER
            };
            arrow.get_accessible ().accessible_name = arrow.tooltip_text;
            arrow.get_style_context ().add_class ("cc-icon");
            arrow.clicked.connect (() => page_requested ());
            add (arrow);
        }
        destroy.connect (() => {
            if (settle != 0) {
                Source.remove (settle);
                settle = 0;
            }
        });
    }

    public void set_icon (string icon_name, string? tooltip = null) {
        image.icon_name = icon_name;
        if (icon_button != null && tooltip != null) {
            icon_button.tooltip_text = tooltip;
            icon_button.get_accessible ().accessible_name = tooltip;
        }
    }

    public void set_value (double value) {
        reported = value;
        if (get_monotonic_time () - moved_at < 400000) {
            if (settle == 0) {
                settle = Timeout.add (450, () => {
                    settle = 0;
                    set_value (reported);
                    return Source.REMOVE;
                });
            }
            return;
        }
        syncing = true;
        scale.set_value (value);
        syncing = false;
    }
}
