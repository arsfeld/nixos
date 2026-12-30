/*
 * Readings.vala and Processes.vala in the popover, under the battery: what the
 * machine draws now and over the last hour, then sections that fold away, for
 * sensors, the busiest apps and the battery's condition. Nothing is read while
 * the popover is closed; UPower keeps the history by itself.
 */
public class Power.Widgets.StatsList : Gtk.Box {
    /* Milliseconds each reading is an average of. The first two are short, to show something at once. */
    private const uint FIRST = 200;
    private const uint SECOND = 400;
    private const uint INTERVAL = 2000;
    private const uint HISTORY_INTERVAL = 60;
    private const int APPS = 4;
    /* Characters across: room for "100% remaining—59 minutes until empty" beside the battery icon above. */
    private const int CHARACTERS = 50;

    private Gtk.Box now;
    private Gtk.Label now_label;
    private Gtk.Label now_value;
    private StatsGraph graph;
    private RowSection sensors;
    private RowSection apps;
    private RowSection condition;
    private Stats.Processes processes = new Stats.Processes ();
    private HashTable<string, string>? app_names = null;
    private uint history_timer = 0;
    private bool sampling = false;
    private uint readings = 0;
    private Cancellable measuring = new Cancellable ();

    construct {
        orientation = Gtk.Orientation.VERTICAL;
        spacing = 6;
        margin_start = 12;
        margin_end = 12;
        margin_top = 3;
        margin_bottom = 6;

        now_label = new Gtk.Label (null) {
            xalign = 0,
            hexpand = true
        };
        now_value = new Gtk.Label (null) {
            xalign = 1
        };
        now_value.get_style_context ().add_class (Granite.STYLE_CLASS_H3_LABEL);
        now = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        now.add (now_label);
        now.add (now_value);
        now.show_all ();
        now.no_show_all = true;
        now.visible = false;

        graph = new StatsGraph () {
            no_show_all = true
        };
        sensors = new RowSection ("sensors", "Sensors");
        apps = new RowSection ("apps", "Busiest Apps");
        condition = new RowSection ("battery", "Battery");
        add (now);
        add (graph);
        add (sensors);
        add (apps);
        add (condition);
        // Its rows are there from the start, so the popover does not grow when they fill.
        show_measuring ();
        apps.unfolded.connect (start);

        map.connect (() => {
            processes.forget ();
            show_measuring ();
            start ();
            load_history.begin ();
            history_timer = Timeout.add_seconds (HISTORY_INTERVAL, () => {
                load_history.begin ();
                return Source.CONTINUE;
            });
        });
        unmap.connect (() => {
            measuring.cancel ();
            if (history_timer != 0) {
                Source.remove (history_timer);
                history_timer = 0;
            }
        });
    }

    /* One width whatever the rows say, or the popover would change width with every reading. Long names are cut. */
    public override void get_preferred_width (out int minimum, out int natural) {
        base.get_preferred_width (out minimum, out natural);
        var metrics = get_pango_context ().get_metrics (null, null);
        var fixed = metrics.get_approximate_char_width () * CHARACTERS / Pango.SCALE;
        minimum = natural = int.max (minimum, fixed);
    }

    /* With short readings first, cutting off a long one under way. */
    private void start () {
        readings = 0;
        measuring.cancel ();
        if (!sampling) {
            sample.begin ();
        }
    }

    /* One reading after another while the popover is open. On a thread: a slow driver would otherwise freeze the panel. */
    private async void sample () {
        sampling = true;
        while (get_mapped ()) {
            var duration = readings == 0 ? FIRST : readings == 1 ? SECOND : INTERVAL;
            readings++;
            Stats.Snapshot? snapshot = null;
            GenericArray<Stats.App>? busiest = null;
            var want_apps = apps.expanded;
            var cancellable = measuring = new Cancellable ();
            SourceFunc resume = sample.callback;
            new Thread<void> ("power-stats", () => {
                snapshot = Stats.read ("/sys", new Stats.Means ("/sys", duration, cancellable));
                if (want_apps) {
                    // Nothing the first time, with no earlier look to compare with.
                    busiest = processes.busiest ();
                    if (app_names == null) {
                        app_names = load_app_names ();
                    }
                }
                Idle.add ((owned) resume);
            });
            yield;
            // One cut short says less than the reading already shown.
            if (cancellable.is_cancelled ()) {
                continue;
            }
            show_snapshot (snapshot);
            if (busiest != null) {
                show_apps (busiest);
            }
        }
        sampling = false;
    }

    /* As many rows as there will be, so that the popover keeps its height. */
    private void show_measuring () {
        string[] labels = {"Measuring…"}, values = {" "};
        for (var i = 1; i < APPS; i++) {
            labels += " ";
            values += " ";
        }
        apps.show_rows (labels, values);
    }

