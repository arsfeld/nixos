/* Stats: every module at full size, and what of it goes in the top bar. */
public class Stats.Application : Gtk.Application {
    private MainWindow? window = null;

    public Application () {
        Object (application_id: SCHEMA, flags: ApplicationFlags.HANDLES_COMMAND_LINE);
    }

    protected override void startup () {
        base.startup ();
        Granite.init ();
        var granite = Granite.Settings.get_default ();
        var gtk = Gtk.Settings.get_default ();
        gtk.gtk_application_prefer_dark_theme = granite.prefers_color_scheme == Granite.Settings.ColorScheme.DARK;
        granite.notify["prefers-color-scheme"].connect (() => {
            gtk.gtk_application_prefer_dark_theme = granite.prefers_color_scheme == Granite.Settings.ColorScheme.DARK;
        });

        var quit = new SimpleAction ("quit", null);
        quit.activate.connect (() => this.quit ());
        add_action (quit);
        set_accels_for_action ("app.quit", {"<Control>q"});
    }

    /* The popovers pass the module whose page to show, and "settings". */
    protected override int command_line (ApplicationCommandLine command) {
        activate ();
        var arguments = command.get_arguments ();
        if (arguments.length > 1) {
            window.show_page (arguments[1], arguments.length > 2 ? arguments[2] : "overview");
        }
        return 0;
    }

    protected override void activate () {
        if (window == null) {
            window = new MainWindow (this);
            window.close_request.connect (() => {
                window = null;
                return false;
            });
        }
        window.present ();
    }

    public static int main (string[] args) {
        return new Application ().run (args);
    }
}

public class Stats.MainWindow : Gtk.ApplicationWindow {
    private const string STYLE = """
        .stats-header { background: transparent; border: none; box-shadow: none; min-height: 42px; padding: 0 6px; }
        .stats-card { padding: 12px 15px; }
        .stats-bar { padding: 9px 15px; border-radius: 6px; }
        .stats-list { background: transparent; }
        .stats-list > row { padding: 9px 12px; min-height: 36px; }
        .stats-title { font-size: 1.5em; font-weight: 600; }
        .stats-value { font-size: 1.25em; font-weight: 600; }
        .stats-sidebar { background: transparent; }
        .stats-sidebar > row { padding: 6px 9px; margin: 0 6px 3px; border-radius: 6px; }
    """;

    private Gtk.ListBox sidebar;
    private Gtk.Stack pages;
    private Gtk.Stack modes;
    private Gtk.StackSwitcher switcher;
    private ModulePage[] module_pages = {};

    public MainWindow (Gtk.Application app) {
        Object (application: app, title: "Stats", default_width: 860, default_height: 700);
    }

    construct {
        var provider = new Gtk.CssProvider ();
        provider.load_from_data (STYLE.data);
        Gtk.StyleContext.add_provider_for_display (display, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        // Only for its switcher: every page follows which of the two is chosen.
        modes = new Gtk.Stack ();
        modes.add_titled (new Gtk.Grid (), "overview", "Overview");
        modes.add_titled (new Gtk.Grid (), "settings", "Settings");
        switcher = new Gtk.StackSwitcher () {
            stack = modes,
            valign = Gtk.Align.CENTER
        };
        modes.notify["visible-child-name"].connect (() => {
            foreach (var page in module_pages) {
                page.show_mode (modes.visible_child_name);
            }
        });

        pages = new Gtk.Stack () {
            hexpand = true,
            vexpand = true
        };
        sidebar = new Gtk.ListBox () {
            vexpand = true
        };
        sidebar.add_css_class ("stats-sidebar");
        foreach (var module in all_modules ()) {
            var monitor = new Monitor (module);
            // For the numbers in the sidebar, and charts that are already there when opened.
            monitor.show_in_bar (true);
            var page = new ModulePage (monitor);
            module_pages += page;
            pages.add_named (page, module.id);
            sidebar.append (sidebar_row (module.id, module.title, module.icon, monitor));
        }
        pages.add_named (new GeneralPage (), "general");
        sidebar.append (sidebar_row ("general", "General", "preferences-system-symbolic", null));
        sidebar.row_selected.connect ((row) => {
            if (row != null) {
                pages.visible_child_name = row.name;
                switcher.visible = row.name != "general";
            }
        });

        var side_header = new Gtk.HeaderBar () {
            show_title_buttons = false,
            title_widget = new Gtk.Grid ()
        };
        side_header.add_css_class ("stats-header");
        side_header.pack_start (new Gtk.WindowControls (Gtk.PackType.START));
        var side = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            width_request = 200
        };
        side.add_css_class (Granite.STYLE_CLASS_SIDEBAR);
        side.append (side_header);
        side.append (sidebar);

        var main_header = new Gtk.HeaderBar () {
            show_title_buttons = false,
            title_widget = switcher
        };
        main_header.add_css_class ("stats-header");
        main_header.pack_end (new Gtk.WindowControls (Gtk.PackType.END));
        var main = new Gtk.Box (Gtk.Orientation.VERTICAL, 0);
        main.add_css_class (Granite.STYLE_CLASS_VIEW);
        main.append (main_header);
        main.append (pages);

        // Each side has a header of its own, as in elementary's apps.
        titlebar = new Gtk.Grid () {
            visible = false
        };
        child = new Gtk.Paned (Gtk.Orientation.HORIZONTAL) {
            start_child = side,
            end_child = main,
            resize_start_child = false,
            shrink_start_child = false,
            shrink_end_child = false
        };
        show_page ("processor", "overview");
    }

