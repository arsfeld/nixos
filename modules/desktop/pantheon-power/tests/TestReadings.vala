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

void process (int pid, string name, int parent, int ticks) {
    put (@"$pid/stat", @"$pid ($name) S $parent 1 1 0 -1 0 0 0 0 0 $ticks 0 0 0 20 0 1 0");
}

/* A command line, with | for the NUL that ends each word. */
void arguments (int pid, string words) {
    var line = words.data;
    for (var i = 0; i < line.length; i++) {
        line[i] = line[i] == '|' ? 0 : line[i];
    }
    try {
        FileUtils.set_data (Path.build_filename (root, pid.to_string (), "cmdline"), line);
    } catch (Error e) {
        error (e.message);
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

    // Power use never shows less than the parts it is made of, while the battery's figure catches up.
    Test.add_func ("/adds-up", () => {
        fresh ();
        put ("class/power_supply/AC0/type", "Mains");
        put ("class/power_supply/AC0/online", "0");
        put ("class/power_supply/BAT0/type", "Battery");
        put ("class/power_supply/BAT0/status", "Discharging");
        put ("class/power_supply/BAT0/power_now", "15000000");
        put ("class/hwmon/hwmon4/name", "amdgpu");
        put ("class/hwmon/hwmon4/in1_label", "vddnb");
        put ("class/hwmon/hwmon4/power1_input", "38000000");
        assert (Stats.read (root).watts == 38);
        // On a charger the battery's figure is not the laptop's use.
        put ("class/power_supply/AC0/online", "1");
        var snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.ASSISTING && snapshot.watts == 15);
        put ("class/power_supply/BAT0/status", "Charging");
        snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.CHARGING && snapshot.watts == 15);
    });

    // The processor's figure jumps about: shown is the mean, over the same time as the battery's.
    Test.add_func ("/means", () => {
        fresh ();
        put ("class/power_supply/BAT0/type", "Battery");
        put ("class/power_supply/BAT0/status", "Discharging");
        put ("class/power_supply/BAT0/power_now", "20000000");
        put ("class/hwmon/hwmon4/name", "amdgpu");
        put ("class/hwmon/hwmon4/in1_label", "vddnb");
        put ("class/hwmon/hwmon4/power1_input", "4000000");
        var chip = Path.build_filename (root, "class/hwmon/hwmon4");
        var means = new Stats.Means (root);
        means.note (chip, 38);
        means.note (chip, -1); // no answer
        assert (means.of (chip) == 21);
        assert (means.of ("/nonexistent") < 0);
        put ("class/hwmon/hwmon4/power1_input", "38000000");
        rows (Stats.read (root, means), {"0 Processor=21.0 W"});

        var start = get_monotonic_time ();
        means = new Stats.Means (root, 400);
        assert (get_monotonic_time () - start >= 400000);
        assert (means.of (chip) == 38);
        var cancelled = new Cancellable ();
        cancelled.cancel ();
        start = get_monotonic_time ();
        means = new Stats.Means (root, 60000, cancelled);
        assert (get_monotonic_time () - start < 10000000 && means.of (chip) == 38);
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
        foreach (unowned string port in new string[] {"1", "2"}) {
            put (@"class/power_supply/ucsi-source-psy-$port/type", "USB");
            put (@"class/power_supply/ucsi-source-psy-$port/online", port == "1" ? "1" : "0");
            put (@"class/power_supply/ucsi-source-psy-$port/voltage_now", "20000000");
            put (@"class/power_supply/ucsi-source-psy-$port/current_now", "3250000");
        }
        var snapshot = Stats.read (root);
        assert (snapshot.flow == Stats.Flow.CHARGING);
        assert ((snapshot.watts - 24).abs () < 0.001);
        rows (snapshot, {"1 Health=100%, 5.0 of 4.0 Ah", "1 Voltage=12.0 V", "1 USB-C charger=65 W, 20 V"});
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
        assert (Stats.summary (spans) == "Average 12 W, peak 12 W"); // 50 s at 10 W, 600 s at 12 W
        assert (Stats.summary (spans[2:3]) == "Average 8 W, peak 8 W");
        assert (Stats.summary ({}) == "");
        assert (Stats.spans (new Variant ("a(udu)", null), 9060, 600).length == 0);
    });

    Test.add_func ("/apps", () => {
        fresh ();
        put ("stat", "cpu  1000 0 0 9000 0 0 0 0 500 0\ncpu0 1 1 1");
        process (1, "systemd", 0, 50);
        process (2, "kthreadd", 0, 0);
        process (3, "kworker/0:1", 2, 10);
        process (900, "systemd", 1, 5);
        process (1000, ".zen-wrapped", 900, 100);
        process (1001, "Web (Content) x", 1000, 100);
        process (1100, "bwrap", 900, 0);
        put ("1100/cgroup", "0::/user.slice/app.slice/app-flatpak-org.gnome.Maps-4242.scope");
        process (1101, "gnome-maps", 1100, 40);
        process (1200, "gala", 900, 10);
        process (1201, "io.elementary.w", 1200, 10);
        arguments (1201, "/usr/bin/io.elementary.wingpanel|");
        process (1300, "python3.13", 900, 0);
        arguments (1300, "/usr/bin/python3.13|/usr/bin/meld|--diff|");
        // As Nix wraps them.
        process (1400, ".gala-wrapped", 900, 0);
        arguments (1400, "/nix/store/x/bin/gala|");
        process (1401, ".io.elementary.", 1400, 0);
        arguments (1401, "/nix/store/x/bin/io.elementary.dock|");
        process (1402, ".io.elementary.", 1401, 0);
        arguments (1402, "/nix/store/x/bin/io.elementary.appcenter|-s|");
        process (1403, ".tailscaled-wra", 1, 0);
        arguments (1403, "/nix/store/x/bin/tailscaled|");
        process (1404, "avahi-daemon", 1, 0);
        arguments (1404, "avahi-daemon: running [host.local]|");
        var processes = new Stats.Processes (root);
        assert (processes.busiest () == null);
        put ("stat", "cpu  1500 0 0 9500 0 0 0 0 900 0");
        process (3, "kworker/0:1", 2, 510);
        process (1000, ".zen-wrapped", 900, 150);
        process (1001, "Web (Content) x", 1000, 200);
        process (1002, "Isolated Web Co", 1001, 50); // started since
        process (1101, "gnome-maps", 1100, 90);
        process (1201, "io.elementary.w", 1200, 20);
        process (1300, "python3.13", 900, 5);
        process (1402, ".io.elementary.", 1401, 4);
        process (1403, ".tailscaled-wra", 1, 3);
        process (1404, "avahi-daemon", 1, 2);
        var busiest = processes.busiest ();
        assert (busiest.length == 7);
        assert (busiest[0].key == "zen" && (busiest[0].share - 20).abs () < 0.01);
        assert (busiest[1].key == "org.gnome.Maps" && (busiest[1].share - 5).abs () < 0.01);
        assert (busiest[2].key == "io.elementary.wingpanel" && (busiest[2].share - 1).abs () < 0.01);
        assert (busiest[3].key == "meld");
        assert (busiest[4].key == "io.elementary.appcenter" && busiest[5].key == "tailscaled" && busiest[6].key == "avahi-daemon");
        processes.forget ();
        assert (processes.busiest () == null);
        assert (new Stats.Processes ("/nonexistent").busiest () == null);
    });

    Test.run ();
}
