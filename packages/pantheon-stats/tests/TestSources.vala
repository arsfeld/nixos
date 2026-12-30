using Stats;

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
        root = DirUtils.make_tmp ("stats-XXXXXX");
    } catch (Error e) {
        error (e.message);
    }
}

/* "label=value" per row, so one comparison covers order and wording. */
void rows (Sample sample, string[] want) {
    string[] got = {};
    foreach (unowned var row in sample.rows) {
        // Depends on the machine the test runs on.
        if (row.label != "Address") {
            got += "%s=%s".printf (row.label, row.value.replace ("\xc2\xa0", " "));
        }
    }
    if (string.joinv ("|", got) != string.joinv ("|", want)) {
        error ("got\n%s\nwant\n%s", string.joinv ("\n", got), string.joinv ("\n", want));
    }
}

void near (double got, double want) {
    if ((got - want).abs () > 0.001) {
        error ("got %f, want %f", got, want);
    }
}

void process (int pid, string name, int parent, int ticks, int resident = 0, int shared = 0) {
    put (@"proc/$pid/stat", @"$pid ($name) S $parent 1 1 0 -1 0 0 0 0 0 $ticks 0 0 0 20 0 1 0");
    put (@"proc/$pid/statm", @"99999 $resident $shared 0 0 0 0");
}

/* A command line, with | for the NUL that ends each word. */
void arguments (int pid, string words) {
    var line = words.data;
    for (var i = 0; i < line.length; i++) {
        line[i] = line[i] == '|' ? 0 : line[i];
    }
    try {
        FileUtils.set_data (Path.build_filename (root, "proc", pid.to_string (), "cmdline"), line);
    } catch (Error e) {
        error (e.message);
    }
}

