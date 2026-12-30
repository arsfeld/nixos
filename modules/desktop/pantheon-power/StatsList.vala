/*
 * The rows of Readings.vala in the popover, under the battery: what the machine
 * draws now and over the last hour, temperatures and fans, and the battery's
 * condition. Nothing is read while the popover is closed; UPower keeps the
 * history by itself.
 */
public class Power.Widgets.StatsList : Gtk.Box {
    private const uint INTERVAL = 2;
    private const uint HISTORY_INTERVAL = 60;

    private Gtk.Box now;
    private Gtk.Label now_label;
    private Gtk.Label now_value;
    private StatsGraph graph;
    private Gtk.Grid grid;
    private Gtk.Label[] values = {};
    private string shown = "";
    private uint sample_timer = 0;
    private uint history_timer = 0;
    private bool sampling = false;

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
        grid = new Gtk.Grid () {
            column_spacing = 12,
            row_spacing = 3
        };
        add (now);
        add (graph);
        add (grid);

        map.connect (() => {
            sample.begin ();
            load_history.begin ();
            sample_timer = Timeout.add_seconds (INTERVAL, () => {
                sample.begin ();
                return Source.CONTINUE;
            });
            history_timer = Timeout.add_seconds (HISTORY_INTERVAL, () => {
                load_history.begin ();
                return Source.CONTINUE;
            });
        });
        unmap.connect (() => {
            if (sample_timer != 0) {
                Source.remove (sample_timer);
                Source.remove (history_timer);
                sample_timer = history_timer = 0;
            }
        });
    }

    /* On a thread: a slow driver would otherwise freeze the whole panel. */
    private async void sample () {
        if (sampling) {
            return;
        }
        sampling = true;
        Stats.Snapshot? snapshot = null;
        SourceFunc resume = sample.callback;
        new Thread<void> ("power-stats", () => {
            snapshot = Stats.read ();
            Idle.add ((owned) resume);
        });
        yield;
        sampling = false;
        show_snapshot (snapshot);
    }

    private void show_snapshot (Stats.Snapshot snapshot) {
        now.visible = snapshot.watts >= 0 || snapshot.flow == Stats.Flow.PLUGGED_IN;
        now_value.visible = snapshot.flow != Stats.Flow.PLUGGED_IN && snapshot.watts >= 0;
        now_value.label = Stats.format_watts (snapshot.watts);
        switch (snapshot.flow) {
            case Stats.Flow.CHARGING:
                now_label.label = "Charging at";
                break;
            case Stats.Flow.PLUGGED_IN:
                now_label.label = "On the power adapter";
                break;
            default:
                now_label.label = "Power use";
                break;
        }

        // Rebuilt only when a row comes or goes, so the numbers change in place.
        var layout = new StringBuilder ();
        foreach (unowned var row in snapshot.rows) {
            layout.append_printf ("%d %s\n", row.group, row.label);
        }
        if (layout.str != shown) {
            shown = layout.str;
            build_rows (snapshot);
        }
        for (var i = 0; i < values.length; i++) {
            values[i].label = value_at (snapshot, i);
        }
    }

    private const Stats.Group[] GROUPS = {Stats.Group.SENSORS, Stats.Group.BATTERY};
    private const string[] TITLES = {"Sensors", "Battery"};

    /* The rows in the order they are on screen: by group, then as read. */
    private static string value_at (Stats.Snapshot snapshot, int index) {
        foreach (var group in GROUPS) {
            foreach (unowned var row in snapshot.rows) {
                if (row.group == group && index-- == 0) {
                    return row.value;
                }
            }
        }
        return "";
    }

    private void build_rows (Stats.Snapshot snapshot) {
        foreach (unowned var child in grid.get_children ()) {
            child.destroy ();
        }
        values = {};
        var line = 0;
        for (var i = 0; i < GROUPS.length; i++) {
            var titled = false;
            foreach (unowned var row in snapshot.rows) {
                if (row.group != GROUPS[i]) {
                    continue;
                }
                if (!titled) {
                    titled = true;
                    // Not Granite's HeaderLabel, which indents itself.
                    var title = new Gtk.Label (TITLES[i]) {
                        xalign = 0,
                        margin_top = 6
                    };
                    title.attributes = new Pango.AttrList ();
                    title.attributes.insert (Pango.attr_weight_new (Pango.Weight.BOLD));
                    grid.attach (title, 0, line++, 2);
                }
                var label = new Gtk.Label (row.label) {
                    xalign = 0,
                    hexpand = true
                };
                var value = new Gtk.Label (null) {
                    xalign = 1
                };
                value.get_style_context ().add_class (Gtk.STYLE_CLASS_DIM_LABEL);
                // Digits of one width, so a changing number does not shake.
                value.attributes = new Pango.AttrList ();
                value.attributes.insert (new Pango.AttrFontFeatures ("tnum"));
                grid.attach (label, 0, line);
                grid.attach (value, 1, line++);
                values += value;
            }
        }
        grid.show_all ();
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
        caption (cr, "Peak %s".printf (Stats.format_watts (peak)), 0.5, width, height);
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
