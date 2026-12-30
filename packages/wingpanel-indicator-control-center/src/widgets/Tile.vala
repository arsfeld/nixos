/*
 * A pill with an icon, a title and a line of state. Clicking it switches the
 * thing; with a page behind it, the arrow at its end opens that.
 *
 * It shows only what show_state was told: a click changes nothing by itself,
 * so a switch the system refused never looks as if it had worked.
 */
public class ControlCenter.Tile : Gtk.Box {
    public string title { get; construct; }
    public bool has_page { get; construct; }

    public signal void toggled ();
    public signal void page_requested ();

    private Gtk.Image image;
    private Gtk.Label detail;
    private Gtk.Button button;

    public Tile (string title, bool has_page = false) {
        Object (title: title, has_page: has_page, orientation: Gtk.Orientation.HORIZONTAL, spacing: 0, width_request: 162);
    }

    construct {
        get_style_context ().add_class ("cc-tile");

        image = new Gtk.Image () {
            pixel_size = 16
        };
        var name = new Gtk.Label (title) {
            xalign = 0,
            ellipsize = Pango.EllipsizeMode.END
        };
        name.get_style_context ().add_class ("cc-title");
        // Width comes from the grid, not the text: a long network name must not widen the panel.
        detail = new Gtk.Label (null) {
            xalign = 0,
            ellipsize = Pango.EllipsizeMode.END,
            width_chars = 1,
            max_width_chars = 1,
            hexpand = true
        };
        detail.get_style_context ().add_class ("cc-detail");

        var text = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            valign = Gtk.Align.CENTER
        };
        text.add (name);
        text.add (detail);
        var content = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 9);
        content.add (image);
        content.add (text);

        button = new Gtk.Button () {
            child = content,
            hexpand = true
        };
        button.get_style_context ().add_class ("cc-main");
        button.clicked.connect (() => toggled ());
        add (button);

        if (has_page) {
            get_style_context ().add_class ("cc-split");
            var arrow = new Gtk.Button.from_icon_name ("pan-end-symbolic", Gtk.IconSize.BUTTON) {
                tooltip_text = "%s options".printf (title)
            };
            arrow.get_accessible ().accessible_name = arrow.tooltip_text;
            arrow.get_style_context ().add_class ("cc-arrow");
            arrow.clicked.connect (() => page_requested ());
            add (arrow);
        }
    }

    public void show_state (bool active, string icon_name, string text) {
        image.icon_name = icon_name;
        detail.label = text;
        detail.tooltip_text = text;
        button.get_accessible ().accessible_name = "%s, %s".printf (title, text);
        if (active) {
            get_style_context ().add_class ("active");
        } else {
            get_style_context ().remove_class ("active");
        }
    }
}