    public void show_page (string name, string mode) {
        for (var i = 0; sidebar.get_row_at_index (i) != null; i++) {
            if (sidebar.get_row_at_index (i).name == name) {
                sidebar.select_row (sidebar.get_row_at_index (i));
            }
        }
        modes.visible_child_name = mode;
    }

    private static Gtk.ListBoxRow sidebar_row (string name, string title, string icon, Monitor? monitor) {
        var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 9);
        box.append (new Gtk.Image.from_icon_name (icon));
        box.append (new Gtk.Label (title) {
            xalign = 0,
            hexpand = true
        });
        // Two speeds do not fit.
        if (monitor != null && !monitor.module.rates) {
            var value = new Gtk.Label (null);
            value.add_css_class (Granite.STYLE_CLASS_DIM_LABEL);
            monitor.updated.connect (() => {
                value.label = monitor.module.describe (monitor.last);
            });
            box.append (value);
        }
        return new Gtk.ListBoxRow () {
            name = name,
            child = box
        };
    }
}

/* A column that scrolls, no wider than is easy to read. */
public class Stats.Column : Gtk.Box {
    private Gtk.Box content;

    construct {
        content = new Gtk.Box (Gtk.Orientation.VERTICAL, 12) {
            margin_top = 12,
            margin_bottom = 24,
            margin_start = 24,
            margin_end = 24
        };
        base.append (new Gtk.ScrolledWindow () {
            child = content,
            hexpand = true,
            vexpand = true,
            hscrollbar_policy = Gtk.PolicyType.NEVER
        });
    }

    public void add (Gtk.Widget widget) {
        content.append (widget);
    }

    /* Rows under a title, in a card. */
    public Gtk.ListBox add_list (string title, string? description = null) {
        content.append (new Granite.HeaderLabel (title) {
            secondary_text = description
        });
        var list = new Gtk.ListBox () {
            selection_mode = Gtk.SelectionMode.NONE,
            show_separators = true
        };
        list.add_css_class ("stats-list");
        var card = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            overflow = Gtk.Overflow.HIDDEN
        };
        card.add_css_class (Granite.STYLE_CLASS_CARD);
        card.append (list);
        list.hexpand = true;
        content.append (card);
        return list;
    }
}

namespace Stats {
    /* Something on the left, words, and a control on the right. Clicking anywhere flips a switch. */
    private Gtk.ListBoxRow setting_row (string title, string? description, Gtk.Widget control, Gtk.Widget? before = null) {
        var words = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            hexpand = true,
            valign = Gtk.Align.CENTER
        };
        words.append (new Gtk.Label (title) {
            xalign = 0
        });
        if (description != null) {
            var small = new Gtk.Label (description) {
                xalign = 0,
                wrap = true
            };
            small.add_css_class (Granite.STYLE_CLASS_DIM_LABEL);
            small.add_css_class (Granite.STYLE_CLASS_SMALL_LABEL);
            words.append (small);
        }
        control.valign = Gtk.Align.CENTER;
        var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        if (before != null) {
            box.append (before);
        }
        box.append (words);
        box.append (control);
        return new Gtk.ListBoxRow () {
            child = box,
            activatable = false
        };
    }

    private Gtk.Switch bound_switch (GLib.Settings settings, string key) {
        var toggle = new Gtk.Switch ();
        settings.bind (key, toggle, "active", SettingsBindFlags.DEFAULT);
        return toggle;
    }
}

