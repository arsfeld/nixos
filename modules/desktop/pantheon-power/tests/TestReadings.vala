using Power;

string root;

void put (string path, string contents) {
    var full = Path.build_filename (root, path);
    DirUtils.create_with_parents (Path.get_dirname (full), 0755);
    try {
        FileUtils.set_contents (full, contents + "\n");
    } catch (Error e) {
        error (e.message);
    }
}

void fresh () {
    try {
        root = DirUtils.make_tmp ("power-stats-XXXXXX");
    } catch (Error e) {
        error (e.message);
    }
}

/* "group label=value" per row, so one comparison covers order and wording. */
void rows (Stats.Snapshot snapshot, string[] want) {
    string[] got = {};
    foreach (unowned var row in snapshot.rows) {
        got += "%d %s=%s".printf (row.group, row.label, row.value);
    }
    if (string.joinv ("|", got) != string.joinv ("|", want)) {
        error ("got\n%s\nwant\n%s", string.joinv ("\n", got), string.joinv ("\n", want));
    }
}

void main (string[] args) {
    Test.init (ref args);

    // An ASUS G14: Ryzen with built-in graphics, and an NVIDIA card asleep.
    Test.add_func ("/laptop", () => {
        fresh ();
        put ("class/power_supply/AC0/type", "Mains");
        put ("class/power_supply/hidpp_battery_0/type", "Battery");
        put ("class/power_supply/hidpp_battery_0/scope", "Device");
        put ("class/power_supply/BAT0/type", "Battery");
        put ("class/power_supply/BAT0/status", "Discharging");
        put ("class/power_supply/BAT0/power_now", "14230000");
        put ("class/power_supply/BAT0/voltage_now", "15640000");
        put ("class/power_supply/BAT0/energy_full", "66100000");
        put ("class/power_supply/BAT0/energy_full_design", "76000000");
        put ("class/power_supply/BAT0/cycle_count", "312");
        put ("class/power_supply/BAT0/charge_control_end_threshold", "80");
        put ("class/hwmon/hwmon2/name", "asus");
        put ("class/hwmon/hwmon2/fan1_input", "2300");
        put ("class/hwmon/hwmon2/fan1_label", "cpu_fan");
        put ("class/hwmon/hwmon2/fan2_input", "0");
        put ("class/hwmon/hwmon2/fan2_label", "gpu_fan");
        put ("class/hwmon/hwmon3/name", "nvme");
        put ("class/hwmon/hwmon3/temp1_input", "41850");
        put ("class/hwmon/hwmon4/name", "k10temp");
        put ("class/hwmon/hwmon4/temp1_input", "62375");
        put ("class/hwmon/hwmon10/name", "amdgpu");
        put ("class/hwmon/hwmon10/in1_label", "vddnb");
        put ("class/hwmon/hwmon10/temp1_input", "58000");
        put ("class/hwmon/hwmon10/power1_average", "6120000");
        put ("bus/pci/devices/0000:01:00.0/vendor", "0x10de");
        put ("bus/pci/devices/0000:01:00.0/class", "0x030000");
        put ("bus/pci/devices/0000:01:00.0/power/runtime_status", "suspended");
        var snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.DISCHARGING);
        assert ((snapshot.watts - 14.23).abs () < 0.001);
        rows (snapshot, {
            "0 Processor=6.1 W  ·  62 °C", "1 Health=87%, 66.1 of 76.0 Wh", "1 Charge cycles=312", "1 Charge limit=80%", "1 Voltage=15.6 V",
            "0 SSD=42 °C", "0 NVIDIA graphics=Asleep", "0 CPU fan=2300 rpm", "0 GPU fan=Off"
        });
    });

    // Reports a current, signed, and a charge in Ah; two of them.
    Test.add_func ("/two-batteries", () => {
        fresh ();
        foreach (unowned string name in new string[] {"BAT0", "BAT1"}) {
            put (@"class/power_supply/$name/type", "Battery");
            put (@"class/power_supply/$name/status", name == "BAT0" ? "Not charging" : "Charging");
            put (@"class/power_supply/$name/current_now", "-1000000");
            put (@"class/power_supply/$name/voltage_now", "12000000");
            put (@"class/power_supply/$name/charge_full", "5000000");
            put (@"class/power_supply/$name/charge_full_design", "4000000");
            put (@"class/power_supply/$name/cycle_count", "0");
        }
        var snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.CHARGING);
        assert ((snapshot.watts - 24).abs () < 0.001);
        rows (snapshot, {"1 Health=100%, 5.0 of 4.0 Ah", "1 Voltage=12.0 V"});
    });

    // A desktop: no battery, two drives, a graphics card, unnamed fan headers.
    Test.add_func ("/desktop", () => {
        fresh ();
        put ("class/hwmon/hwmon0/name", "nvme");
        put ("class/hwmon/hwmon0/temp1_input", "40000");
        put ("class/hwmon/hwmon1/name", "nvme");
        put ("class/hwmon/hwmon1/temp1_input", "50000");
        put ("class/hwmon/hwmon2/name", "amdgpu");
        put ("class/hwmon/hwmon2/temp1_input", "45000");
        put ("class/hwmon/hwmon2/power1_input", "31000000");
        put ("class/hwmon/hwmon3/name", "nct6798");
        put ("class/hwmon/hwmon3/fan1_input", "0");
        put ("class/hwmon/hwmon3/fan2_input", "900");
        var snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.UNKNOWN && snapshot.watts < 0);
        rows (snapshot, {"0 SSD 1=40 °C", "0 SSD 2=50 °C", "0 Graphics card=31.0 W  ·  45 °C", "0 Fan 1=900 rpm"});
    });

    Test.add_func ("/nothing", () => {
        fresh ();
        rows (Stats.read (root), {});
        rows (Stats.read ("/nonexistent"), {});
    });

    Test.add_func ("/nvidia", () => {
        var snapshot = new Stats.Snapshot ();
        Stats.parse_nvidia ("4.12, 45\n", snapshot);
        rows (snapshot, {"0 NVIDIA graphics=4.1 W  ·  45 °C"});
        snapshot = new Stats.Snapshot ();
        Stats.parse_nvidia ("[N/A], 45", snapshot);
        rows (snapshot, {"0 NVIDIA graphics=45 °C"});
        snapshot = new Stats.Snapshot ();
        Stats.parse_nvidia ("No devices were found", snapshot);
        rows (snapshot, {});
    });

    Test.add_func ("/history", () => {
        Variant points;
        try {
            // Newest first, a marker from a restart, and a night asleep after 1100.
            points = Variant.parse (new VariantType ("a(udu)"), "[(9000, 8.0, 1), (1100, 12.0, 2), (1050, 0.0, 0), (1000, 10.0, 2)]");
        } catch (Error e) {
            error (e.message);
        }
        var spans = Stats.spans (points, 9060, 600);
        assert (spans.length == 3);
        assert (spans[0].start == 1000 && spans[0].end == 1050 && spans[0].watts == 10.0 && !spans[0].charging);
        assert (spans[1].start == 1100 && spans[1].end == 1700);
        assert (spans[2].start == 9000 && spans[2].end == 9060 && spans[2].charging);
        assert (Stats.spans (new Variant ("a(udu)", null), 9060, 600).length == 0);
    });

    Test.run ();
}
