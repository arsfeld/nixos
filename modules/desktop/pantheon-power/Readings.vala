/*
 * The power readings Linux exposes to every user under /sys, as the rows the
 * popover shows. No GTK, so tests/TestReadings.vala covers it with a made-up
 * /sys. A reading the machine does not have is left out, never shown as zero.
 */
namespace Power.Stats {
    public enum Group { SENSORS, BATTERY }

    public enum Flow { UNKNOWN, DISCHARGING, CHARGING, PLUGGED_IN, ASSISTING }

    public class Row : Object {
        public Group group { get; construct; }
        public string label { get; construct; }
        public string value { get; set construct; }

        public Row (Group group, string label, string value) {
            Object (group: group, label: label, value: value);
        }
    }

    public class Snapshot : Object {
        public Flow flow { get; set; default = Flow.UNKNOWN; }
        /* Into or out of the battery; negative when the machine does not say. */
        public double watts { get; set; default = -1; }
        /* What the processor and graphics draw, which is part of the laptop's use. */
        public double parts { get; set; default = 0; }
        public GenericArray<Row> rows = new GenericArray<Row> ();

        /* What a part draws and how hot it is come from different drivers: one row, watts first. */
        public void add (Group group, string label, string value) {
            foreach (unowned var row in rows) {
                if (row.group == group && row.label == label) {
                    row.value = value.has_suffix (" W") ? value + SEPARATOR + row.value : row.value + SEPARATOR + value;
                    return;
                }
            }
            rows.insert (label == "Processor" ? 0 : -1, new Row (group, label, value));
        }

        private const string SEPARATOR = "  ·  ";
    }

    /* One stretch of the graph: from start to end (Unix time) at this many watts. */
    public struct Span {
        public int64 start;
        public int64 end;
        public double watts;
        public bool charging;
    }

    /*
     * Mean watts by the directory they are read from. A processor's figure is
     * of one instant and jumps severalfold within a second, a battery's moves
     * slowly: one reading of each does not add up, their means over the same time do.
     */
    public class Means : Object {
        private const uint STEP = 200;
        private HashTable<string, double?> sums = new HashTable<string, double?> (str_hash, str_equal);
        private HashTable<string, int> counts = new HashTable<string, int> (str_hash, str_equal);

        /* Blocks for this many milliseconds, or until cancelled. */
        public Means (string sys = "/sys", uint duration = 0, Cancellable? cancellable = null) {
            var supplies = Path.build_filename (sys, "class/power_supply");
            var chips = Path.build_filename (sys, "class/hwmon");
            for (uint passed = 0;; passed += STEP) {
                foreach (unowned var name in children (supplies)) {
                    var dir = Path.build_filename (supplies, name);
                    if (is_battery (dir)) {
                        note (dir, battery_watts (dir));
                    }
                }
                foreach (unowned var name in children (chips)) {
                    var dir = Path.build_filename (chips, name);
                    if (text (dir + "/name") == "amdgpu") {
                        note (dir, chip_watts (dir));
                    }
                }
                if (passed + STEP > duration || cancellable != null && cancellable.is_cancelled ()) {
                    return;
                }
                Thread.usleep (STEP * 1000);
            }
        }

        public void note (string dir, double watts) {
            if (watts >= 0) {
                sums[dir] = (sums[dir] ?? 0.0) + watts;
                counts[dir] = counts[dir] + 1;
            }
        }

        /* Negative when it never said. */
        public double of (string dir) {
            return counts[dir] > 0 ? sums[dir] / counts[dir] : -1;
        }
    }

    /* Blocks: some drivers take a while to answer, so call it off the main thread. */
    public Snapshot read (string sys = "/sys", Means? measured = null) {
        var means = measured ?? new Means (sys);
        var snapshot = new Snapshot ();
        read_battery (sys, means, snapshot);
        // Fans go below the temperatures, whatever order the chips come in.
        var fans = new Snapshot ();
        read_sensors (sys, means, snapshot, fans);
        read_nvidia (sys, snapshot);
        // The battery's figure takes a moment to follow a jump in load, and the
        // laptop never uses less than its processor and graphics do.
        if (snapshot.flow == Flow.DISCHARGING && snapshot.watts >= 0) {
            snapshot.watts = double.max (snapshot.watts, snapshot.parts);
        }
        foreach (unowned var fan in fans.rows) {
            snapshot.rows.add (fan);
        }
        return snapshot;
    }

