/*
 * What a module is and what one reading of it holds. No GTK, so the tests
 * cover it. A reading the machine does not have is left out, never zero.
 */
namespace Stats {
    public const string SCHEMA = "io.github.arsfeld.stats";

    public class Row : Object {
        public string label { get; construct; }
        public string value { get; construct; }

        public Row (string label, string value) {
            Object (label: label, value: value);
        }
    }

    public class Sample : Object {
        /* A share from 0 to 1, or bytes a second; negative while unknown. */
        public double main = -1;
        /* The other direction, where there is one. */
        public double second = -1;
        /* Shares, such as one per core. */
        public double[] parts = {};
        public GenericArray<Row> rows = new GenericArray<Row> ();
        public GenericArray<App>? apps = null;

        public void add (string label, string value) {
            rows.add (new Row (label, value));
        }
    }

    /* Reads one module. Called from one thread at a time, never the panel's own. */
    public abstract class Source : Object {
        /* detail: with the rows and apps that only a popover or the app shows. */
        public abstract Sample read (bool detail);

        /* Rates are over the time since the last call: start over after a pause. */
        public virtual void forget () {}
    }

    public class Module : Object {
        public string id { get; construct; }
        public string title { get; construct; }
        /* Short enough to stand above a number in the top bar. */
        public string tag { get; construct; }
        public string icon { get; construct; }
        /* Bytes a second in two directions, rather than a share. */
        public bool rates { get; construct; }
        public string apps_title { get; construct; }
        public string[] widgets = {};
        public string[] sections = {};

        public Module (string id, string title, string tag, string icon, bool rates, string apps_title, string[] widgets, string[] sections) {
            Object (id: id, title: title, tag: tag, icon: icon, rates: rates, apps_title: apps_title);
            this.widgets = widgets;
            this.sections = sections;
        }

        public Source create_source () {
            var root = preview_root () ?? "/";
            switch (id) {
                case "processor":
                    return new ProcessorSource (root);
                case "memory":
                    return new MemorySource (root);
                default:
                    return new NetworkSource (root);
            }
        }

        public string describe (Sample? sample) {
            if (sample == null || sample.main < 0) {
                return "–";
            }
            return rates ? "↓ %s  ↑ %s".printf (format_rate (sample.main), format_rate (sample.second)) : format_share (sample.main);
        }

        public string describe_app (App app) {
            if (id == "memory") {
                return format_size ((uint64) app.amount, FormatSizeFlags.IEC_UNITS);
            }
            return app.amount < 1 ? "under 1%" : "%.0f%%".printf (app.amount);
        }
    }

    /* tests/preview.sh has a made-up computer, on which time also runs 10 times as fast. */
    public unowned string? preview_root () {
        return Environment.get_variable ("STATS_PREVIEW_ROOT");
    }

    /* In the order they have in the top bar. */
    public Module[] all_modules () {
        return {
            new Module ("processor", "Processor", "CPU", "stats-processor-symbolic", false, "Busiest Apps",
                {"value", "label", "history", "bars", "ring", "icon"}, {"history", "parts", "details", "apps"}),
            new Module ("memory", "Memory", "MEM", "stats-memory-symbolic", false, "Largest Apps",
                {"value", "label", "history", "ring", "icon"}, {"history", "details", "apps"}),
            new Module ("network", "Network", "NET", "stats-network-symbolic", true, "",
                {"speed", "history", "icon"}, {"history", "details"})
        };
    }

    public Module? find_module (string id) {
        foreach (var module in all_modules ()) {
            if (module.id == id) {
                return module;
            }
        }
        return null;
    }

    public string widget_title (string widget) {
        switch (widget) {
            case "value": return "Number";
            case "label": return "Number with a name";
            case "history": return "History";
            case "bars": return "A bar for each core";
            case "ring": return "Ring";
            case "speed": return "Speeds";
            default: return "Icon";
        }
    }

    public string widget_description (Module module, string widget) {
        switch (widget) {
            case "value": return "How much is in use, in percent";
            case "label": return "The percentage, under the name %s".printf (module.tag);
            case "history": return "The last %d readings as a chart".printf (Monitor.HISTORY);
            case "bars": return "How busy each core of the processor is";
            case "ring": return "A circle that fills up";
            case "speed": return "Upload above, download below";
            default: return "Opens the popover, and is never updated";
        }
    }

    public string section_description (Module module, string section) {
        switch (section) {
            case "history": return "A chart of the last %d readings".printf (Monitor.HISTORY);
            case "parts": return "A bar for each core of the processor";
            case "apps": return module.id == "memory" ? "The apps that hold the most memory" : "The apps that keep the processor busy";
            default:
                switch (module.id) {
                    case "processor": return "Load, speed and time since startup";
                    case "memory": return "Memory in use, cache and swap";
                    default: return "Connection, address and totals since startup";
                }
        }
    }

    public string section_title (Module module, string section) {
        switch (section) {
            case "history": return "History";
            case "parts": return "Cores";
            case "apps": return module.apps_title;
            default: return "Details";
        }
    }

    public string format_share (double share) {
        return "%.0f%%".printf (share.clamp (0, 1) * 100);
    }

    /* Three digits at most, so it hardly changes width: "0 KB/s", "1.4 MB/s", "120 MB/s". */
    public string format_rate (double bytes) {
        string[] units = {"KB/s", "MB/s", "GB/s"};
        var value = double.max (bytes, 0) / 1000;
        var unit = 0;
        while (value >= 999.5 && unit < units.length - 1) {
            value /= 1000;
            unit++;
        }
        return (unit > 0 && value < 9.95 ? "%.1f %s" : "%.0f %s").printf (value, units[unit]);
    }

    internal string? text (string path) {
        string contents;
        try {
            FileUtils.get_contents (path, out contents);
        } catch (FileError e) {
            return null;
        }
        contents = contents.strip ();
        return contents == "" ? null : contents;
    }

    internal string[] words (string line) {
        string[] found = {};
        foreach (unowned var word in line.split_set (" \t")) {
            if (word != "") {
                found += word;
            }
        }
        return found;
    }

    internal string[] children (string path) {
        string[] names = {};
        try {
            var dir = Dir.open (path);
            unowned string? name;
            while ((name = dir.read_name ()) != null) {
                names += name;
            }
        } catch (FileError e) {
            // Not on this machine.
        }
        return names;
    }

    /* A laptop away from its charger. A desktop has no battery and is not. */
    public bool on_battery (string sys = "/sys") {
        var supplies = Path.build_filename (sys, "class/power_supply");
        foreach (unowned var name in children (supplies)) {
            var dir = Path.build_filename (supplies, name);
            if (text (dir + "/type") == "Battery" && text (dir + "/scope") != "Device" && text (dir + "/status") == "Discharging") {
                return true;
            }
        }
        return false;
    }
}
