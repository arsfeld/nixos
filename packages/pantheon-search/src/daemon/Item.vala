/* One thing the launcher can show and do. */
namespace PantheonSearch {
    public enum Mode {
        ALL, APPS, FILES, ACTIONS, CLIPBOARD;

        public string placeholder () {
            switch (this) {
                case APPS: return "Search apps";
                case FILES: return "Search files";
                case ACTIONS: return "Search actions and settings";
                case CLIPBOARD: return "Search clipboard";
                default: return "Search";
            }
        }

        /** What this tab lists first and in full. */
        public Section[] own () {
            switch (this) {
                case APPS: return {Section.APPS};
                case FILES: return {Section.FILES};
                case ACTIONS: return {Section.ACTIONS, Section.SETTINGS};
                case CLIPBOARD: return {Section.CLIPBOARD};
                default: return {};
            }
        }

        public static Mode from_name (string name) {
            switch (name) {
                case "apps": return APPS;
                case "files": return FILES;
                case "actions": return ACTIONS;
                case "clipboard": return CLIPBOARD;
                default: return ALL;
            }
        }
    }

    public enum Section {
        ANSWER, APPS, WINDOWS, SETTINGS, ACTIONS, FILES, CLIPBOARD, MORE;

        public string label () {
            switch (this) {
                case ANSWER: return "Answer";
                case APPS: return "Apps";
                case WINDOWS: return "Open Windows";
                case SETTINGS: return "System Settings";
                case ACTIONS: return "Actions";
                case FILES: return "Files";
                case CLIPBOARD: return "Clipboard";
                default: return "More";
            }
        }

        /** How many to show among everything else. */
        public int limit () {
            switch (this) {
                case APPS: return 5;
                case FILES: return 5;
                default: return 3;
            }
        }
    }

    public class Item : Object {
        /** `alternate`: Ctrl or Shift was held. */
        public delegate void Run (bool alternate);

        /** The name its uses are counted under; "" for things that do not come back. */
        public string id = "";
        public string title = "";
        public string subtitle = "";
        public Icon? icon = null;
        public Section section;
        public double score = 0;
        /** What Enter does, and what it does with Ctrl held. */
        public string verb = "Open";
        public string alternate_verb = "";
        public Run run;
        /** Set for an app, a history entry, an answer: they have more to offer. */
        public DesktopAppInfo? app = null;
        public ClipEntry? clip = null;
        public string? copy_text = null;

        public Item (Section section, string title, string subtitle, Icon? icon, double score, owned Run run) {
            this.section = section;
            this.title = title;
            this.subtitle = subtitle;
            this.icon = icon;
            this.score = score;
            this.run = (owned) run;
        }
    }

    /** How often things are used, in ~/.local/state. */
    public class Usage : Object {
        private KeyFile file = new KeyFile ();
        private string path = Path.build_filename (Environment.get_user_state_dir (), "pantheon-search", "usage");

        construct {
            try {
                file.load_from_file (path, KeyFileFlags.NONE);
            } catch (Error e) {
                debug ("No usage yet: %s", e.message);
            }
        }

        public double points (string id) {
            try {
                return decayed (file.get_double (id, "points"), file.get_int64 (id, "last"), get_real_time () / 1000000);
            } catch (KeyFileError e) {
                return 0;
            }
        }

        public void count (string id) {
            if (id == "" || id.contains ("[") || id.contains ("]")) {
                return;
            }
            file.set_double (id, "points", points (id) + 1);
            file.set_int64 (id, "last", get_real_time () / 1000000);
            DirUtils.create_with_parents (Path.get_dirname (path), 0700);
            try {
                file.save_to_file (path);
            } catch (FileError e) {
                warning ("Usage not saved: %s", e.message);
            }
        }
    }
}