    private string? text (string path) {
        string contents;
        try {
            FileUtils.get_contents (path, out contents);
        } catch (FileError e) {
            return null;
        }
        contents = contents.strip ();
        return contents == "" ? null : contents;
    }

    /* A driver's integer in the unit it stands for; negative when there is none. */
    private double number (string path, double scale) {
        var contents = text (path);
        int64 parsed = 0;
        return contents != null && int64.try_parse (contents, out parsed) ? parsed / scale : -1;
    }

    private GenericArray<string> children (string path) {
        var names = new GenericArray<string> ();
        try {
            var dir = Dir.open (path);
            unowned string? name;
            while ((name = dir.read_name ()) != null) {
                names.add (name);
            }
        } catch (FileError e) {
            // No such class on this machine.
        }
        // hwmon10 after hwmon9.
        names.sort ((a, b) => strcmp (a.collate_key_for_filename (), b.collate_key_for_filename ()));
        return names;
    }

    public string format_watts (double watts) {
        return "%.1f W".printf (watts);
    }

    private string format_celsius (double celsius) {
        return "%.0f °C".printf (celsius);
    }

    /* Of the laptop itself: scope "Device" is a mouse or a headset. */
    private bool is_battery (string dir) {
        return text (dir + "/type") == "Battery" && text (dir + "/scope") != "Device";
    }

    private double battery_watts (string dir) {
        var watts = number (dir + "/power_now", 1e6);
        if (watts < 0) {
            // Some firmware reports a discharge as a negative current.
            var amps = text (dir + "/current_now");
            var volts = number (dir + "/voltage_now", 1e6);
            watts = amps != null && volts > 0 ? double.parse (amps).abs () / 1e6 * volts : -1;
        }
        return watts;
    }

    private double chip_watts (string dir) {
        var watts = number (dir + "/power1_input", 1e6);
        return watts >= 0 ? watts : number (dir + "/power1_average", 1e6);
    }

    private void read_battery (string sys, Means means, Snapshot snapshot) {
        var supplies = Path.build_filename (sys, "class/power_supply");
        var described = false;
        var plugged_in = false;
        foreach (unowned var name in children (supplies)) {
            var dir = Path.build_filename (supplies, name);
            var type = text (dir + "/type");
            plugged_in = plugged_in || (type == "Mains" || type == "USB") && text (dir + "/online") == "1";
            if (type == "USB") {
                read_usb_charger (dir, snapshot);
                continue;
            }
            if (!is_battery (dir)) {
                continue;
            }

            var volts = number (dir + "/voltage_now", 1e6);
            var watts = means.of (dir);
            switch (text (dir + "/status")) {
                case "Discharging":
                    snapshot.flow = Flow.DISCHARGING;
                    break;
                case "Charging":
                    snapshot.flow = Flow.CHARGING;
                    break;
                case "Full":
                case "Not charging":
                    if (snapshot.flow == Flow.UNKNOWN) {
                        snapshot.flow = Flow.PLUGGED_IN;
                    }
                    break;
            }
            // A laptop with two batteries draws on both.
            if (watts >= 0) {
                snapshot.watts = double.max (snapshot.watts, 0) + watts;
            }

            if (!described) {
                described = true;
                describe_battery (dir, volts, snapshot);
            }
        }
        // A charger too weak for the load: the battery gives only the rest.
        if (snapshot.flow == Flow.DISCHARGING && plugged_in) {
            snapshot.flow = Flow.ASSISTING;
        }
    }

    /* What a USB-C charger and the laptop agreed on, not what flows now. */
    private void read_usb_charger (string dir, Snapshot snapshot) {
        var volts = number (dir + "/voltage_now", 1e6);
        var watts = volts * number (dir + "/current_now", 1e6);
        if (text (dir + "/online") == "1" && volts > 0 && watts > 0) {
            snapshot.add (Group.BATTERY, "USB-C charger", "%.0f W, %.0f V".printf (watts, volts));
        }
    }

