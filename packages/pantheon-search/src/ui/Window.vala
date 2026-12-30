/*
 * The launcher: a card with the search field, and under it the apps, the
 * results, or the clipboard history. The field keeps the keyboard focus the
 * whole time; the arrows move the selection below it.
 */
public class PantheonSearch.Window : Gtk.ApplicationWindow {
    private const int CARD_WIDTH = 720;
    private const int CONTENT_HEIGHT = 440;
    /* Room around the card for its shadow. */
    private const int MARGIN = 40;
    private const int WINDOW_HEIGHT = CONTENT_HEIGHT + 60 + 2 * MARGIN + 40;
    /* As in style.css. */
    private const int RADIUS = 16;
    /* How long the first drawing of new results waits for the slower sources, in ms. */
    private const uint PATIENCE = 70;

    public Settings settings { get; construct; }
    public Usage usage { get; construct; }
    public Apps apps { get; construct; }
    public History history { get; construct; }

    private Files files = new Files ();
    private SystemItems system;

    private Mode mode = Mode.ALL;
    private ShellSurface? shell = null;
    private Gdk.Rectangle card_shown = {};
    private int64 closed_at = 0;
    private bool had_focus = false;
    private int64 opened_at = 0;
    /* Parts of the current search still running. */
    private int waiting = 0;

    private Gtk.Box card;
    private Gtk.Text entry;
    private Gtk.ToggleButton[] mode_buttons = {};
    private Gtk.Stack stack;
    private Gtk.ScrolledWindow grid_scrolled;
    private Grid grid;
    private Gtk.ScrolledWindow list_scrolled;
    private Gtk.ListBox list;
    private ClipPreview preview;
    private Gtk.Box footer;
    private Gtk.Label footer_label;

    private Cancellable? search = null;
    private GenericArray<Item> found = new GenericArray<Item> ();
    private uint draw_id = 0;
    private bool drawn = true;
    private bool selection_moved = false;

    public Window (Gtk.Application application, Settings settings, Usage usage, Apps apps, History history) {
        Object (application: application, settings: settings, usage: usage, apps: apps, history: history);
    }

    construct {
        system = new SystemItems (usage);
        title = "Search";
        decorated = false;
        resizable = false;
        add_css_class ("search-window");
        remove_css_class ("background");

        entry = new Gtk.Text () { hexpand = true, valign = Gtk.Align.CENTER };
        entry.changed.connect (query_changed);

        var bar = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12) { css_classes = {"search-bar"} };
        bar.append (new Gtk.Image.from_icon_name ("system-search-symbolic") { pixel_size = 20 });
        bar.append (entry);
        add_mode_button (bar, APPS, "view-grid-symbolic", "Apps");
        add_mode_button (bar, FILES, "folder-symbolic", "Files");
        add_mode_button (bar, ACTIONS, "system-run-symbolic", "Actions and Settings");
        add_mode_button (bar, CLIPBOARD, "edit-paste-symbolic", "Clipboard History");

        grid = new Grid (apps);
        grid.chosen.connect (choose);
        grid.menu_requested.connect (show_menu);
        grid_scrolled = new Gtk.ScrolledWindow () {
            child = grid, hscrollbar_policy = Gtk.PolicyType.NEVER, height_request = CONTENT_HEIGHT
        };

