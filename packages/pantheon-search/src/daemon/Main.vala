/*
 * The service behind the launcher. It stays running, so the window opens at
 * once and the clipboard is watched. `pantheon-search` and the indicator tell
 * it what to do through its application actions.
 */
public class PantheonSearch.Service : Gtk.Application {
    private Settings settings;
    private Window? window = null;
    private Watcher? watcher = null;
    private Shortcut? shortcut = null;

    public Service () {
        Object (application_id: "io.github.arsfeld.search", flags: ApplicationFlags.IS_SERVICE);
    }

    public override void startup () {
        base.startup ();
        // No windows most of the time, and none is needed to go on.
        hold ();
        Granite.init ();

        var granite = Granite.Settings.get_default ();
        var gtk = Gtk.Settings.get_default ();
        gtk.gtk_icon_theme_name = "elementary";
        gtk.gtk_application_prefer_dark_theme = granite.prefers_color_scheme == Granite.Settings.ColorScheme.DARK;
        granite.notify["prefers-color-scheme"].connect (() => {
            gtk.gtk_application_prefer_dark_theme = granite.prefers_color_scheme == Granite.Settings.ColorScheme.DARK;
        });
        var css = new Gtk.CssProvider ();
        css.load_from_resource ("/io/github/arsfeld/search/style.css");
        Gtk.StyleContext.add_provider_for_display (
            Gdk.Display.get_default (), css, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        settings = new Settings ("io.github.arsfeld.search");
        Launcher.init ();
        var usage = new Usage ();
        var history = new History (Path.build_filename (Environment.get_user_runtime_dir (), "pantheon-search", "clipboard"));
        window = new Window (this, settings, usage, new Apps (usage), history);
        watcher = new Watcher (history, settings);
        shortcut = new Shortcut (settings);
        shortcut.pressed.connect (() => window.toggle (CLIPBOARD));

        add_mode_action ("toggle", (mode) => window.toggle (mode));
        add_mode_action ("show", (mode) => window.show_launcher (mode));
        var hide = new SimpleAction ("hide", null);
        hide.activate.connect (() => window.hide_launcher ());
        add_action (hide);
        message ("Ready");
        // At login everything else is starting too, so this waits for a quiet moment.
        Idle.add (() => {
            window.warm_up ();
            return Source.REMOVE;
        }, Priority.LOW);
    }

    public override void activate () {
        window.show_launcher (ALL);
    }

    private delegate void ModeAction (Mode mode);

    private void add_mode_action (string name, owned ModeAction run) {
        var action = new SimpleAction (name, VariantType.STRING);
        action.activate.connect ((parameter) => run (Mode.from_name (parameter.get_string ())));
        add_action (action);
    }

    public static int main (string[] args) {
        // Popovers and the clipboard connection work on either; Wayland where there is one.
        return new Service ().run (args);
    }
}