    private void describe_battery (string dir, double volts, Snapshot snapshot) {
        // In Wh, or on some machines in Ah.
        var unit = "Wh";
        var full = number (dir + "/energy_full", 1e6);
        var design = number (dir + "/energy_full_design", 1e6);
        if (full < 0) {
            unit = "Ah";
            full = number (dir + "/charge_full", 1e6);
            design = number (dir + "/charge_full_design", 1e6);
        }
        if (full > 0 && design > 0) {
            snapshot.add (Group.BATTERY, "Health", "%.0f%%, %.1f of %.1f %s".printf (double.min (full / design, 1) * 100, full, design, unit));
        }
        // 0 is what firmware that does not count says.
        var cycles = number (dir + "/cycle_count", 1);
        if (cycles > 0) {
            snapshot.add (Group.BATTERY, "Charge cycles", "%.0f".printf (cycles));
        }
        var limit = number (dir + "/charge_control_end_threshold", 1);
        if (limit > 0 && limit < 100) {
            snapshot.add (Group.BATTERY, "Charge limit", "%.0f%%".printf (limit));
        }
        if (volts > 0) {
            snapshot.add (Group.BATTERY, "Voltage", "%.1f V".printf (volts));
        }
        var celsius = number (dir + "/temp", 10);
        if (celsius > 0) {
            snapshot.add (Group.BATTERY, "Temperature", format_celsius (celsius));
        }
    }

    private void read_sensors (string sys, Means means, Snapshot snapshot, Snapshot fans) {
        var class_dir = Path.build_filename (sys, "class/hwmon");
        var chips = children (class_dir);
        var drives = 0;
        foreach (unowned var chip in chips) {
            if (text (Path.build_filename (class_dir, chip, "name")) == "nvme") {
                drives++;
            }
        }

        var drive = 0;
        foreach (unowned var chip in chips) {
            var dir = Path.build_filename (class_dir, chip);
            var name = text (dir + "/name") ?? "";
            var celsius = number (dir + "/temp1_input", 1000);
            string? label = null;
            switch (name) {
                case "k10temp":
                case "zenpower":
                case "coretemp":
                    label = "Processor";
                    break;
                case "amdgpu":
                    // Only the graphics built into a processor has this rail, and its
                    // power reading then covers the whole chip.
                    // The processor's own driver has the better temperature.
                    var built_in = text (dir + "/in1_label") == "vddnb";
                    label = built_in ? null : "Graphics card";
                    var watts = means.of (dir);
                    if (watts >= 0) {
                        snapshot.parts += watts;
                        snapshot.add (Group.SENSORS, label ?? "Processor", format_watts (watts));
                    }
                    break;
                case "nvme":
                    drive++;
                    label = drives > 1 ? "SSD %d".printf (drive) : "SSD";
                    break;
                case "drivetemp":
                    label = "Disk";
                    break;
                case "spd5118":
                case "jc42":
                    label = "Memory";
                    break;
                default:
                    if (name.has_prefix ("iwlwifi") || name.has_prefix ("mt79") || name.has_prefix ("ath1")) {
                        label = "Wi-Fi";
                    }
                    break;
            }
            if (label != null && celsius > 0) {
                snapshot.add (Group.SENSORS, label, format_celsius (celsius));
            }
            read_fans (dir, fans);
        }
    }

    private void read_fans (string dir, Snapshot fans) {
        for (var i = 1; i <= 9; i++) {
            var rpm = number ("%s/fan%d_input".printf (dir, i), 1);
            var label = text ("%s/fan%d_label".printf (dir, i));
            // Without a name, 0 is most likely a header with no fan on it.
            if (rpm < 0 || rpm == 0 && label == null) {
                continue;
            }
            fans.add (Group.SENSORS, fan_label (label, fans.rows.length + 1), rpm == 0 ? "Off" : "%.0f rpm".printf (rpm));
        }
    }