        list = new Gtk.ListBox () {
            selection_mode = Gtk.SelectionMode.SINGLE, activate_on_single_click = true, focusable = false,
            css_classes = {"results"}
        };
        list.set_header_func (header);
        list.row_activated.connect ((row) => {
            var state = Gdk.Display.get_default ().get_default_seat ().get_keyboard ().modifier_state;
            choose (((Row) row).item, (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.SHIFT_MASK)) != 0);
        });
        list.row_selected.connect ((row) => {
            if (mode == CLIPBOARD) {
                preview.show_entry (row == null ? null : ((Row) row).item.clip);
            }
        });
        var secondary = new Gtk.GestureClick () { button = Gdk.BUTTON_SECONDARY };
        secondary.pressed.connect ((presses, x, y) => {
            var row = list.get_row_at_y ((int) y) as Row;
            if (row != null) {
                list.select_row (row);
                show_menu (row.item, list, x, y);
            }
        });
        list.add_controller (secondary);
        list_scrolled = new Gtk.ScrolledWindow () {
            child = list, hscrollbar_policy = Gtk.PolicyType.NEVER, hexpand = true,
            propagate_natural_height = true, max_content_height = CONTENT_HEIGHT
        };
        preview = new ClipPreview () { visible = false, width_request = 360, hexpand = false };
        var results = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
        results.append (list_scrolled);
        results.append (preview);

        stack = new Gtk.Stack () { vhomogeneous = false, css_classes = {"content"} };
        stack.add_named (grid_scrolled, "grid");
        stack.add_named (results, "results");
        stack.add_named (new Gtk.Label ("") { css_classes = {"empty"}, wrap = true, justify = Gtk.Justification.CENTER }, "empty");

        footer_label = new Gtk.Label ("") { xalign = 0, hexpand = true, css_classes = {"dim-label"} };
        footer = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6) { css_classes = {"footer"}, visible = false };
        footer.append (footer_label);
        footer.append (new Gtk.MenuButton () {
            icon_name = "view-more-symbolic", menu_model = clipboard_menu (), has_frame = false, focusable = false,
            tooltip_text = "Clipboard history options"
        });

        card = new Gtk.Box (Gtk.Orientation.VERTICAL, 0) {
            valign = Gtk.Align.START, halign = Gtk.Align.CENTER, width_request = CARD_WIDTH,
            margin_top = MARGIN, margin_bottom = MARGIN, margin_start = MARGIN, margin_end = MARGIN,
            overflow = Gtk.Overflow.HIDDEN,
            css_classes = {"card-surface"}
        };
        card.append (bar);
        card.append (stack);
        card.append (footer);
        child = card;
        set_size_request (CARD_WIDTH + 2 * MARGIN, WINDOW_HEIGHT);

        var keys = new Gtk.EventControllerKey () { propagation_phase = Gtk.PropagationPhase.CAPTURE };
        keys.key_pressed.connect (key_pressed);
        ((Gtk.Widget) this).add_controller (keys);

        notify["is-active"].connect (() => {
            if (is_active) {
                had_focus = true;
                debug ("Focused after %lld ms", (get_monotonic_time () - opened_at) / 1000);
            } else {
                left ();
            }
        });
        // An open menu has the keyboard, so the window counts as inactive. When the menu goes, look again, once
        // the window has had time to get the keyboard back.
        notify["focus-widget"].connect (() => {
            if (!is_active && visible) {
                Timeout.add (150, () => {
                    left ();
                    return Source.REMOVE;
                });
            }
        });

        history.changed.connect (() => {
            if (visible && mode == CLIPBOARD) {
                start_search ();
            }
        });
        files.indexed.connect (() => {
            if (visible && mode != CLIPBOARD && entry.text != "" && !selection_moved) {
                start_search ();
            }
        });
        add_actions ();
        follow_transparency ();
    }

    // ---- showing and hiding ----

    /** `mode` again closes the window; another mode switches to it. */
    public void toggle (Mode wanted) {
        if (visible) {
            if (wanted == mode || wanted == ALL) {
                hide_launcher ();
            } else {
                set_mode (wanted);
            }
            return;
        }
        // The click on the panel that asks for this has already closed the window by taking its focus.
        if (get_monotonic_time () - closed_at < 250000) {
            return;
        }
        show_launcher (wanted);
    }

    /**
     * Do the slow parts of the first opening ahead of it: starting the renderer, the styles and the icons.
     * It took half a second, in which what was typed went to the window behind.
     */
    public void warm_up () {
        int natural;
        measure (Gtk.Orientation.HORIZONTAL, -1, null, out natural, null, null);
        measure (Gtk.Orientation.VERTICAL, natural, null, null, null, null);
        // GTK shares what a renderer has compiled and uploaded with the others on the display.
        var surface = new Gdk.Surface.toplevel (get_display ());
        var renderer = Gsk.Renderer.for_surface (surface);
        if (renderer != null) {
            grid.draw_icons (renderer);
            renderer.unrealize ();
        }
        surface.destroy ();
        debug ("Warm");
    }

    public void show_launcher (Mode wanted) {
        if (visible) {
            set_mode (wanted);
            return;
        }
        files.refresh.begin ();
        grid.fill ();
        had_focus = false;
        opened_at = get_monotonic_time ();
        entry.text = "";
        set_mode (wanted);
        present ();
        entry.grab_focus ();

        card_shown = {};
        if (shell == null) {
            shell = new ShellSurface (get_surface ());
        }
        shell.attach ();
        // Gala gives a centred window the keyboard only when asked, and only once it is on screen.
        int frames = 0;
        add_tick_callback (() => {
            place_card ();
            if (!visible || (is_active && card_shown.width > 0) || frames++ > 60) {
                debug ("Ready to type after %d ms", (int) ((get_monotonic_time () - opened_at) / 1000));
                return Source.REMOVE;
            }
            shell.focus ();
            return Source.CONTINUE;
        });
        message ("Opened: %s", wanted.to_string ());
    }

    /** Another window has the keyboard: close, unless it is one of our own menus. */
    private void left () {
        if (is_active || !had_focus || !visible || (focus_widget != null && focus_widget.get_ancestor (typeof (Gtk.Popover)) != null)) {
            return;
        }
        closed_at = get_monotonic_time ();
        hide_launcher ();
    }

    public void hide_launcher () {
        if (!visible) {
            return;
        }
        if (search != null) {
            search.cancel ();
        }
        shell.detach ();
        visible = false;
        message ("Closed");
    }

    // The window keeps its size while the card in it grows and shrinks with the results.
    public override void size_allocate (int width, int height, int baseline) {
        base.size_allocate (width, height, baseline);
        place_card ();
    }

    private void place_card () {
        var bounds = Graphene.Rect ();
        // Just after it is shown the window has no size, while the card still has its last one.
        if (shell == null || get_width () == 0 || !card.compute_bounds (this, out bounds) || bounds.size.height < 1) {
            return;
        }
        Gdk.Rectangle now = {
            (int) bounds.origin.x, (int) bounds.origin.y, (int) bounds.size.width, (int) bounds.size.height
        };
        if (now.equal (card_shown)) {
            return;
        }
        card_shown = now;
        shell.set_card (now, get_width (), get_height (), RADIUS);
    }

    private void follow_transparency () {
        var schema = SettingsSchemaSource.get_default ().lookup ("io.elementary.desktop.wingpanel", true);
        if (schema == null || !schema.has_key ("use-transparency")) {
            return;
        }
        var panel = new Settings ("io.elementary.desktop.wingpanel");
        panel.changed["use-transparency"].connect (() => update_transparency (panel));
        update_transparency (panel);
        set_data ("panel-settings", panel);
    }

    private void update_transparency (Settings panel) {
        if (panel.get_boolean ("use-transparency")) {
            remove_css_class ("reduce-transparency");
        } else {
            add_css_class ("reduce-transparency");
        }
    }

    // ---- modes ----

    private void add_mode_button (Gtk.Box bar, Mode wanted, string icon, string name) {
        var button = new Gtk.ToggleButton () {
            icon_name = icon,
            valign = Gtk.Align.CENTER,
            focusable = false,
            tooltip_markup = Granite.markup_accel_tooltip ({"<Control>%d".printf ((int) wanted)}, name),
            css_classes = {"mode-button", "flat"}
        };
        button.clicked.connect (() => set_mode (button.active ? wanted : Mode.ALL));
        mode_buttons += button;
        bar.append (button);
    }

    private void set_mode (Mode wanted) {
        if (visible && mode != wanted) {
            message ("Tab: %s", wanted.to_string ());
        }
        mode = wanted;
        for (int i = 0; i < mode_buttons.length; i++) {
            mode_buttons[i].active = (int) mode == i + 1;
        }
        entry.placeholder_text = mode.placeholder ();
        footer.visible = mode == CLIPBOARD;
        preview.visible = false;
        list_scrolled.height_request = mode == CLIPBOARD ? CONTENT_HEIGHT : -1;
        query_changed ();
    }

    // ---- searching ----

    private void query_changed () {
        selection_moved = false;
        start_search ();
    }

    private void start_search () {
        if (search != null) {
            search.cancel ();
        }
        if (draw_id != 0) {
            Source.remove (draw_id);
            draw_id = 0;
        }
        var query = fold (entry.text.strip ());
        if (query == "" && (mode == ALL || mode == APPS)) {
            drawn = true;
            found = new GenericArray<Item> ();
            stack.visible_child_name = "grid";
            grid.select_first ();
            return;
        }
        var cancellable = new Cancellable ();
        search = cancellable;
        var items = new GenericArray<Item> ();
        found = items;
        drawn = false;

        // A tab says what comes first, not what can be found. Only the clipboard history is a list of its own.
        bool everything = query != "" && mode != CLIPBOARD;
        if (everything) {
            apps.search (query, items);
        }
        if (everything || mode == ACTIONS) {
            system.search (query, items);
        }
        if (mode == CLIPBOARD || (everything && query.length > 2)) {
            add_clips (query, items);
        }
        if (mode == FILES && query == "") {
            files.recent (30, items);
        }
        if (everything) {
            TextItems.address (entry.text, items);
            TextItems.look_up (entry.text, settings, items);
        }
        if (!everything) {
            draw ();
            return;
        }

        draw_id = Timeout.add (PATIENCE, () => {
            draw_id = 0;
            draw ();
            return Source.REMOVE;
        });
        // A lambda at each call: a delegate in a variable would not keep what it captures alive until the answer.
        waiting = 3;
        TextItems.calculate.begin (entry.text, items, cancellable, () => part_done (cancellable));
        add_windows.begin (query, items, cancellable, () => part_done (cancellable));
        files.search.begin (query, mode == FILES ? 50 : 8, items, cancellable, () => part_done (cancellable));
    }

    private void part_done (Cancellable cancellable) {
        if (!cancellable.is_cancelled () && --waiting == 0) {
            draw ();
        }
    }

    private async void add_windows (string query, GenericArray<Item> into, Cancellable cancellable) {
        foreach (var window in yield Desktop.windows ()) {
            double score = match_score (query, fold (window.title));
            var app = window.app == "" ? null : new DesktopAppInfo (window.app);
            if (score < 25 || cancellable.is_cancelled ()) {
                continue;
            }
            var id = window.id;
            into.add (new Item (
                WINDOWS, window.title, app == null ? "" : app.get_display_name (), app == null ? null : app.get_icon (),
                score * 0.85, () => Desktop.focus (id)) { verb = "Switch To" });
        }
    }

    private void add_clips (string query, GenericArray<Item> into) {
        var matches = history.search (query);
        int now = (int) matches.length;
        for (int i = 0; i < matches.length; i++) {
            var clip = matches[i];
            var app = clip.app == "" ? null : new DesktopAppInfo (clip.app);
            var about = relative_time (clip.time, get_real_time () / 1000000);
            if (app != null) {
                about = "%s  ·  %s".printf (app.get_display_name (), about);
            }
            // Newest first in the history; among other results, below what is named like the query.
            double score = mode == CLIPBOARD ? now - i : 40 - i * 0.01;
            into.add (new Item (CLIPBOARD, clip.title, about, null, score, (alternate) => paste (clip, alternate)) {
                clip = clip, verb = settings.get_boolean ("paste-on-select") ? "Paste" : "Copy",
                alternate_verb = "As Plain Text"
            });
        }
    }

    private void paste (ClipEntry clip, bool plain) {
        Paster.copy (clip, plain);
        if (settings.get_boolean ("paste-on-select")) {
            Paster.paste.begin ();
        }
    }

    /** Show what has been found so far. */
    private void draw () {
        if (draw_id != 0) {
            Source.remove (draw_id);
            draw_id = 0;
        }
        drawn = true;
        var kept = list.get_selected_row () as Row;
        var kept_item = selection_moved && kept != null ? kept.item : null;

        var ordered = new GenericArray<Item> ();
        foreach (unowned var item in found) {
            ordered.add (item);
        }
        ordered.sort_with_data ((a, b) => a.score == b.score ? strcmp (a.title, b.title) : (a.score < b.score ? 1 : -1));

        // The best result on its own, then every kind of result by its best, the open tab's own kind before the others.
        Section[] sections = mode.own ();
        var shown = new HashTable<int, int> (direct_hash, direct_equal);
        Item? best = ordered.length > 0 && mode != CLIPBOARD ? ordered[0] : null;
        // Above 100: an address or a command, typed as such.
        Item? top = best != null && (((mode == ALL || mode == APPS) && best.section != MORE) || (best.section == MORE && best.score > 100))
            ? best : null;
        foreach (unowned var item in ordered) {
            if (item != top && !(item.section in sections) && item.section != MORE) {
                sections += item.section;
            }
        }
        sections += Section.MORE;

        list.remove_all ();
        if (top != null) {
            list.append (new Row (top) { heading = top.section == ANSWER ? "Answer" : "Top Hit" });
        }
        foreach (var section in sections) {
            foreach (unowned var item in ordered) {
                if (item == top || item.section != section || (!(section in mode.own ()) && shown[section] >= section.limit ())) {
                    continue;
                }
                shown[section] = shown[section] + 1;
                list.append (new Row (item) { heading = mode == CLIPBOARD ? "" : section.label () });
            }
        }
        list.invalidate_headers ();

        if (list.get_row_at_index (0) == null) {
            ((Gtk.Label) stack.get_child_by_name ("empty")).label = nothing ();
            stack.visible_child_name = "empty";
            preview.show_entry (null);
        } else {
            stack.visible_child_name = "results";
            Gtk.ListBoxRow selected = list.get_row_at_index (0);
            for (int i = 0; kept_item != null && list.get_row_at_index (i) != null; i++) {
                var row = (Row) list.get_row_at_index (i);
                if (row.item == kept_item || (row.item.clip != null && row.item.clip == kept_item.clip)) {
                    selected = row;
                }
            }
            list.select_row (selected);
            if (kept_item == null) {
                list_scrolled.vadjustment.value = 0;
            }
        }
        if (mode == CLIPBOARD) {
            int count = history.entries.length;
            footer_label.label = count == 1 ? "1 item" : "%d items".printf (count);
        }
    }

    private string nothing () {
        if (mode != CLIPBOARD) {
            return entry.text.strip () == "" ? "No recent files" : "Nothing found";
        }
        if (!settings.get_boolean ("clipboard-history")) {
            return "Clipboard history is off.\nTurn it on in the menu below.";
        }
        return entry.text.strip () == "" ? "What you copy shows up here.\nPasswords from password managers are left out." : "Nothing found";
    }

    private void header (Gtk.ListBoxRow row, Gtk.ListBoxRow? before) {
        var heading = ((Row) row).heading;
        if (heading == "" || (before != null && ((Row) before).heading == heading)) {
            row.set_header (null);
        } else {
            row.set_header (new Gtk.Label (heading) { xalign = 0, css_classes = {"heading"} });
        }
    }

    // ---- acting on the selection ----

    private Item? selected_item () {
        if (stack.visible_child_name == "grid") {
            return grid.selected;
        }
        var row = list.get_selected_row () as Row;
        return stack.visible_child_name == "results" && row != null ? row.item : null;
    }

    private void choose (Item item, bool alternate) {
        usage.count (item.id);
        message ("Chosen: %s", item.section.to_string ());
        // Run first: launching and copying need the window's focus as their permission.
        item.run (alternate);
        hide_launcher ();
    }

    private bool key_pressed (uint key, uint code, Gdk.ModifierType state) {
        bool control = (state & Gdk.ModifierType.CONTROL_MASK) != 0;
        bool shift = (state & Gdk.ModifierType.SHIFT_MASK) != 0;
        bool in_grid = stack.visible_child_name == "grid";
        switch (key) {
            case Gdk.Key.Escape:
                if (entry.text == "") {
                    hide_launcher ();
                } else {
                    entry.text = "";
                }
                return true;
            case Gdk.Key.Return:
            case Gdk.Key.KP_Enter:
                if (!drawn) {
                    draw ();
                }
                var item = selected_item ();
                if (item != null) {
                    choose (item, control || shift);
                }
                return true;
            case Gdk.Key.Down:
            case Gdk.Key.Up:
                move (0, key == Gdk.Key.Down ? 1 : -1);
                return true;
            case Gdk.Key.Page_Down:
            case Gdk.Key.Page_Up:
                move (0, key == Gdk.Key.Page_Down ? 5 : -5);
                return true;
            case Gdk.Key.Left:
            case Gdk.Key.Right:
                if (!in_grid) {
                    return false;
                }
                move (key == Gdk.Key.Right ? 1 : -1, 0);
                return true;
            case Gdk.Key.Tab:
                set_mode ((Mode) (((int) mode + 1) % 5));
                return true;
            case Gdk.Key.ISO_Left_Tab:
                set_mode ((Mode) (((int) mode + 4) % 5));
                return true;
            case Gdk.Key.BackSpace:
                if (entry.text == "" && mode != ALL) {
                    set_mode (ALL);
                    return true;
                }
                return false;
            case Gdk.Key.Delete:
                var clip = in_grid || selected_item () == null ? null : selected_item ().clip;
                if (mode == CLIPBOARD && clip != null && entry.cursor_position == entry.text.char_count ()) {
                    forget (clip);
                    return true;
                }
                return false;
            case Gdk.Key.c:
                // With text selected in the field, Ctrl+C is the field's.
                if (!control || entry.get_selection_bounds (null, null)) {
                    return false;
                }
                return copy_selected ();
            case Gdk.Key.@1:
            case Gdk.Key.@2:
            case Gdk.Key.@3:
            case Gdk.Key.@4:
                if (!control) {
                    return false;
                }
                var wanted = (Mode) (key - Gdk.Key.@0);
                set_mode (mode == wanted ? Mode.ALL : wanted);
                return true;
            default:
                return false;
        }
    }

    private void move (int across, int down) {
        if (stack.visible_child_name == "grid") {
            grid.move (across, down);
            return;
        }
        var current = list.get_selected_row ();
        if (current == null) {
            return;
        }
        selection_moved = true;
        int index = int.max (current.get_index () + down, 0);
        Gtk.ListBoxRow? next = null;
        while (next == null && index >= 0) {
            next = list.get_row_at_index (index--);
        }
        list.select_row (next);
        var bounds = Graphene.Rect ();
        if (next.compute_bounds (list, out bounds)) {
            double top = next.get_index () == 0 ? 0 : bounds.origin.y - 30;
            list_scrolled.vadjustment.clamp_page (top, bounds.origin.y + bounds.size.height + 8);
        }
    }

    private bool copy_selected () {
        var item = selected_item ();
        if (item == null) {
            return false;
        }
        if (item.clip != null) {
            Paster.copy (item.clip);
        } else if (item.copy_text != null) {
            Paster.copy_text (item.copy_text);
        } else {
            return false;
        }
        hide_launcher ();
        return true;
    }

    /** Remove an entry, leaving the selection where it was. */
    private void forget (ClipEntry clip) {
        int index = list.get_selected_row ().get_index ();
        history.remove (clip);
        var next = list.get_row_at_index (index) ?? list.get_row_at_index (index - 1);
        if (next != null) {
            list.select_row (next);
        }
    }

    // ---- menus ----

    private void show_menu (Item item, Gtk.Widget widget, double x, double y) {
        var menu = new Menu ();
        var actions = new SimpleActionGroup ();
        if (item.app != null) {
            var app = item.app;
            var own = new Menu ();
            foreach (unowned var name in app.list_actions ()) {
                var action_name = name;
                add_menu_action (own, actions, app.get_action_name (name), () => Launcher.action (app, action_name));
            }
            menu.append_section (null, own);
            var more = new Menu ();
            if (Launcher.dual_gpu) {
                bool discrete = app.get_boolean ("PrefersNonDefaultGPU");
                add_menu_action (more, actions, discrete ? "Open with Integrated Graphics" : "Open with Dedicated Graphics",
                    () => Launcher.start (app, !discrete));
            }
            add_menu_action (more, actions, "Keep in Dock", () => {
                Desktop.call.begin (
                    BusType.SESSION, "io.elementary.dock", "/io/elementary/dock", "io.elementary.dock.items",
                    "AddLauncher", new Variant ("(s)", app.get_id ()));
            });
            menu.append_section (null, more);
        } else if (item.clip != null) {
            var clip = item.clip;
            add_menu_action (menu, actions, "Copy", () => Paster.copy (clip));
            if (clip.kind != IMAGE && clip.kind != FILES) {
                add_menu_action (menu, actions, "Paste as Plain Text", () => paste (clip, true));
            }
            if (clip.kind == LINK) {
                add_menu_action (menu, actions, "Open Link", () => Launcher.open_uri (clip.text.strip ()));
            }
            add_menu_action (menu, actions, "Delete", () => history.remove (clip), false);
        } else if (item.alternate_verb != "") {
            add_menu_action (menu, actions, item.verb, () => item.run (false));
            add_menu_action (menu, actions, item.alternate_verb, () => item.run (true));
        } else {
            return;
        }
        widget.insert_action_group ("item", actions);
        var popover = new Gtk.PopoverMenu.from_model (menu) {
            has_arrow = false, halign = Gtk.Align.START, pointing_to = {(int) x, (int) y, 1, 1}
        };
        popover.set_parent (widget);
        popover.closed.connect (() => Idle.add_once (() => popover.unparent ()));
        popover.popup ();
    }

    private delegate void MenuAction ();

    private void add_menu_action (Menu menu, SimpleActionGroup actions, string label, owned MenuAction run, bool closes = true) {
        var name = "run-%d".printf (actions.list_actions ().length);
        var action = new SimpleAction (name, null);
        action.activate.connect (() => {
            run ();
            if (closes) {
                hide_launcher ();
            }
        });
        actions.add_action (action);
        menu.append (label, "item." + name);
    }

    private Menu clipboard_menu () {
        var menu = new Menu ();
        var keep = new Menu ();
        keep.append ("For 30 Minutes", "win.clipboard-retention(1800)");
        keep.append ("For 8 Hours", "win.clipboard-retention(28800)");
        keep.append ("For 7 Days", "win.clipboard-retention(604800)");
        menu.append_section ("Keep Until Log Out, at Most", keep);
        var switches = new Menu ();
        switches.append ("Remember What I Copy", "win.clipboard-history");
        switches.append ("Paste When Chosen", "win.paste-on-select");
        menu.append_section (null, switches);
        var clear = new Menu ();
        clear.append ("Clear History", "win.clear-history");
        menu.append_section (null, clear);
        return menu;
    }

    private void add_actions () {
        add_action (settings.create_action ("clipboard-retention"));
        add_action (settings.create_action ("clipboard-history"));
        add_action (settings.create_action ("paste-on-select"));
        var clear = new SimpleAction ("clear-history", null);
        clear.activate.connect (() => history.clear ());
        add_action (clear);
        settings.changed["clipboard-history"].connect (() => {
            if (visible && mode == CLIPBOARD) {
                start_search ();
            }
        });
    }
}
