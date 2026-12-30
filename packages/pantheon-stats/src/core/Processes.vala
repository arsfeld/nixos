/*
 * Which apps keep the processor busy or hold the most memory, from /proc. No GTK, like Sources.vala,
 * and tested the same way. Linux has no per-app energy figure to match the one
 * macOS gives, so this is processor time and says so.
 */
namespace Stats {
    public class App : Object {
        /* A program's name, or a Flatpak's ID. */
        public string key { get; construct; }
        /* Percent of the whole processor, or bytes. */
        public double amount { get; set; }

        public App (string key, double amount) {
            Object (key: key, amount: amount);
        }
    }

    public class Processes : Object {
        private class Process : Object {
            public int parent;
            public string name;
            /* Once asked for: see name_of (). */
            public string? full_name = null;
            public uint64 ticks;
        }

        public string proc { get; construct; default = "/proc"; }

        private HashTable<int, Process>? before = null;
        private uint64 total_before = 0;

        public Processes (string proc = "/proc") {
            Object (proc: proc);
        }

        /* The next call measures from here again, not from the last time the popover was open. */
        public void forget () {
            before = null;
        }

        /* Busiest first, over the time since the last call; null on the first. */
        public GenericArray<App>? busiest () {
            var total = total_ticks ();
            var processes = scan ();
            var previous = before;
            var elapsed = total - total_before;
            before = processes;
            total_before = total;
            if (previous == null || elapsed == 0 || elapsed > int64.MAX) {
                return null;
            }

            return by_app (processes, (pid, process) => {
                // One that is new since last time has spent all its time since.
                var old = previous[pid];
                var ticks = old == null ? process.ticks : process.ticks - uint64.min (old.ticks, process.ticks);
                return 100.0 * ticks / elapsed;
            });
        }

        /*
         * Most memory first, in bytes: what each process has to itself. Memory
         * it shares would be counted once for every process of the same app.
         */
        public GenericArray<App> largest () {
            var page = (double) Posix.sysconf (Posix._SC_PAGESIZE);
            return by_app (scan (), (pid, process) => {
                var fields = (text (Path.build_filename (proc, pid.to_string (), "statm")) ?? "").split (" ");
                return fields.length < 3 ? 0 : double.max (double.parse (fields[1]) - double.parse (fields[2]), 0) * page;
            });
        }

        private delegate double Amount (int pid, Process process);

        /* By the app that started them: a browser is dozens of processes. */
        private GenericArray<App> by_app (HashTable<int, Process> processes, Amount amount_of) {
            var by_root = new HashTable<int, App> (direct_hash, direct_equal);
            var by_key = new HashTable<string, App> (str_hash, str_equal);
            var apps = new GenericArray<App> ();
            processes.foreach ((pid, process) => {
                var amount = amount_of (pid, process);
                var root = root_of (processes, pid);
                if (amount <= 0 || root < 0) {
                    return;
                }
                var app = by_root[root];
                if (app == null) {
                    var key = key_of (processes[root], root);
                    app = by_key[key];
                    if (app == null) {
                        app = new App (key, 0);
                        by_key[key] = app;
                        apps.add (app);
                    }
                    by_root[root] = app;
                }
                app.amount += amount;
            });
            apps.sort ((a, b) => a.amount != b.amount ? (a.amount < b.amount ? 1 : -1) : strcmp (a.key, b.key));
            return apps;
        }

        private uint64 total_ticks () {
            // The whole processor comes first; the count below ends before its cores.
            var fields = (text (proc + "/stat") ?? "").split_set (" \n");
            uint64 total = 0;
            var counted = 0;
            // user to steal; the guest times after them are in user already.
            for (var i = 1; i < fields.length && counted < 8; i++) {
                if (fields[i] != "") {
                    total += uint64.parse (fields[i]);
                    counted++;
                }
            }
            return total;
        }