    /* "cpu_fan", as the ASUS driver says it, is "CPU fan". */
    private string fan_label (string? label, int position) {
        if (label == null) {
            return "Fan %d".printf (position);
        }
        var words = label.replace ("_", " ");
        foreach (unowned string acronym in new string[] {"cpu", "gpu"}) {
            if (words.has_prefix (acronym + " ")) {
                return acronym.up () + words.substring (acronym.length);
            }
        }
        return words.substring (0, 1).up () + words.substring (1);
    }

    /*
     * NVIDIA's driver has nothing under hwmon. A laptop's card powers down when
     * idle and asking it anything wakes it, so a sleeping one is left alone.
     */
    private void read_nvidia (string sys, Snapshot snapshot) {
        var devices = Path.build_filename (sys, "bus/pci/devices");
        foreach (unowned var name in children (devices)) {
            var dir = Path.build_filename (devices, name);
            if (text (dir + "/vendor") != "0x10de" || !(text (dir + "/class") ?? "").has_prefix ("0x03")) {
                continue;
            }
            if (text (dir + "/power/runtime_status") == "suspended") {
                snapshot.add (Group.SENSORS, "NVIDIA graphics", "Asleep");
                return;
            }
            var program = Environment.find_program_in_path ("nvidia-smi");
            string answer;
            int status;
            if (program == null) {
                return;
            }
            try {
                Process.spawn_sync (null, {program, "--id=" + name, "--query-gpu=power.draw,temperature.gpu", "--format=csv,noheader,nounits"},
                    null, SpawnFlags.STDERR_TO_DEV_NULL, null, out answer, null, out status);
            } catch (SpawnError e) {
                return;
            }
            if (status == 0) {
                parse_nvidia (answer, snapshot);
            }
            return;
        }
    }

    /* "4.12, 45"; a card that cannot tell says "[N/A]". */
    public void parse_nvidia (string answer, Snapshot snapshot) {
        var fields = answer.strip ().split (",");
        double value;
        if (fields.length != 2) {
            return;
        }
        if (double.try_parse (fields[0].strip (), out value)) {
            snapshot.parts += value;
            snapshot.add (Group.SENSORS, "NVIDIA graphics", format_watts (value));
        }
        if (double.try_parse (fields[1].strip (), out value)) {
            snapshot.add (Group.SENSORS, "NVIDIA graphics", format_celsius (value));
        }
    }

    /*
     * UPower's history as stretches to draw. It notes a new reading only when
     * the power changes, so each holds until the next, but not for longer than
     * `hold` seconds: past that the machine was asleep or off.
     * points: (time, watts, UPower's state), in any order.
     */
    public Span[] spans (Variant points, int64 now, int64 hold) {
        var sorted = new GenericArray<Variant> ();
        foreach (var point in points) {
            sorted.add (point);
        }
        sorted.sort ((a, b) => {
            var first = a.get_child_value (0).get_uint32 ();
            var second = b.get_child_value (0).get_uint32 ();
            return first < second ? -1 : first > second ? 1 : 0;
        });
        Span[] found = {};
        for (var i = 0; i < sorted.length; i++) {
            uint32 time, state;
            double watts;
            sorted[i].get ("(udu)", out time, out watts, out state);
            // 1 and 2 are charging and discharging; the rest are markers and idle time.
            if (state != 1 && state != 2 || watts <= 0) {
                continue;
            }
            int64 next = i + 1 < sorted.length ? sorted[i + 1].get_child_value (0).get_uint32 () : now;
            found += Span () {
                start = time,
                end = int64.min (next, (int64) time + hold),
                watts = watts,
                charging = state == 1
            };
        }
        return found;
    }

    /* In the graph's caption: of use alone, unless the hour was all charging. */
    public string summary (Span[] spans) {
        var charging = true;
        foreach (var span in spans) {
            charging = charging && span.charging;
        }
        var peak = 0.0, sum = 0.0;
        int64 seconds = 0;
        foreach (var span in spans) {
            if (span.charging == charging) {
                peak = double.max (peak, span.watts);
                sum += span.watts * (span.end - span.start);
                seconds += span.end - span.start;
            }
        }
        return seconds == 0 ? "" : "Average %.0f W, peak %.0f W".printf (sum / seconds, peak);
    }
}