    /* By program and by desktop file ID, for the names people know. */
    private static HashTable<string, string> load_app_names () {
        var names = new HashTable<string, string> (str_hash, str_equal);
        foreach (var info in AppInfo.get_all ()) {
            if (!info.should_show ()) {
                continue;
            }
            var id = info.get_id ();
            if (id != null && id.has_suffix (".desktop")) {
                names[id.substring (0, id.length - 8)] = info.get_display_name ();
            }
            var program = Path.get_basename (info.get_executable () ?? "");
            // These run something else.
            if (!(program in new string[] {"", ".", "flatpak", "env", "sh", "bash", "steam", "gapplication"}) && !(program in names)) {
                names[program] = info.get_display_name ();
            }
        }
        return names;
    }

    private void show_apps (GenericArray<Stats.App> busiest) {
        string[] labels = {};
        string[] values = {};
        for (var i = 0; i < APPS; i++) {
            if (i >= busiest.length) {
                labels += " ";
                values += " ";
                continue;
            }
            labels += app_names[busiest[i].key] ?? busiest[i].key;
            values += busiest[i].share < 1 ? "under 1% CPU" : "%.0f%% CPU".printf (busiest[i].share);
        }
        apps.show_rows (labels, values);
    }

    private void show_snapshot (Stats.Snapshot snapshot) {
        now.visible = snapshot.watts >= 0 || snapshot.flow == Stats.Flow.PLUGGED_IN;
        now_value.visible = snapshot.flow != Stats.Flow.PLUGGED_IN && snapshot.watts >= 0;
        now_value.label = Stats.format_watts (snapshot.watts);
        switch (snapshot.flow) {
            case Stats.Flow.CHARGING:
                // Not what the laptop uses, which no sensor tells on a charger.
                now_label.label = "Charging the battery at";
                break;
            case Stats.Flow.ASSISTING:
                now_label.label = "From the battery";
                break;
            case Stats.Flow.PLUGGED_IN:
                now_label.label = "On the power adapter";
                break;
            default:
                now_label.label = "Power use";
                break;
        }

        show_group (sensors, Stats.Group.SENSORS, snapshot);
        show_group (condition, Stats.Group.BATTERY, snapshot);
    }

    private static void show_group (RowSection section, Stats.Group group, Stats.Snapshot snapshot) {
        string[] labels = {};
        string[] values = {};
        foreach (unowned var row in snapshot.rows) {
            if (row.group == group) {
                labels += row.label;
                values += row.value;
            }
        }
        section.show_rows (labels, values);
    }

    private async void load_history () {
        string? path = null;
        foreach (var entry in Services.DeviceManager.get_default ().devices.entries) {
            if (entry.value.device_type == Services.Device.Type.BATTERY && entry.value.has_history) {
                path = entry.key;
                break;
            }
        }
        if (path == null) {
            graph.visible = false;
            return;
        }
        try {
            var bus = yield Bus.get (BusType.SYSTEM);
            // At most 120 points: UPower averages what is closer together than that.
            var reply = yield bus.call ("org.freedesktop.UPower", path, "org.freedesktop.UPower.Device", "GetHistory",
                new Variant ("(suu)", "rate", (uint32) StatsGraph.SECONDS, (uint32) 120),
                new VariantType ("(a(udu))"), DBusCallFlags.NONE, -1);
            var now = get_real_time () / 1000000;
            graph.spans = Stats.spans (reply.get_child_value (0), now, 600);
            graph.now = now;
            graph.visible = graph.spans.length > 0;
            graph.queue_draw ();
        } catch (Error e) {
            debug ("No power history: %s", e.message);
            graph.visible = false;
        }
    }
}

/* A title that folds its rows away. Which ones are folded is remembered. */
private class Power.Widgets.RowSection : Gtk.Box {
    private const string KEY = "folded-sections";

    public signal void unfolded ();

    public string id { get; construct; }
    public string title { get; construct; }
    public bool expanded { get { return revealer.reveal_child; } }

    private Gtk.Image arrow;
    private Gtk.Revealer revealer;
    private Gtk.Grid grid;
    private Gtk.Label[] labels = {};
    private Gtk.Label[] values = {};
    private Settings settings = new Settings ("io.elementary.desktop.wingpanel.power");

    public RowSection (string id, string title) {
        Object (id: id, title: title, orientation: Gtk.Orientation.VERTICAL, spacing: 3);
    }