public class Stats.GeneralPage : Gtk.Box {
    construct {
        var settings = new GLib.Settings (SCHEMA);
        var column = new Column ();
        var title = new Gtk.Label ("General") {
            xalign = 0
        };
        title.add_css_class ("stats-title");
        column.add (title);
        var list = column.add_list ("Top Bar", "For every module.");
        list.append (setting_row ("Colours", "The accent colour, then orange from 70% and red from 90%",
            bound_switch (settings, "colours")));
        list.append (setting_row ("Slower on battery", "Update every 10 seconds or less often while unplugged",
            bound_switch (settings, "slower-on-battery")));
        append (column);
    }
}

/* A module's name and number, and under them its overview or its settings. */
public class Stats.ModulePage : Gtk.Box {
    private const uint[] INTERVALS = {1, 2, 3, 5, 10, 30};

    public Monitor monitor { get; construct; }
    private Gtk.Stack stack;
    private Gtk.ListBox widgets;

    public ModulePage (Monitor monitor) {
        Object (monitor: monitor, orientation: Gtk.Orientation.VERTICAL, spacing: 0);
    }

    construct {
        var module = monitor.module;
        var title = new Gtk.Label (module.title) {
            xalign = 0,
            hexpand = true
        };
        title.add_css_class ("stats-title");
        var value = new Gtk.Label (null);
        value.add_css_class ("stats-value");
        value.attributes = new Pango.AttrList ();
        value.attributes.insert (new Pango.AttrFontFeatures ("tnum"));
        monitor.updated.connect (() => {
            value.label = module.describe (monitor.last);
        });
        var header = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12) {
            margin_start = 24,
            margin_end = 24,
            margin_top = 6
        };
        header.append (new Gtk.Image.from_icon_name (module.icon) {
            pixel_size = 32
        });
        header.append (title);
        header.append (value);