        private HashTable<int, Process> scan () {
            var found = new HashTable<int, Process> (direct_hash, direct_equal);
            Dir dir;
            try {
                dir = Dir.open (proc);
            } catch (FileError e) {
                return found;
            }
            unowned string? entry;
            while ((entry = dir.read_name ()) != null) {
                if (!entry[0].isdigit ()) {
                    continue;
                }
                var stat = text (Path.build_filename (proc, entry, "stat"));
                // The name is in brackets and may hold brackets and spaces of its own.
                var open = stat == null ? -1 : stat.index_of_char ('(');
                var close = stat == null ? -1 : stat.last_index_of_char (')');
                if (open < 0 || close < open) {
                    continue;
                }
                var fields = stat.substring (close + 1).strip ().split (" ");
                if (fields.length < 13) {
                    continue;
                }
                found[int.parse (entry)] = new Process () {
                    name = stat.substring (open + 1, close - open - 1),
                    parent = int.parse (fields[1]),
                    ticks = uint64.parse (fields[11]) + uint64.parse (fields[12])
                };
            }
            return found;
        }

        /* The ancestor that stands for the app; -1 for the kernel's own threads. */
        private int root_of (HashTable<int, Process> processes, int pid) {
            var root = pid;
            // The limit is for a parent that changed while /proc was being read.
            for (var i = 0; i < 100; i++) {
                var parent = processes[root].parent;
                if (root == 2 || parent == 2) {
                    return -1;
                }
                if (parent <= 1 || processes[parent] == null || starts_apps (name_of (processes[parent], parent))) {
                    return root;
                }
                root = parent;
            }
            return root;
        }

        private static bool starts_apps (string name) {
            return name == "systemd" || name.has_prefix ("gnome-session") || name == "gala" || name == "io.elementary.dock";
        }

        private static bool runs_scripts (string name) {
            return name.has_prefix ("python") || name in new string[] {"bash", "gjs", "node", "perl", "ruby", "sh"};
        }

        /* Separated by NULs, so text () would stop at the first. */
        private static string[] arguments (string path) {
            string[] found = {};
            uint8[] data;
            try {
                FileUtils.get_data (path, out data);
            } catch (FileError e) {
                return found;
            }
            var word = new StringBuilder ();
            foreach (var byte in data) {
                if (byte == 0) {
                    found += word.str;
                    word.truncate ();
                } else {
                    word.append_c ((char) byte);
                }
            }
            if (word.len > 0) {
                found += word.str;
            }
            return found;
        }

        /*
         * The kernel cuts names at 15 characters; the command line has the rest.
         * Nix runs `app` as `.app-wrapped`, cut as well, so that all of elementary's
         * apps are `.io.elementary.`, but leaves the command line as it was.
         */
        private string name_of (Process process, int pid) {
            if (process.full_name != null) {
                return process.full_name;
            }
            var name = process.name;
            var command = arguments (Path.build_filename (proc, pid.to_string (), "cmdline"));
            if (command.length > 0) {
                // Some write what they are doing there: "avahi-daemon: running [host]".
                var program = Path.get_basename (command[0].split (": ")[0]);
                if (program.has_prefix (name) || name.has_prefix (".") && program.has_prefix (name.substring (1).split ("-w")[0])) {
                    name = program;
                }
            }
            if (name.has_prefix (".")) {
                name = name.substring (1);
                var wrapped = name.last_index_of ("-w");
                if (wrapped > 0) {
                    name = name.substring (0, wrapped);
                }
            }
            process.full_name = name;
            return name;
        }

        private string key_of (Process process, int pid) {
            var dir = Path.build_filename (proc, pid.to_string ());
            if (process.name == "bwrap") {
                // Flatpak names the scope app-flatpak-<ID>-<number>.scope.
                var cgroup = text (dir + "/cgroup") ?? "";
                var start = cgroup.index_of ("app-flatpak-");
                var end = cgroup.last_index_of_char ('-');
                if (start >= 0 && end > start + 12) {
                    return cgroup.substring (start + 12, end - start - 12);
                }
            }
            var name = name_of (process, pid);
            var command = arguments (dir + "/cmdline");
            // A script is known by its own name, not by what runs it.
            if (command.length > 1 && runs_scripts (name) && command[1] != "" && !command[1].has_prefix ("-")) {
                name = Path.get_basename (command[1]);
            }
            return name;
        }
    }
}