    construct {
        var heading = new Gtk.Label (title) {
            xalign = 0,
            hexpand = true
        };
        heading.attributes = new Pango.AttrList ();
        heading.attributes.insert (Pango.attr_weight_new (Pango.Weight.BOLD));
        arrow = new Gtk.Image () {
            pixel_size = 16
        };
        var header = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6);
        header.add (heading);
        header.add (arrow);
        var button = new Gtk.Button () {
            child = header,
            relief = Gtk.ReliefStyle.NONE
        };
        var provider = new Gtk.CssProvider ();
        try {
            provider.load_from_data ("button { padding: 3px 0; min-height: 0; border: none; background: none; box-shadow: none; }");
        } catch (Error e) {
            warning (e.message);
        }
        button.get_style_context ().add_provider (provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        grid = new Gtk.Grid () {
            column_spacing = 12,
            row_spacing = 3
        };
        revealer = new Gtk.Revealer () {
            child = grid,
            reveal_child = !(id in settings.get_strv (KEY))
        };
        add (button);
        add (revealer);
        show_all ();
        no_show_all = true;
        visible = false;

        update_arrow ();
        button.clicked.connect (() => {
            revealer.reveal_child = !revealer.reveal_child;
            update_arrow ();
            string[] folded = {};
            foreach (unowned string other in settings.get_strv (KEY)) {
                if (other != id) {
                    folded += other;
                }
            }
            if (!revealer.reveal_child) {
                folded += id;
            }
            settings.set_strv (KEY, folded);
            if (revealer.reveal_child) {
                unfolded ();
            }
        });
    }

    private void update_arrow () {
        arrow.icon_name = revealer.reveal_child ? "pan-down-symbolic" : "pan-end-symbolic";
    }

    /* The rows are kept and only their text changes, unless there are more or fewer. */
    public void show_rows (string[] names, string[] texts) {
        if (names.length != labels.length) {
            foreach (unowned var child in grid.get_children ()) {
                child.destroy ();
            }
            labels = {};
            values = {};
            for (var i = 0; i < names.length; i++) {
                labels += new Gtk.Label (null) {
                    xalign = 0,
                    hexpand = true,
                    ellipsize = Pango.EllipsizeMode.END
                };
                values += new Gtk.Label (null) {
                    xalign = 1
                };
                values[i].get_style_context ().add_class (Gtk.STYLE_CLASS_DIM_LABEL);
                // Digits of one width, so a changing number does not shake.
                values[i].attributes = new Pango.AttrList ();
                values[i].attributes.insert (new Pango.AttrFontFeatures ("tnum"));
                grid.attach (labels[i], 0, i);
                grid.attach (values[i], 1, i);
            }
            grid.show_all ();
        }
        for (var i = 0; i < names.length; i++) {
            labels[i].label = names[i];
            values[i].label = texts[i];
        }
        visible = names.length > 0;
    }
}

/* Watts over the last hour: the accent colour is use, green is charging. */
private class Power.Widgets.StatsGraph : Gtk.DrawingArea {
    public const int SECONDS = 3600;
    private const int CAPTION = 16;

    public Stats.Span[] spans = {};
    public int64 now = 0;

    construct {
        height_request = 64;
        tooltip_text = "Battery power over the last hour";
    }

    public override bool draw (Cairo.Context cr) {
        var width = get_allocated_width ();
        var height = get_allocated_height () - CAPTION;
        var style = get_style_context ();
        var peak = 0.0;
        foreach (var span in spans) {
            peak = double.max (peak, span.watts);
        }
        // A full scale of 10 W at least, so an idle hour looks idle.
        var top = double.max (peak, 10);

        foreach (var span in spans) {
            var left = x_of (span.start, width);
            var right = x_of (span.end, width);
            if (right <= left) {
                continue;
            }
            Gdk.RGBA colour;
            if (!style.lookup_color (span.charging ? "success_color" : "accent_color", out colour)
                && !style.lookup_color ("theme_selected_bg_color", out colour)) {
                colour = style.get_color (get_state_flags ());
            }
            Gdk.cairo_set_source_rgba (cr, colour);
            // Whole pixels, or the seams between neighbours show.
            var bar = Math.round (span.watts / top * height);
            cr.rectangle (Math.round (left), height - bar, double.max (Math.round (right) - Math.round (left), 1), bar);
            cr.fill ();
        }

        var ink = style.get_color (get_state_flags ());
        ink.alpha = 0.2;
        Gdk.cairo_set_source_rgba (cr, ink);
        cr.rectangle (0, height, width, 1);
        cr.fill ();

        ink.alpha = 0.7;
        Gdk.cairo_set_source_rgba (cr, ink);
        caption (cr, "1 hour ago", 0, width, height);
        caption (cr, Stats.summary (spans), 0.5, width, height);
        caption (cr, "Now", 1, width, height);
        return Gdk.EVENT_PROPAGATE;
    }

    private double x_of (int64 time, int width) {
        return (1 - (double) (now - time) / SECONDS).clamp (0, 1) * width;
    }

    private void caption (Cairo.Context cr, string text, double align, int width, int top) {
        var layout = create_pango_layout (text);
        var attributes = new Pango.AttrList ();
        attributes.insert (Pango.attr_scale_new (0.8));
        layout.set_attributes (attributes);
        int text_width;
        layout.get_pixel_size (out text_width, null);
        cr.move_to ((width - text_width) * align, top + 2);
        Pango.cairo_show_layout (cr, layout);
    }
}
