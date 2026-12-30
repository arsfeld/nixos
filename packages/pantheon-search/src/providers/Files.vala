/* Files and folders in the home folder, by name; the recent ones when nothing is typed. */
public class PantheonSearch.Files : Object {
    /* Old enough to walk the home folder again, in seconds. */
    private const int64 STALE = 120;

    private FileIndex? index = null;
    private int64 indexed_at = 0;
    private bool indexing = false;

    public signal void indexed ();

    /** Called when the launcher opens. */
    public async void refresh () {
        if (indexing || (index != null && get_monotonic_time () / 1000000 - indexed_at < STALE)) {
            return;
        }
        indexing = true;
        FileIndex? fresh = null;
        SourceFunc resume = refresh.callback;
        int64 started = get_monotonic_time ();
        new Thread<void> ("file-index", () => {
            fresh = FileIndex.build (Environment.get_home_dir ());
            Idle.add ((owned) resume);
        });
        yield;
        index = fresh;
        indexed_at = get_monotonic_time () / 1000000;
        indexing = false;
        debug ("%d files in %lld ms", index.size, (get_monotonic_time () - started) / 1000);
        indexed ();
    }

    public async void search (string query, int count, GenericArray<Item> into, Cancellable cancellable) {
        if (index == null || query.length < 2) {
            return;
        }
        var searched = index;
        FileIndex.Hit[] hits = {};
        SourceFunc resume = search.callback;
        new Thread<void> ("file-search", () => {
            hits = searched.search (query, count, cancellable);
            Idle.add ((owned) resume);
        });
        yield;
        if (cancellable.is_cancelled ()) {
            return;
        }
        foreach (var hit in hits) {
            into.add (item (File.new_for_path (hit.path), hit.folder, hit.score * 0.7));
        }
    }

    public static Item item (File file, bool folder, double score) {
        var type = folder ? "inode/directory" : ContentType.guess (file.get_basename (), null, null);
        var uri = file.get_uri ();
        var parent = file.get_parent ();
        var home = Environment.get_home_dir ();
        var place = parent == null ? "" : parent.get_path ();
        if (place == home || place.has_prefix (home + "/")) {
            place = "~" + place.substring (home.length);
        }
        return new Item (FILES, file.get_basename (), place, ContentType.get_icon (type), score, (alternate) => {
            if (alternate) {
                Launcher.show_in_files (uri);
            } else {
                Launcher.open_uri (uri);
            }
        }) { alternate_verb = "Show in Files" };
    }

    public void recent (int count, GenericArray<Item> into) {
        var items = Gtk.RecentManager.get_default ().get_items ();
        items.sort ((a, b) => b.get_modified ().compare (a.get_modified ()));
        int added = 0;
        foreach (unowned var info in items) {
            if (added == count || !info.is_local () || info.get_private_hint ()) {
                continue;
            }
            var file = File.new_for_uri (info.get_uri ());
            if (file.query_exists ()) {
                into.add (item (file, info.get_mime_type () == "inode/directory", count - added));
                added++;
            }
        }
    }
}
