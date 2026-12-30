/*
 * The clipboard history: newest first, each copy once, forgotten after the
 * retention time. Kept in $XDG_RUNTIME_DIR, which is memory only the user can
 * read: it survives a restart of this service and is gone at logout, and
 * nothing copied is ever written to a disk.
 */
namespace PantheonSearch {
    public class ClipEntry : Object {
        public string id;
        public ClipKind kind;
        /** When it was last copied, in seconds. */
        public int64 time;
        /** The desktop id of the app it was copied from, or "". */
        public string app = "";
        /** The text of a text, link or colour; the names of files; "" for an image. */
        public string text = "";
        /** Everything to offer again when pasting, by type. */
        public HashTable<string, Bytes> data = new HashTable<string, Bytes> (str_hash, str_equal);

        public string title {
            owned get {
                switch (kind) {
                    case IMAGE: return "Image";
                    case FILES: return files_summary (parse_uris (text));
                    default: return summary (text);
                }
            }
        }

        public size_t bytes {
            get {
                size_t total = 0;
                data.foreach ((type, bytes) => total += bytes.get_size ());
                return total;
            }
        }

        public bool same_as (ClipEntry other) {
            if (kind != other.kind || text != other.text) {
                return false;
            }
            return kind != IMAGE || data["image/png"].compare (other.data["image/png"]) == 0;
        }

        public Variant to_variant () {
            var contents = new VariantBuilder (new VariantType ("a{say}"));
            data.foreach ((type, bytes) => {
                contents.add ("{s@ay}", type, new Variant.from_bytes (VariantType.BYTESTRING, bytes, true));
            });
            return new Variant ("(ixss@a{say})", (int) kind, time, app, text, contents.end ());
        }

        public static ClipEntry? from_variant (string id, Variant variant) {
            if (!variant.is_of_type (new VariantType ("(ixssa{say})")) || !variant.is_normal_form ()) {
                return null;
            }
            var entry = new ClipEntry ();
            entry.id = id;
            entry.kind = (ClipKind) variant.get_child_value (0).get_int32 ();
            entry.time = variant.get_child_value (1).get_int64 ();
            entry.app = variant.get_child_value (2).get_string ();
            entry.text = variant.get_child_value (3).get_string ();
            var contents = variant.get_child_value (4);
            for (size_t i = 0; i < contents.n_children (); i++) {
                var pair = contents.get_child_value (i);
                entry.data[pair.get_child_value (0).get_string ()] = pair.get_child_value (1).get_data_as_bytes ();
            }
            return entry.kind == IMAGE && !("image/png" in entry.data) ? null : entry;
        }
    }

    public class History : Object {
        public const int MAX_ENTRIES = 200;
        /* It is memory: a run of screenshots must not eat it all. */
        public const size_t MAX_BYTES = 96 * 1024 * 1024;

        public signal void changed ();

        public GenericArray<ClipEntry> entries = new GenericArray<ClipEntry> ();
        /** Seconds to keep an entry. */
        public int64 retention = 8 * 3600;

        private string directory;
        private int64 last_id = 0;

        /** Load what `directory` holds; it is created on the first copy. */
        public History (string directory) {
            this.directory = directory;
            try {
                var dir = Dir.open (directory);
                unowned string? name;
                while ((name = dir.read_name ()) != null) {
                    uint8[] raw;
                    FileUtils.get_data (Path.build_filename (directory, name), out raw);
                    var variant = new Variant.from_bytes (new VariantType ("(ixssa{say})"), new Bytes (raw), false);
                    var entry = ClipEntry.from_variant (name, variant);
                    if (entry != null) {
                        entries.add (entry);
                    } else {
                        FileUtils.unlink (Path.build_filename (directory, name));
                    }
                }
            } catch (FileError e) {
                if (!(e is FileError.NOENT)) {
                    warning ("Clipboard history: %s", e.message);
                }
            }
            entries.sort_with_data ((a, b) => a.time == b.time ? strcmp (b.id, a.id) : (a.time < b.time ? 1 : -1));
        }

        /** Put `entry` first, dropping an older copy of the same thing. */
        public void add (ClipEntry entry) {
            for (int i = 0; i < entries.length; i++) {
                if (entries[i].same_as (entry)) {
                    // Copied back from the history itself: the app it first came from says more.
                    if (entry.app == "") {
                        entry.app = entries[i].app;
                    }
                    forget_at (i);
                    break;
                }
            }
            last_id = int64.max (last_id + 1, get_real_time ());
            entry.id = "%016llx".printf (last_id);
            entries.insert (0, entry);
            save (entry);
            expire (entry.time);
            changed ();
        }

        public void remove (ClipEntry entry) {
            uint index;
            if (entries.find (entry, out index)) {
                forget_at ((int) index);
                changed ();
            }
        }

        public void clear () {
            while (entries.length > 0) {
                forget_at (entries.length - 1);
            }
            changed ();
        }

        /** Drop what is past its time, or past the limits. */
        public void expire (int64 now) {
            bool any = false;
            size_t total = 0;
            for (int i = 0; i < entries.length; i++) {
                total += entries[i].bytes;
                if (now - entries[i].time > retention || i >= MAX_ENTRIES || (total > MAX_BYTES && i > 0)) {
                    total -= entries[i].bytes;
                    forget_at (i--);
                    any = true;
                }
            }
            if (any) {
                changed ();
            }
        }

        /** The entries whose text, kind or app name has every word of the folded query. */
        public GenericArray<ClipEntry> search (string query) {
            if (query == "") {
                return entries;
            }
            var found = new GenericArray<ClipEntry> ();
            foreach (unowned var entry in entries) {
                var text = fold ("%s %s %s".printf (entry.kind.label (), entry.app, entry.text));
                bool all = true;
                foreach (unowned var word in query.split (" ")) {
                    all = all && (word == "" || text.contains (word));
                }
                if (all) {
                    found.add (entry);
                }
            }
            return found;
        }

        private void save (ClipEntry entry) {
            DirUtils.create_with_parents (directory, 0700);
            try {
                // PRIVATE: created readable by the user alone.
                File.new_build_filename (directory, entry.id).replace_contents (
                    entry.to_variant ().get_data_as_bytes ().get_data (), null, false, FileCreateFlags.PRIVATE, null);
            } catch (Error e) {
                warning ("Clipboard history: %s", e.message);
            }
        }

        private void forget_at (int index) {
            FileUtils.unlink (Path.build_filename (directory, entries[index].id));
            entries.remove_index (index);
        }
    }
}