        var overview = new Column ();
        overview.add (new Details (monitor, true));
        stack = new Gtk.Stack () {
            transition_type = Gtk.StackTransitionType.CROSSFADE
        };
        stack.add_named (overview, "overview");
        stack.add_named (settings_column (), "settings");
        append (header);
        append (stack);
    }

    public void show_mode (string mode) {
        stack.visible_child_name = mode;
    }

    private Column settings_column () {
        var settings = monitor.settings;
        var column = new Column ();

        // As it stands in the top bar now.
        var bar = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
        bar.add_css_class (Granite.STYLE_CLASS_CARD);
        bar.add_css_class ("stats-bar");
        bar.append (new BarWidgets (monitor) {
            hexpand = true,
            halign = Gtk.Align.CENTER
        });
        settings.bind ("enabled", bar, "sensitive", SettingsBindFlags.GET);
        column.add (bar);

        var top_bar = column.add_list ("Top Bar");
        top_bar.append (setting_row ("Show in the top bar", null, bound_switch (settings, "enabled")));
        var interval = setting_row ("Update every", null, interval_menu ());
        settings.bind ("enabled", interval, "sensitive", SettingsBindFlags.GET);
        top_bar.append (interval);

        widgets = column.add_list ("Widgets", "Any number of them, from left to right in this order.");
        settings.bind ("enabled", widgets, "sensitive", SettingsBindFlags.GET);
        list_widgets ();
        settings.changed["widgets"].connect (list_widgets);

        var popover = column.add_list ("Popover", "What a click on it shows.");
        foreach (unowned var section in monitor.module.sections) {
            popover.append (setting_row (section_title (monitor.module, section), section_description (monitor.module, section),
                member_switch ("sections", section, monitor.module.sections)));
        }

        var reset = new Gtk.Button.with_label ("Reset to Defaults") {
            halign = Gtk.Align.END,
            margin_top = 6
        };
        reset.clicked.connect (() => {
            foreach (unowned var key in new string[] {"enabled", "interval", "widgets", "sections"}) {
                settings.reset (key);
            }
        });
        column.add (reset);
        return column;
    }

    private Gtk.DropDown interval_menu () {
        var settings = monitor.settings;
        string[] labels = {};
        foreach (var seconds in INTERVALS) {
            labels += seconds == 1 ? "1 second" : "%u seconds".printf (seconds);
        }
        var menu = new Gtk.DropDown.from_strings (labels);
        SettingsChanged update = () => {
            for (var i = 0; i < INTERVALS.length; i++) {
                if (INTERVALS[i] <= settings.get_uint ("interval")) {
                    menu.selected = i;
                }
            }
        };
        update ();
        settings.changed["interval"].connect (() => update ());
        menu.notify["selected"].connect (() => {
            if (settings.get_uint ("interval") != INTERVALS[menu.selected]) {
                settings.set_uint ("interval", INTERVALS[menu.selected]);
            }
        });
        return menu;
    }

    private delegate void SettingsChanged ();

    /* Those shown first, in their order, then the rest. */
    private void list_widgets () {
        Gtk.Widget? child;
        while ((child = widgets.get_first_child ()) != null) {
            widgets.remove (child);
        }
        string[] chosen = {};
        foreach (unowned var widget in monitor.settings.get_strv ("widgets")) {
            if (widget in monitor.module.widgets) {
                chosen += widget;
            }
        }
        for (var i = 0; i < chosen.length; i++) {
            widgets.append (widget_row (chosen[i], chosen, i));
        }
        foreach (unowned var widget in monitor.module.widgets) {
            if (!(widget in chosen)) {
                widgets.append (widget_row (widget, chosen, -1));
            }
        }
    }

    private Gtk.Widget widget_row (string widget, string[] chosen, int position) {
        var preview = new Gtk.CenterBox () {
            width_request = 84,
            hexpand = false,
            center_widget = new BarWidgets (monitor, widget)
        };
        var controls = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
        // The icon always comes first in the bar.
        if (position >= 0 && chosen.length > 1 && widget != "icon") {
            controls.append (mover ("go-up-symbolic", "Move left", chosen, position, -1));
            controls.append (mover ("go-down-symbolic", "Move right", chosen, position, 1));
        }
        var toggle = member_switch ("widgets", widget, null);
        toggle.margin_start = 9;
        controls.append (toggle);
        return setting_row (widget_title (widget), widget_description (monitor.module, widget), controls, preview);
    }

    private Gtk.Button mover (string icon, string tooltip, string[] chosen, int position, int by) {
        var button = new Gtk.Button.from_icon_name (icon) {
            tooltip_text = tooltip,
            valign = Gtk.Align.CENTER,
            sensitive = position + by >= 0 && position + by < chosen.length
        };
        button.add_css_class (Granite.STYLE_CLASS_FLAT);
        button.clicked.connect (() => {
            var order = chosen;
            order[position] = chosen[position + by];
            order[position + by] = chosen[position];
            monitor.settings.set_strv ("widgets", order);
        });
        return button;
    }

    /* Whether `name` is in the list setting `key`. A new one goes to its place in `order`, or last. */
    private Gtk.Switch member_switch (string key, string name, string[]? order) {
        var settings = monitor.settings;
        var toggle = new Gtk.Switch () {
            active = name in settings.get_strv (key),
            valign = Gtk.Align.CENTER
        };
        // After a reset.
        var handler = settings.changed[key].connect (() => {
            toggle.active = name in settings.get_strv (key);
        });
        toggle.destroy.connect (() => settings.disconnect (handler));
        toggle.notify["active"].connect (() => {
            if (toggle.active == (name in settings.get_strv (key))) {
                return;
            }
            string[] members = {};
            foreach (unowned var member in settings.get_strv (key)) {
                if (member != name) {
                    members += member;
                }
            }
            if (toggle.active) {
                members += name;
            }
            if (order != null) {
                string[] sorted = {};
                foreach (unowned var member in order) {
                    if (member in members) {
                        sorted += member;
                    }
                }
                members = sorted;
            }
            settings.set_strv (key, members);
        });
        return toggle;
    }
}
