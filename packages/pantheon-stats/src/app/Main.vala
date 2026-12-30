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

    /* The popovers pass the module whose page to show. */
    protected override int command_line (ApplicationCommandLine command) {
        activate ();
        var arguments = command.get_arguments ();
        if (arguments.length > 1) {
            window.show_page (arguments[1]);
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
    private Gtk.Stack stack;

    public MainWindow (Gtk.Application app) {
        Object (application: app, title: "Stats", default_width: 820, default_height: 720);
    }

    construct {
        stack = new Gtk.Stack ();
        foreach (var module in all_modules ()) {
            stack.add_titled (new ModulePage (new Monitor (module)), module.id, module.title);
        }
        stack.add_titled (new GeneralPage (), "general", "General");

        var sidebar = new Gtk.StackSidebar () {
            stack = stack,
            width_request = 160
        };
        var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
        box.append (sidebar);
        box.append (stack);
        titlebar = new Gtk.HeaderBar ();
        child = box;
    }

    public void show_page (string name) {
        if (stack.get_child_by_name (name) != null) {
            stack.visible_child_name = name;
        }
    }
}

/* A column of settings, no wider than is easy to read. */
public class Stats.Page : Gtk.Box {
    protected Gtk.Box column;

    construct {
        column = new Gtk.Box (Gtk.Orientation.VERTICAL, 12) {
            margin_top = 24,
            margin_bottom = 24,
            margin_start = 24,
            margin_end = 24,
            hexpand = true
        };
        append (new Gtk.ScrolledWindow () {
            child = column,
            hexpand = true,
            vexpand = true,
            hscrollbar_policy = Gtk.PolicyType.NEVER
        });
    }

    protected static Gtk.Widget row (string title, string? description, Gtk.Widget control) {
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
        var row = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        row.append (words);
        row.append (control);
        return row;
    }

    protected static Gtk.Switch bound_switch (GLib.Settings settings, string key) {
        var toggle = new Gtk.Switch ();
        settings.bind (key, toggle, "active", SettingsBindFlags.DEFAULT);
        return toggle;
    }
}

public class Stats.GeneralPage : Stats.Page {
    construct {
        var settings = new GLib.Settings (SCHEMA);
        column.append (new Granite.HeaderLabel ("Top Bar"));
        column.append (row ("Colours", "Charts in the accent colour, and orange or red when a module is nearly full",
            bound_switch (settings, "colours")));
        column.append (row ("Slower on battery", "Read every 10 seconds, not more often, while a laptop is unplugged",
            bound_switch (settings, "slower-on-battery")));
    }
}

public class Stats.ModulePage : Stats.Page {
    private const uint[] INTERVALS = {1, 2, 3, 5, 10, 30};

    public Monitor monitor { get; construct; }
    private Gtk.ListBox widgets;

    public ModulePage (Monitor monitor) {
        Object (monitor: monitor);
    }

    construct {
        var settings = monitor.settings;
        column.append (new Details (monitor, true));

        column.append (new Granite.HeaderLabel ("Top Bar") {
            margin_top = 12
        });
        column.append (row ("Show in the top bar", null, bound_switch (settings, "enabled")));

        widgets = new Gtk.ListBox () {
            selection_mode = Gtk.SelectionMode.NONE
        };
        widgets.add_css_class (Granite.STYLE_CLASS_RICH_LIST);
        column.append (new Gtk.Frame (null) {
            child = widgets
        });
        settings.bind ("enabled", widgets, "sensitive", SettingsBindFlags.GET);
        list_widgets ();
        settings.changed["widgets"].connect (list_widgets);

        string[] labels = {};
        foreach (var seconds in INTERVALS) {
            labels += seconds == 1 ? "1 second" : "%u seconds".printf (seconds);
        }
        var interval = new Gtk.DropDown.from_strings (labels);
        for (var i = 0; i < INTERVALS.length; i++) {
            if (INTERVALS[i] <= settings.get_uint ("interval")) {
                interval.selected = i;
            }
        }
        interval.notify["selected"].connect (() => {
            settings.set_uint ("interval", INTERVALS[interval.selected]);
        });
        column.append (row ("Update every", "An icon alone is never updated and costs nothing", interval));

        column.append (new Granite.HeaderLabel ("Popover") {
            margin_top = 12
        });
        foreach (unowned var section in monitor.module.sections) {
            column.append (row (section_title (monitor.module, section), null, member_switch ("sections", section, monitor.module.sections)));
        }
    }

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
        var preview = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0) {
            width_request = 110,
            hexpand = false
        };
        preview.append (new BarWidgets (monitor, widget) {
            hexpand = true,
            halign = Gtk.Align.CENTER
        });
        var controls = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6);
        if (position >= 0) {
            // The icon always comes first in the bar.
            if (chosen.length > 1 && widget != "icon") {
                controls.append (mover ("go-up-symbolic", "Move left", chosen, position, -1));
                controls.append (mover ("go-down-symbolic", "Move right", chosen, position, 1));
            }
        }
        controls.append (member_switch ("widgets", widget, null));
        var row = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        row.append (preview);
        var rest = Page.row (widget_title (widget), null, controls);
        rest.hexpand = true;
        row.append (rest);
        return new Gtk.ListBoxRow () {
            child = row,
            activatable = false
        };
    }

    private Gtk.Button mover (string icon, string tooltip, string[] chosen, int position, int by) {
        var button = new Gtk.Button.from_icon_name (icon) {
            tooltip_text = tooltip,
            valign = Gtk.Align.CENTER,
            sensitive = position + by >= 0 && position + by < chosen.length
        };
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
        toggle.notify["active"].connect (() => {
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