void main (string[] args) {
    Test.init (ref args);

    Test.add_func ("/processor", () => {
        fresh ();
        put ("proc/stat", "cpu  100 0 100 800 0 0 0 0 0 0\ncpu0 50 0 50 400 0 0 0 0 0 0\ncpu1 50 0 50 400 0 0 0 0 0 0\nintr 5");
        put ("proc/loadavg", "1.20 0.90 0.80 2/900 4242");
        put ("proc/uptime", "93784.55 1000.00");
        put ("sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq", "1400000");
        put ("sys/devices/system/cpu/cpu1/cpufreq/scaling_cur_freq", "4650000");
        put ("sys/devices/system/cpu/cpufreq/boost", "1");
        var source = new ProcessorSource (root);
        // Nothing to compare the first with.
        var sample = source.read (true);
        assert (sample.main < 0 && sample.parts.length == 0);
        rows (sample, {"Load, 1, 5 and 15 min=1.20  0.90  0.80", "Fastest core=4.7 GHz", "Running for=1 d 2 h"});

        // 200 ticks: 30 in apps, 20 in the kernel, 10 waiting for a disk, which is not work.
        put ("proc/stat", "cpu  130 0 120 940 10 0 0 0 0 0\ncpu0 80 0 60 410 0 0 0 0 0 0\ncpu1 50 0 60 530 10 0 0 0 0 0\nintr 5");
        sample = source.read (true);
        near (sample.main, 0.25);
        assert (sample.parts.length == 2);
        near (sample.parts[0], 0.8);
        near (sample.parts[1], 10.0 / 150);
        rows (sample, {"Apps=15%", "System=10%", "Load, 1, 5 and 15 min=1.20  0.90  0.80", "Fastest core=4.7 GHz", "Running for=1 d 2 h"});

        // Read again at once, then with a core switched off.
        assert (source.read (false).main < 0);
        put ("proc/stat", "cpu  140 0 120 990 10 0 0 0 0 0\ncpu0 90 0 60 460 0 0 0 0 0 0");
        assert (source.read (false).main < 0);
        put ("proc/stat", "cpu  190 0 120 1040 10 0 0 0 0 0\ncpu0 140 0 60 510 0 0 0 0 0 0");
        near (source.read (false).main, 0.5);
        source.forget ();
        assert (source.read (false).main < 0);
        assert (new ProcessorSource ("/nonexistent").read (true).main < 0);
    });

    Test.add_func ("/memory", () => {
        fresh ();
        put ("proc/meminfo", "MemTotal:       33554432 kB\nMemFree:  1048576 kB\nMemAvailable:   25165824 kB\nBuffers: 0 kB\n"
            + "Cached:   16777216 kB\nShmem:   1048576 kB\nSReclaimable: 524288 kB\nSwapTotal:  8388608 kB\nSwapFree:  7340032 kB");
        put ("proc/pressure/memory", "some avg10=12.40 avg60=1.00 avg300=0.00 total=5\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=1");
        var source = new MemorySource (root);
        var sample = source.read (true);
        near (sample.main, 0.25);
        rows (sample, {"In use=8.0 GiB of 32.0 GiB", "Cache=15.5 GiB", "Swap=1.0 GiB of 8.0 GiB", "Waiting for memory=12%"});
        assert (source.read (false).rows.length == 0);

        // No swap, and a kernel without pressure figures.
        fresh ();
        put ("proc/meminfo", "MemTotal: 1048576 kB\nMemAvailable: 524288 kB");
        rows (new MemorySource (root).read (true), {"In use=512.0 MiB of 1.0 GiB", "Cache=0 bytes"});
        assert (new MemorySource ("/nonexistent").read (true).main < 0);
    });

    Test.add_func ("/network", () => {
        fresh ();
        var heading = "Inter-|   Receive\n face |bytes\n";
        put ("proc/net/dev", heading + "    lo: 900 1 0 0 0 0 0 0 900 1\n  wlan0: 1000 1 0 0 0 0 0 0 5000 1\ntailscale0: 77 1 0 0 0 0 0 0 77 1\n eth0:0 0 0 0 0 0 0 0 0 0");
        put ("sys/class/net/wlan0/device/vendor", "0x8086");
        put ("sys/class/net/wlan0/wireless/x", "");
        put ("sys/class/net/wlan0/operstate", "up");
        put ("sys/class/net/eth0/device/vendor", "0x8086");
        put ("sys/class/net/eth0/operstate", "down");
        put ("sys/class/net/tailscale0/operstate", "unknown");
        var source = new NetworkSource (root);
        assert (source.read_at (10000000, false).main < 0);
        put ("proc/net/dev", heading + "    lo: 900000 1 0 0 0 0 0 0 900000 1\n  wlan0: 3001000 1 0 0 0 0 0 0 105000 1\ntailscale0: 777777 1 0 0 0 0 0 0 77 1");
        var sample = source.read_at (12000000, true);
        near (sample.main, 1500000);
        near (sample.second, 50000);
        rows (sample, {"Wi-Fi=wlan0", "Since startup=↓ 3.0 MB  ↑ 105.0 kB"});
        // The card was reset.
        put ("proc/net/dev", heading + "  wlan0: 10 1 0 0 0 0 0 0 10 1");
        near (source.read_at (14000000, false).main, 0);

        put ("sys/class/net/eth0/operstate", "up");
        put ("sys/class/net/eth0/speed", "2500");
        put ("sys/class/net/wlan0/operstate", "down");
        put ("proc/net/dev", heading + "  eth0: 1000 1 0 0 0 0 0 0 0 1");
        rows (new NetworkSource (root).read (true), {"Wired=eth0, 2500 Mb/s", "Since startup=↓ 1.0 kB  ↑ 0 bytes"});
    });

    Test.add_func ("/format", () => {
        assert (format_rate (0) == "0 KB/s");
        assert (format_rate (-1) == "0 KB/s");
        assert (format_rate (999400) == "999 KB/s");
        assert (format_rate (999600) == "1.0 MB/s");
        assert (format_rate (9940000) == "9.9 MB/s");
        assert (format_rate (9960000) == "10 MB/s");
        assert (format_rate (2.5e9) == "2.5 GB/s");
        assert (format_share (0.126) == "13%");
        assert (format_share (1.2) == "100%");
        assert (format_duration (59) == "0 min");
        assert (format_duration (3700) == "1 h 1 min");
    });

    Test.add_func ("/battery", () => {
        fresh ();
        put ("class/power_supply/hidpp_battery_0/type", "Battery");
        put ("class/power_supply/hidpp_battery_0/scope", "Device");
        put ("class/power_supply/hidpp_battery_0/status", "Discharging");
        assert (!on_battery (root));
        put ("class/power_supply/BAT0/type", "Battery");
        put ("class/power_supply/BAT0/status", "Not charging");
        assert (!on_battery (root));
        put ("class/power_supply/BAT0/status", "Discharging");
        assert (on_battery (root));
    });

    Test.add_func ("/apps", () => {
        fresh ();
        put ("proc/stat", "cpu  1000 0 0 9000 0 0 0 0 500 0\ncpu0 1 1 1");
        process (1, "systemd", 0, 50);
        process (2, "kthreadd", 0, 0);
        process (3, "kworker/0:1", 2, 10);
        process (900, "systemd", 1, 5);
        process (1000, ".zen-wrapped", 900, 100, 3000, 1000);
        process (1001, "Web (Content) x", 1000, 100, 1500, 1000);
        process (1100, "bwrap", 900, 0);
        put ("proc/1100/cgroup", "0::/user.slice/app.slice/app-flatpak-org.gnome.Maps-4242.scope");
        process (1101, "gnome-maps", 1100, 40, 5000, 0);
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
        var processes = new Processes (root + "/proc");

        var largest = processes.largest ();
        var page = (double) Posix.sysconf (Posix._SC_PAGESIZE);
        assert (largest.length == 2);
        assert (largest[0].key == "org.gnome.Maps");
        near (largest[0].amount, 5000 * page);
        assert (largest[1].key == "zen");
        near (largest[1].amount, 2500 * page);

        assert (processes.busiest () == null);
        put ("proc/stat", "cpu  1500 0 0 9500 0 0 0 0 900 0");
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
        assert (busiest[0].key == "zen");
        near (busiest[0].amount, 20);
        assert (busiest[1].key == "org.gnome.Maps");
        near (busiest[1].amount, 5);
        assert (busiest[2].key == "io.elementary.wingpanel");
        near (busiest[2].amount, 1);
        assert (busiest[3].key == "meld");
        assert (busiest[4].key == "io.elementary.appcenter" && busiest[5].key == "tailscaled" && busiest[6].key == "avahi-daemon");
        processes.forget ();
        assert (processes.busiest () == null);
        assert (new Processes ("/nonexistent").busiest () == null);
    });

    Test.run ();
}
