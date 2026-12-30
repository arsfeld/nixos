/* What a list row shows. key names the thing it stands for. */
public class ControlCenter.Item : Object {
    public string key { get; construct; }
    public string icon { get; set; default = ""; }
    public string title { get; set; default = ""; }
    public string detail { get; set; default = ""; }
    public bool checked { get; set; default = false; }
    public bool busy { get; set; default = false; }
    public bool locked { get; set; default = false; }

    public Item (string key) {
        Object (key: key);
    }

    public string fingerprint () {
        return string.joinv ("\x1f", {key, icon, title, detail, checked.to_string (), busy.to_string (), locked.to_string ()});
    }
}

/*
 * A second level of the panel: a header with a way back, a list and a link to
 * System Settings.
 */
public class ControlCenter.Page : Gtk.Box {
    public string title { get; construct; }
    /* Where the last row leads, and what it calls that; null for no such row. */
    public string? settings_uri { get; construct; }
    public string? settings_name { get; construct; }

    public signal void back ();
    public signal void chosen (string key);
    public signal void settings_requested (string uri);

    /* In the header; hidden until it is connected to something. */
    public Gtk.Switch toggle { get; private set; }
    public signal void toggled ();

    private Gtk.Box list;
    private Gtk.Label placeholder;
    private string shown = "\x1e";
    private bool syncing = false;

    public Page (string title, string? settings_uri = null, string? settings_name = null) {
        Object (title: title, settings_uri: settings_uri, settings_name: settings_name, orientation: Gtk.Orientation.VERTICAL, spacing: 0);
    }

    construct {
        var back_button = new Gtk.Button.from_icon_name ("go-previous-symbolic", Gtk.IconSize.BUTTON) {
            tooltip_text = "Back"
        };
        back_button.get_accessible ().accessible_name = "Back";
        back_button.get_style_context ().add_class ("cc-icon");
        back_button.clicked.connect (() => back ());

        var heading = new Gtk.Label (title) {
            xalign = 0,
            hexpand = true
        };
        heading.get_style_context ().add_class ("cc-heading");

        toggle = new Gtk.Switch () {
            valign = Gtk.Align.CENTER,
            no_show_all = true
        };
        toggle.get_accessible ().accessible_name = title;
        // Follows the service, like the tiles: true stops GTK from moving it by itself.
        toggle.state_set.connect (() => {
            if (!syncing) {
                toggled ();
            }
            return true;
        });

        var header = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6);
        header.get_style_context ().add_class ("cc-header");
        header.add (back_button);
        header.add (heading);
        header.add (toggle);
        add (header);

        list = new Gtk.Box (Gtk.Orientation.VERTICAL, 0);
        placeholder = new Gtk.Label (null) {
            no_show_all = true,
            wrap = true,
            justify = Gtk.Justification.CENTER,
            max_width_chars = 30
        };
        placeholder.get_style_context ().add_class ("cc-placeholder");
        placeholder.get_style_context ().add_class (Gtk.STYLE_CLASS_DIM_LABEL);
        var body = new Gtk.Box (Gtk.Orientation.VERTICAL, 0);
        body.add (list);
        body.add (placeholder);
        add (new Gtk.ScrolledWindow (null, null) {
            child = body,
            hscrollbar_policy = Gtk.PolicyType.NEVER,
            propagate_natural_height = true,
            max_content_height = 330
        });

        if (settings_uri != null) {
            add (new Gtk.Separator (Gtk.Orientation.HORIZONTAL));
            var link = new Gtk.Button.with_label ("%s Settings…".printf (settings_name ?? title));
            ((Gtk.Label) link.get_child ()).xalign = 0;
            link.get_style_context ().add_class ("cc-row");
            link.clicked.connect (() => settings_requested (settings_uri));
            add (link);
        }
    }

    public void show_toggle (bool on) {
        syncing = true;
        toggle.show ();
        toggle.active = on;
        toggle.state = on;
        syncing = false;
    }

    /* empty: what to say when there are no items. */
    public void set_items (GenericArray<Item> items, string empty = "") {
        // Rebuilt only for a visible change: the services report far more than that,
        // and a rebuild under the pointer would swallow a click.
        var fingerprint = new StringBuilder (empty);
        foreach (unowned var item in items) {
            fingerprint.append_c ('\x1e');
            fingerprint.append (item.fingerprint ());
        }
        if (fingerprint.str == shown) {
            return;
        }
        shown = fingerprint.str;

        string? focused = null;
        foreach (unowned var child in list.get_children ()) {
            if (child.has_focus) {
                focused = child.name;
            }
            child.destroy ();
        }
        foreach (unowned var item in items) {
            var row = make_row (item);
            list.add (row);
            row.show_all ();
            if (row.name == focused) {
                row.grab_focus ();
            }
        }
        placeholder.label = empty;
        placeholder.visible = items.length == 0 && empty != "";
    }

    private Gtk.Button make_row (Item item) {
        var content = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 9);
        if (item.icon != "") {
            content.add (new Gtk.Image () {
                gicon = new ThemedIcon.with_default_fallbacks (item.icon),
                pixel_size = 16
            });
        }
        var text = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            valign = Gtk.Align.CENTER,
            hexpand = true
        };
        text.add (new Gtk.Label (item.title) {
            xalign = 0,
            ellipsize = Pango.EllipsizeMode.END,
            width_chars = 1,
            max_width_chars = 1,
            hexpand = true
        });
        if (item.detail != "") {
            var detail = new Gtk.Label (item.detail) {
                xalign = 0
            };
            detail.get_style_context ().add_class ("cc-detail");
            text.add (detail);
        }
        content.add (text);
        if (item.locked) {
            var padlock = new Gtk.Image.from_icon_name ("channel-secure-symbolic", Gtk.IconSize.MENU);
            padlock.get_style_context ().add_class (Gtk.STYLE_CLASS_DIM_LABEL);
            content.add (padlock);
        }
        if (item.busy) {
            content.add (new Gtk.Spinner () {
                active = true
            });
        } else if (item.checked) {
            content.add (new Gtk.Image.from_icon_name ("object-select-symbolic", Gtk.IconSize.MENU));
        }
        var row = new Gtk.Button () {
            child = content,
            name = item.key,
            sensitive = !item.busy
        };
        row.get_accessible ().accessible_name = string.joinv (", ", item.detail == "" ? new string[] {item.title} : new string[] {item.title, item.detail});
        row.get_style_context ().add_class ("cc-row");
        var key = item.key;
        row.clicked.connect (() => chosen (key));
        return row;
    }
}
