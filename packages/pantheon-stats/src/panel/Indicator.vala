/*
 * One module in Wingpanel, which makes one indicator per plugin file: each
 * module has a file of its own (Plugin.vala.in) and all share this library.
 */
public class Stats.Indicator : Wingpanel.Indicator {
    public Module module { get; construct; }

    private Monitor monitor;
    private BarWidgets bar;
    private Gtk.Box? popover = null;

    /* order: Wingpanel sorts indicators it does not know by name. */
    public Indicator (Module module, int order) {
        Object (module: module, code_name: "stats-%d-%s".printf (order, module.id));
    }

    construct {
        monitor = new Monitor (module);
        bar = new BarWidgets (monitor);
        bar.show_all ();
        monitor.settings.changed["enabled"].connect (update);
        monitor.settings.changed["widgets"].connect (update);
        monitor.updated.connect (() => {
            bar.tooltip_text = "%s: %s".printf (module.title, module.describe (monitor.last));
        });
        bar.tooltip_text = module.title;
        update ();
        message ("Stats: %s ready", module.id);
    }

    private void update () {
        visible = monitor.settings.get_boolean ("enabled");
        monitor.show_in_bar (visible && bar.needs_readings ());
    }

    public override Gtk.Widget get_display_widget () {
        return bar;
    }

    public override Gtk.Widget? get_widget () {
        if (popover == null) {
            var details = new Details (monitor, false) {
                margin_start = 12,
                margin_end = 12,
                margin_top = 6,
                margin_bottom = 6
            };
            var settings = new Gtk.ModelButton () {
                text = "Stats Settings…"
            };
            settings.clicked.connect (open_app);
            popover = new PopoverBox ();
            popover.add (details);
            popover.add (new Gtk.Separator (Gtk.Orientation.HORIZONTAL) {
                margin_top = 3,
                margin_bottom = 3
            });
            popover.add (settings);
            popover.show_all ();
        }
        return popover;
    }

    private void open_app () {
        close ();
        try {
            Process.spawn_async (null, {Config.APP_PATH, module.id, "settings"}, null, 0, null, null);
        } catch (SpawnError e) {
            warning ("Cannot open Stats: %s", e.message);
        }
    }

    public override void opened () {}

    public override void closed () {}
}

/* One width whatever the rows say, or the popover would change width with every reading. Long names are cut. */
private class Stats.PopoverBox : Gtk.Box {
    private const int CHARACTERS = 48;

    construct {
        orientation = Gtk.Orientation.VERTICAL;
    }

    public override void get_preferred_width (out int minimum, out int natural) {
        base.get_preferred_width (out minimum, out natural);
        var metrics = get_pango_context ().get_metrics (null, null);
        minimum = natural = int.max (minimum, metrics.get_approximate_char_width () * CHARACTERS / Pango.SCALE);
    }
}

namespace Stats {
    public Wingpanel.Indicator? make_indicator (string id, Wingpanel.IndicatorManager.ServerType server_type) {
        // The login screen has no user to show it to.
        if (server_type != Wingpanel.IndicatorManager.ServerType.SESSION) {
            return null;
        }
        // A missing schema would abort the whole panel.
        var source = SettingsSchemaSource.get_default ();
        if (source == null || source.lookup (SCHEMA + "." + id, true) == null) {
            warning ("Stats: no settings schema, not loading");
            return null;
        }
        var modules = all_modules ();
        for (var i = 0; i < modules.length; i++) {
            if (modules[i].id == id) {
                return new Indicator (modules[i], i);
            }
        }
        return null;
    }
}
