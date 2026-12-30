/* Installed apps, by name, what they are for, and their own shortcuts ("New Private Window"). */
public class PantheonSearch.Apps : Object {
    public class App : Object {
        public DesktopAppInfo info;
        public string id;
        public string name;
        public string folded;
        /* Keywords, the generic name and the command: finds "browser", at less than the name's worth. */
        public string[] also = {};
    }

    public signal void changed ();

    public Usage usage { get; construct; }
    /** Every app a person would start, by name. */
    public GenericArray<App> all = new GenericArray<App> ();

    private AppInfoMonitor monitor;
    private uint reload_id = 0;

    public Apps (Usage usage) {
        Object (usage: usage);
    }

    construct {
        load ();
        monitor = AppInfoMonitor.@get ();
        monitor.changed.connect (() => {
            // A package manager changes many files in a row.
            if (reload_id != 0) {
                Source.remove (reload_id);
            }
            reload_id = Timeout.add_seconds (1, () => {
                reload_id = 0;
                load ();
                changed ();
                return Source.REMOVE;
            });
        });
    }

    private void load () {
        var apps = new GenericArray<App> ();
        foreach (var info in AppInfo.get_all ()) {
            unowned var desktop = info as DesktopAppInfo;
            if (desktop == null || !desktop.should_show () || desktop.get_id () == null) {
                continue;
            }
            var app = new App () {
                info = desktop,
                id = desktop.get_id (),
                name = desktop.get_display_name (),
                folded = fold (desktop.get_display_name ())
            };
            string[] also = {};
            if (desktop.get_generic_name () != null) {
                also += fold (desktop.get_generic_name ());
            }
            foreach (unowned var keyword in desktop.get_keywords ()) {
                also += fold (keyword);
            }
            if (desktop.get_executable () != null) {
                also += fold (Path.get_basename (desktop.get_executable ()));
            }
            app.also = also;
            apps.add (app);
        }
        apps.sort_with_data ((a, b) => a.folded.collate (b.folded));
        all = apps;
    }

    /** The most used, for the first row. */
    public GenericArray<App> suggested (int count) {
        var used = new GenericArray<App> ();
        var points = new HashTable<string, double?> (str_hash, str_equal);
        foreach (unowned var app in all) {
            double worth = usage.points (app.id);
            if (worth > 0.1) {
                points[app.id] = worth;
                used.add (app);
            }
        }
        used.sort_with_data ((a, b) => points[a.id] < points[b.id] ? 1 : (points[a.id] > points[b.id] ? -1 : 0));
        if (used.length > count) {
            used.remove_range (count, used.length - count);
        }
        return used;
    }

    public Item item (App app, double score = 0) {
        var info = app.info;
        return new Item (APPS, app.name, info.get_description () ?? "", info.get_icon (), score, (alternate) => {
            Launcher.open_app.begin (info, alternate);
        }) { id = app.id, app = info, alternate_verb = "Open New" };
    }

    public void search (string query, GenericArray<Item> into) {
        foreach (unowned var app in all) {
            double score = match_score (query, app.folded);
            foreach (unowned var word in app.also) {
                score = double.max (score, match_score (query, word) * 0.65);
            }
            if (score >= 25) {
                into.add (item (app, score + 5 + usage_boost (usage.points (app.id))));
            }
            if (query.length < 3) {
                continue;
            }
            foreach (unowned var action in app.info.list_actions ()) {
                var title = app.info.get_action_name (action);
                double worth = match_score (query, fold (title + " " + app.name));
                // Not when only the app's name matched: that lists every shortcut of every match.
                if (title == null || worth < 40 || match_score (query, app.folded) > 0) {
                    continue;
                }
                var info = app.info;
                var name = action;
                into.add (new Item (ACTIONS, title, app.name, info.get_icon (), worth * 0.75, () => {
                    Launcher.action (info, name);
                }) { id = "%s %s".printf (app.id, action), verb = "Run" });
            }
        }
    }
}
