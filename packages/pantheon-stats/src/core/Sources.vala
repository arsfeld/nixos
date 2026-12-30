/* The readings themselves, from /proc and /sys. Each takes its root, for the tests. */
namespace Stats {
    private string format_memory (double kib) {
        return format_size ((uint64) (kib * 1024), FormatSizeFlags.IEC_UNITS);
    }

    public class ProcessorSource : Source {
        public string root { get; construct; default = "/"; }

        private struct Ticks {
            public uint64 busy;
            public uint64 total;
            public uint64 system;
        }

        private Ticks[] before = {};
        private Processes processes;

        public ProcessorSource (string root = "/") {
            Object (root: root);
        }

        construct {
            processes = new Processes (root + "/proc");
        }

        public override void forget () {
            before = {};
            processes.forget ();
        }

        public override Sample read (bool detail) {
            var sample = new Sample ();
            Ticks[] now = {};
            double[] cores = {};
            foreach (unowned var line in (text (root + "/proc/stat") ?? "").split ("\n")) {
                // The whole processor first, then "cpu0" and so on, then other things.
                if (!line.has_prefix ("cpu")) {
                    break;
                }
                now += parse (words (line));
            }
            // As many as last time: a core can be switched off.
            if (now.length > 0 && now.length == before.length) {
                for (var i = 0; i < now.length; i++) {
                    var elapsed = (double) now[i].total - before[i].total;
                    var share = elapsed > 0 ? (((double) now[i].busy - before[i].busy) / elapsed).clamp (0, 1) : 0;
                    if (i > 0) {
                        cores += share;
                        continue;
                    }
                    if (elapsed <= 0) {
                        break;
                    }
                    sample.main = share;
                    if (detail) {
                        var system = (((double) now[0].system - before[0].system) / elapsed).clamp (0, 1);
                        sample.add ("Apps", format_share (share - system));
                        sample.add ("System", format_share (system));
                    }
                }
            }
            sample.parts = cores;
            before = now;
            if (detail) {
                describe (sample);
                sample.apps = processes.busiest ();
            } else {
                processes.forget ();
            }
            return sample;
        }

        /* user nice system idle iowait irq softirq steal */
        private static Ticks parse (string[] fields) {
            var ticks = Ticks ();
            for (var i = 1; i < fields.length && i <= 8; i++) {
                var value = uint64.parse (fields[i]);
                ticks.total += value;
                if (i != 4 && i != 5) {
                    ticks.busy += value;
                }
                if (i == 3 || i == 6 || i == 7) {
                    ticks.system += value;
                }
            }
            return ticks;
        }

        private void describe (Sample sample) {
            var load = words (text (root + "/proc/loadavg") ?? "");
            if (load.length >= 3) {
                sample.add ("Load, 1, 5 and 15 min", "%s  %s  %s".printf (load[0], load[1], load[2]));
            }
            double fastest = 0;
            var cpus = root + "/sys/devices/system/cpu";
            foreach (unowned var name in children (cpus)) {
                if (name.has_prefix ("cpu") && name.length > 3 && name[3].isdigit ()) {
                    fastest = double.max (fastest, double.parse (text (cpus + "/" + name + "/cpufreq/scaling_cur_freq") ?? "0"));
                }
            }
            if (fastest > 0) {
                sample.add ("Fastest core", "%.1f GHz".printf (fastest / 1e6));
            }
            var uptime = (int64) double.parse (text (root + "/proc/uptime") ?? "0");
            if (uptime > 0) {
                sample.add ("Running for", format_duration (uptime));
            }
        }
    }

    public string format_duration (int64 seconds) {
        var days = seconds / 86400;
        var hours = seconds / 3600 % 24;
        var minutes = seconds / 60 % 60;
        if (days > 0) {
            return "%s d %s h".printf (days.to_string (), hours.to_string ());
        }
        return hours > 0 ? "%s h %s min".printf (hours.to_string (), minutes.to_string ()) : "%s min".printf (minutes.to_string ());
    }

    public class MemorySource : Source {
        public string root { get; construct; default = "/"; }
        private Processes processes;

        public MemorySource (string root = "/") {
            Object (root: root);
        }

        construct {
            processes = new Processes (root + "/proc");
        }

