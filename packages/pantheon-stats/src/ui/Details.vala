/* All there is to know about one module: the popover, and the top of its page in the app. */
public class Stats.Details : Gtk.Box {
    private const int APPS = 5;

    public Monitor monitor { get; construct; }
    /* In the app everything shows, whatever is chosen for the popover. */
    public bool everything { get; construct; }

    private Gtk.Label value;
    private Canvas chart;
    private Gtk.Label caption;
    private Gtk.Box history;
    private Canvas cores;
    private Rows details;
    private Gtk.Box apps;
    private Rows app_rows;
    private bool viewing = false;
    private static HashTable<string, string>? app_names = null;

    public Details (Monitor monitor, bool everything) {
        Object (monitor: monitor, everything: everything, orientation: Gtk.Orientation.VERTICAL, spacing: 9);
    }

    construct {
        var module = monitor.module;
        var title = new Gtk.Label (module.title) {
            xalign = 0,
            hexpand = true
        };
        Compat.add_class (title, "h3");
        value = new Gtk.Label (null) {
            xalign = 1
        };
        value.attributes = new Pango.AttrList ();
        value.attributes.insert (new Pango.AttrFontFeatures ("tnum"));
        var header = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12);
        Compat.append (header, title);
        Compat.append (header, value);

        chart = new Canvas (true, (paint, cr, width, height) => {
            paint.ink.alpha *= 0.12f;
            Gdk.cairo_set_source_rgba (cr, paint.ink);
            cr.rectangle (0, height - 1, width, 1);
            cr.fill ();
            paint.ink = Compat.ink_of (chart);
            paint.chart (module, monitor.main_history, monitor.second_history, 0, 0, width, height - 1);
        });
        chart.height_request = everything ? 120 : 64;
        caption = new Gtk.Label (null) {
            xalign = 0
        };
        Compat.add_class (caption, "dim-label");
        caption.attributes = new Pango.AttrList ();
        caption.attributes.insert (Pango.attr_scale_new (0.85));
        history = new Gtk.Box (Gtk.Orientation.VERTICAL, 3);
        Compat.append (history, chart);
        Compat.append (history, caption);

        cores = new Canvas (true, (paint, cr, width, height) => {
            if (monitor.last != null) {
                paint.columns (monitor.last.parts, width, height);
            }
        });
        cores.height_request = 32;

        details = new Rows ();
        apps = new Gtk.Box (Gtk.Orientation.VERTICAL, 3);
        var apps_title = new Gtk.Label (module.apps_title) {
            xalign = 0
        };
        apps_title.attributes = new Pango.AttrList ();
        apps_title.attributes.insert (Pango.attr_weight_new (Pango.Weight.BOLD));
        app_rows = new Rows ();
        Compat.append (apps, apps_title);
        Compat.append (apps, app_rows);

#if !GTK4
        // Wingpanel shows everything in a popover, chosen or not.
        history.show_all ();
        cores.show_all ();
        details.show_all ();
        apps.show_all ();
        history.no_show_all = cores.no_show_all = details.no_show_all = apps.no_show_all = true;
#endif
        choose_sections ();
        show_apps (new GenericArray<App> ());

        Compat.append (this, header);
        Compat.append (this, history);
        Compat.append (this, cores);
        Compat.append (this, details);
        Compat.append (this, apps);

        monitor.settings.changed["sections"].connect (choose_sections);
        monitor.updated.connect (update);
        map.connect (() => {
            if (!viewing) {
                viewing = true;
                monitor.add_viewer ();
            }
            choose_sections ();
            update ();
        });
        unmap.connect (() => {
            if (viewing) {
                viewing = false;
                monitor.remove_viewer ();
            }
        });
    }

    private bool shows (string section) {
        return section in monitor.module.sections && (everything || section in monitor.settings.get_strv ("sections"));
    }

    private void choose_sections () {
        history.visible = shows ("history");
        cores.visible = shows ("parts");
        details.visible = shows ("details");
        apps.visible = shows ("apps");
    }

    private void update () {
        var sample = monitor.last;
        value.label = monitor.module.describe (sample);
        if (!viewing || sample == null) {
            return;
        }
        var peak = Paint.peak_of (monitor.module, monitor.main_history, monitor.second_history);
        caption.label = "Peak %s".printf (monitor.module.rates ? format_rate (peak) : format_share (peak));
        chart.queue_draw ();
        cores.queue_draw ();
        // A reading taken for the top bar alone has no rows: keep those shown.
        if (sample.rows.length > 0) {
            string[] labels = {}, values = {};
            foreach (unowned var row in sample.rows) {
                labels += row.label;
                values += row.value;
            }
            details.show_rows (labels, values);
        }
        if (sample.apps != null) {
            show_apps (sample.apps);
        }
    }

    /* Always as many rows, or the popover would change height every other second. */
    private void show_apps (GenericArray<App> found) {
        if (app_names == null) {
            app_names = load_app_names ();
        }
        string[] labels = {}, values = {};
        for (var i = 0; i < APPS; i++) {
            labels += i < found.length ? app_names[found[i].key] ?? found[i].key : " ";
            values += i < found.length ? monitor.module.describe_app (found[i]) : " ";
        }
        app_rows.show_rows (labels, values);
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
}

/* Names on the left, values on the right. Only the text changes, unless there are more or fewer. */
private class Stats.Rows : Gtk.Grid {
    private Gtk.Label[] labels = {};
    private Gtk.Label[] values = {};

    construct {
        column_spacing = 12;
        row_spacing = 3;
    }

    public void show_rows (string[] names, string[] texts) {
        if (names.length != labels.length) {
            for (var i = 0; i < labels.length; i++) {
                remove (labels[i]);
                remove (values[i]);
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
                Compat.add_class (values[i], "dim-label");
                values[i].attributes = new Pango.AttrList ();
                values[i].attributes.insert (new Pango.AttrFontFeatures ("tnum"));
                attach (labels[i], 0, i);
                attach (values[i], 1, i);
                labels[i].show ();
                values[i].show ();
            }
        }
        for (var i = 0; i < names.length; i++) {
            labels[i].label = names[i];
            values[i].label = texts[i];
        }
    }
}
