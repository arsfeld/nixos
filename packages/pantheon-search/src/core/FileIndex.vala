/*
 * The names of the files in the home folder, held in memory. There is no
 * indexing service and no database: a walk that only reads directories (no
 * stat, no file contents) took 0.4 s for 170,000 names, or 10 s with nothing
 * cached yet, so it is simply done again, in the background, when the launcher
 * opens and the last one is old.
 */
namespace PantheonSearch {
    public class FileIndex : Object {
        public struct Hit {
            public unowned string path;
            public bool folder;
            public int score;
        }

        private const int DT_DIR = 4;
        private const int DT_REG = 8;
        private const int DT_LNK = 10;
        /* A home folder with more than this has a tree nobody searches by name. */
        private const int LIMIT = 300000;
        private const int MAX_DEPTH = 12;
        /* Machine-made trees: thousands of names, none of them typed by a person. */
        private const string[] SKIP = {
            "node_modules", "target", "__pycache__", "venv", "build", "dist", "vendor", "site-packages",
            "lost+found", "steamapps", "SteamLibrary", "go"
        };

        private GenericArray<string> paths = new GenericArray<string> ();
        private GenericArray<string> names = new GenericArray<string> ();
        private GenericArray<bool> folders = new GenericArray<bool> ();

        public int size {
            get { return paths.length; }
        }

        /** Walk `root`. Runs in a thread; the result is not shared until it returns. */
        public static FileIndex build (string root) {
            var index = new FileIndex ();
            index.walk (root, mount_points ());
            return index;
        }

        /* Other filesystems under home (network shares, FUSE) are not entered: one that hangs would hang the walk. */
        private static GenericSet<string> mount_points () {
            var points = new GenericSet<string> (str_hash, str_equal);
            string mounts;
            try {
                FileUtils.get_contents ("/proc/self/mounts", out mounts);
            } catch (FileError e) {
                return points;
            }
            foreach (unowned var line in mounts.split ("\n")) {
                var fields = line.split (" ");
                if (fields.length > 1) {
                    points.add (fields[1].compress ()); // spaces are written \040
                }
            }
            return points;
        }

        private void walk (string root, GenericSet<string> mounts) {
            var queue = new Queue<string> ();
            var depths = new Queue<int> ();
            queue.push_tail (root);
            depths.push_tail (0);
            // Breadth first, so what the limit cuts off is the deepest.
            while (!queue.is_empty () && paths.length < LIMIT) {
                var directory = queue.pop_head ();
                int depth = depths.pop_head ();
                var handle = Posix.opendir (directory);
                if (handle == null) {
                    continue;
                }
                // Inside a git checkout only the first levels count: the rest is the project's business.
                bool checkout = depth > 0 && FileUtils.test (directory + "/.git", FileTest.EXISTS);
                unowned Posix.DirEnt? entry;
                while ((entry = Posix.readdir (handle)) != null) {
                    unowned string name = (string) entry.d_name;
                    if (name.has_prefix (".") || !name.validate ()) {
                        continue;
                    }
                    if (entry.d_type != DT_DIR && entry.d_type != DT_REG && entry.d_type != DT_LNK) {
                        continue;
                    }
                    var path = directory == "/" ? "/" + name : directory + "/" + name;
                    bool folder = entry.d_type == DT_DIR;
                    if (folder && name in SKIP) {
                        continue;
                    }
                    paths.add (path);
                    names.add (fold (name));
                    folders.add (folder);
                    if (folder && depth + 1 < MAX_DEPTH && !mounts.contains (path)) {
                        queue.push_tail (path);
                        depths.push_tail (checkout ? int.max (depth + 1, MAX_DEPTH - 2) : depth + 1);
                    }
                }
            }
        }

        /** The best `count` matches for a folded query, best first. */
        public Hit[] search (string query, int count, Cancellable? cancellable = null) {
            var hits = new GenericArray<int> ();
            var scores = new GenericArray<int> ();
            for (int i = 0; i < names.length; i++) {
                if (i % 4096 == 0 && cancellable != null && cancellable.is_cancelled ()) {
                    return {};
                }
                int score = match_score (query, names[i]);
                if (score == 0) {
                    continue;
                }
                // Near the top of the home folder beats buried in it.
                int depth = 0;
                unowned string path = paths[i];
                for (int at = path.index_of_char ('/'); at >= 0; at = path.index_of_char ('/', at + 1)) {
                    depth++;
                }
                hits.add (i);
                scores.add (score * 4 - int.min (depth, 20) + (folders[i] ? 2 : 0));
            }
            Hit[] best = {};
            while (best.length < count) {
                int top = -1;
                for (int i = 0; i < scores.length; i++) {
                    if (scores[i] > 0 && (top < 0 || scores[i] > scores[top])) {
                        top = i;
                    }
                }
                if (top < 0) {
                    break;
                }
                best += Hit () { path = paths[hits[top]], folder = folders[hits[top]], score = scores[top] / 4 };
                scores[top] = 0;
            }
            return best;
        }
    }
}
