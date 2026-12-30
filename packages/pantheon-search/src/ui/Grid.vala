/* All apps, with the most used in a first row: what the launcher shows before anything is typed. */
public class PantheonSearch.Grid : Gtk.Box {
    private const int COLUMNS = 7;

    public signal void chosen (Item item, bool alternate);
    public signal void menu_requested (Item item, Gtk.Widget widget, double x, double y);

    public Apps apps { get; construct; }
    public Item? selected {
        get { return row < rows.length ? tiles_at (row)[column].item : null; }
    }

    private class Tile : Gtk.Box {
        public Item item;

        public Tile (Item item) {
            this.item = item;
            orientation = Gtk.Orientation.VERTICAL;
            spacing = 4;
            add_css_class ("tile");
            tooltip_text = item.subtitle == "" ? null : item.subtitle;
            append (new Gtk.Image.from_gicon (item.icon ?? new ThemedIcon ("application-default-icon")) { pixel_size = 48 });
            append (new Gtk.Label (item.title) {
                ellipsize = Pango.EllipsizeMode.END,
                max_width_chars = 1,
                hexpand = true,
                css_classes = {"tile-label"}
            });
        }
    }

    private class Line : Gtk.Box {
        public GenericArray<Tile> tiles = new GenericArray<Tile> ();

        construct {
            orientation = Gtk.Orientation.HORIZONTAL;
            homogeneous = true;
        }
    }

    private GenericArray<Line> rows = new GenericArray<Line> ();
    private int row = 0;
    private int column = 0;

    public Grid (Apps apps) {
        Object (apps: apps, orientation: Gtk.Orientation.VERTICAL, spacing: 0);
    }

    construct {
        add_css_class ("grid");
        apps.changed.connect (fill);
        fill ();
    }

    /** Lay the tiles out again, with today's favourites. */
    public void fill () {
        Gtk.Widget? old;
        while ((old = get_first_child ()) != null) {
            remove (old);
        }
        rows = new GenericArray<Line> ();
        var suggested = apps.suggested (COLUMNS);
        if (suggested.length > 0) {
            add_section ("Suggested", suggested);
        }
        add_section ("All Apps", apps.all);
        select (0, 0);
    }

    /** Draw every icon once, unseen, so that each is loaded before the grid is first shown. */
    public void draw_icons (Gsk.Renderer renderer) {
        var theme = Gtk.IconTheme.get_for_display (get_display ());
        var snapshot = new Gtk.Snapshot ();
        foreach (unowned var app in apps.all) {
            var icon = theme.lookup_by_gicon (
                apps.item (app).icon ?? new ThemedIcon ("application-default-icon"), 48, scale_factor,
                get_direction (), 0);
            icon.snapshot (snapshot, 48, 48);
        }
        var node = snapshot.to_node ();
        if (node != null) {
            renderer.render_texture (node, null);
        }
    }

    private void add_section (string heading, GenericArray<Apps.App> members) {
        append (new Gtk.Label (heading) { xalign = 0, css_classes = {"heading"} });
        Line? line = null;
        foreach (unowned var app in members) {
            if (line == null || line.tiles.length == COLUMNS) {
                line = new Line ();
                rows.add (line);
                append (line);
            }
            add_tile (line, new Tile (apps.item (app)));
        }
        // Homogeneous rows: empty places keep the last row's tiles as wide as the others.
        for (int i = line == null ? COLUMNS : line.tiles.length; i < COLUMNS; i++) {
            line.append (new Gtk.Box (Gtk.Orientation.VERTICAL, 0));
        }
    }

    private void add_tile (Line line, Tile tile) {
        int at_row = rows.length - 1;
        int at_column = line.tiles.length;
        var click = new Gtk.GestureClick () { button = 0 };
        click.released.connect ((presses, x, y) => {
            if (click.get_current_button () == Gdk.BUTTON_SECONDARY) {
                select (at_row, at_column);
                menu_requested (tile.item, tile, x, y);
            } else if (tile.contains (x, y)) {
                var state = click.get_current_event_state ();
                chosen (tile.item, click.get_current_button () == Gdk.BUTTON_MIDDLE
                    || (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.SHIFT_MASK)) != 0);
            }
        });
        tile.add_controller (click);
        line.tiles.add (tile);
        line.append (tile);
    }

    private unowned GenericArray<Tile> tiles_at (int index) {
        return rows[index].tiles;
    }

    private void select (int new_row, int new_column) {
        if (row < rows.length && column < tiles_at (row).length) {
            tiles_at (row)[column].remove_css_class ("selected");
        }
        if (rows.length == 0) {
            return;
        }
        row = new_row.clamp (0, rows.length - 1);
        column = new_column.clamp (0, tiles_at (row).length - 1);
        tiles_at (row)[column].add_css_class ("selected");
        ensure_visible (tiles_at (row)[column]);
    }

    public void move (int across, int down) {
        int next = column + across;
        if (next < 0 && row > 0) {
            select (row - 1, COLUMNS);
        } else if (row < rows.length && next >= tiles_at (row).length && across > 0 && row < rows.length - 1) {
            select (row + 1, 0);
        } else {
            select (row + down, next);
        }
    }

    public void select_first () {
        select (0, 0);
        var scrolled = get_ancestor (typeof (Gtk.ScrolledWindow)) as Gtk.ScrolledWindow;
        if (scrolled != null) {
            scrolled.vadjustment.value = 0;
        }
    }

    private void ensure_visible (Gtk.Widget tile) {
        var scrolled = get_ancestor (typeof (Gtk.ScrolledWindow)) as Gtk.ScrolledWindow;
        var bounds = Graphene.Rect ();
        if (scrolled != null && tile.compute_bounds (this, out bounds)) {
            // From the very top for the first row, so its heading shows.
            double top = row == 0 ? 0 : bounds.origin.y - 8;
            scrolled.vadjustment.clamp_page (top, bounds.origin.y + bounds.size.height + 8);
        }
    }
}