        public override Sample read (bool detail) {
            var sample = new Sample ();
            var kib = new HashTable<string, double?> (str_hash, str_equal);
            foreach (unowned var line in (text (root + "/proc/meminfo") ?? "").split ("\n")) {
                var fields = words (line);
                if (fields.length >= 2) {
                    kib[fields[0].replace (":", "")] = double.parse (fields[1]);
                }
            }
            var total = kib["MemTotal"];
            var available = kib["MemAvailable"];
            if (total == null || available == null || total <= 0) {
                return sample;
            }
            sample.main = (1 - available / total).clamp (0, 1);
            if (!detail) {
                return sample;
            }

            sample.add ("In use", "%s of %s".printf (format_memory (total - available), format_memory (total)));
            // Files kept at hand, given up as soon as an app needs the room.
            sample.add ("Cache", format_memory (double.max ((kib["Cached"] ?? 0) + (kib["Buffers"] ?? 0) + (kib["SReclaimable"] ?? 0) - (kib["Shmem"] ?? 0), 0)));
            var swap = kib["SwapTotal"] ?? 0;
            if (swap > 0) {
                sample.add ("Swap", "%s of %s".printf (format_memory (swap - (kib["SwapFree"] ?? 0)), format_memory (swap)));
            }
            // "some avg10=0.00 …": how much of the last 10 s some app waited for memory.
            var pressure = words (text (root + "/proc/pressure/memory") ?? "");
            if (pressure.length > 1 && pressure[1].has_prefix ("avg10=")) {
                sample.add ("Waiting for memory", "%.0f%%".printf (double.parse (pressure[1].substring (6))));
            }
            sample.apps = processes.largest ();
            return sample;
        }
    }

    public class NetworkSource : Source {
        public string root { get; construct; default = "/"; }

        private class Count : Object {
            public uint64 down;
            public uint64 up;
        }

        private HashTable<string, Count>? before = null;
        private int64 time_before = 0;

        public NetworkSource (string root = "/") {
            Object (root: root);
        }

        public override void forget () {
            before = null;
        }

        public override Sample read (bool detail) {
            return read_at (get_monotonic_time (), detail);
        }

        /* now: microseconds. */
        public Sample read_at (int64 now, bool detail) {
            var sample = new Sample ();
            var counts = new HashTable<string, Count> (str_hash, str_equal);
            var names = new GenericArray<string> ();
            foreach (unowned var line in (text (root + "/proc/net/dev") ?? "").split ("\n")) {
                var colon = line.index_of_char (':');
                if (colon < 0) {
                    continue;
                }
                var name = line.substring (0, colon).strip ();
                var fields = words (line.substring (colon + 1));
                // Hardware only: a VPN's or a container's traffic goes over it as well.
                if (fields.length < 9 || !FileUtils.test (root + "/sys/class/net/" + name + "/device", FileTest.EXISTS)) {
                    continue;
                }
                counts[name] = new Count () {
                    down = uint64.parse (fields[0]),
                    up = uint64.parse (fields[8])
                };
                names.add (name);
            }

            var seconds = (now - time_before) / 1e6;
            if (before != null && seconds > 0) {
                double down = 0, up = 0;
                foreach (unowned var name in names) {
                    var old = before[name];
                    // Counts start over when a device comes back.
                    if (old != null && counts[name].down >= old.down && counts[name].up >= old.up) {
                        down += counts[name].down - old.down;
                        up += counts[name].up - old.up;
                    }
                }
                sample.main = down / seconds;
                sample.second = up / seconds;
            }
            before = counts;
            time_before = now;

            if (detail) {
                foreach (unowned var name in names) {
                    describe (sample, name, counts[name]);
                }
                var address = local_address ();
                if (address != null) {
                    sample.add ("Address", address);
                }
            }
            return sample;
        }

        private void describe (Sample sample, string name, Count count) {
            var dir = root + "/sys/class/net/" + name;
            if (text (dir + "/operstate") != "up") {
                return;
            }
            var wireless = FileUtils.test (dir + "/wireless", FileTest.EXISTS);
            var megabits = wireless ? 0 : int.parse (text (dir + "/speed") ?? "0");
            sample.add (wireless ? "Wi-Fi" : "Wired", megabits > 0 ? "%s, %d Mb/s".printf (name, megabits) : name);
            sample.add ("Since startup", "↓ %s  ↑ %s".printf (format_size (count.down), format_size (count.up)));
        }

        /* The one used to reach the internet. Connecting a UDP socket sends nothing. */
        private static string? local_address () {
            try {
                var socket = new Socket (SocketFamily.IPV4, SocketType.DATAGRAM, SocketProtocol.UDP);
                socket.connect (new InetSocketAddress.from_string ("192.0.2.1", 9));
                return ((InetSocketAddress) socket.local_address).address.to_string ();
            } catch (Error e) {
                return null;
            }
        }
    }
}
