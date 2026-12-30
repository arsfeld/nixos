/*
 * The key for the clipboard history. Gala has none in its own settings to
 * borrow, as it has for the launcher itself, so this asks for one the way
 * elementary's settings daemon does for custom shortcuts.
 */
public class PantheonSearch.Shortcut : Object {
    private const string NAME = "org.gnome.Shell";
    private const string PATH = "/org/gnome/Shell";

    public signal void pressed ();

    private Settings settings;
    private DBusConnection? bus = null;
    private uint[] grabbed = {};

    public Shortcut (Settings settings) {
        this.settings = settings;
        settings.changed["clipboard-shortcut"].connect (() => grab.begin ());
        Bus.watch_name (BusType.SESSION, NAME, BusNameWatcherFlags.NONE, (connection) => {
            if (bus == null) {
                bus = connection;
                bus.signal_subscribe (NAME, NAME, "AcceleratorActivated", PATH, null, DBusSignalFlags.NONE,
                    (connection, sender, path, iface, name, parameters) => {
                        if (parameters.get_child_value (0).get_uint32 () in grabbed) {
                            pressed ();
                        }
                    });
            }
            // A Gala that has just started knows nothing of the old one's keys.
            grabbed = {};
            grab.begin ();
        });
    }

    private async void grab () {
        if (bus == null) {
            return;
        }
        try {
            foreach (var action in grabbed) {
                yield bus.call (NAME, PATH, NAME, "UngrabAccelerator", new Variant ("(u)", action), null, DBusCallFlags.NONE, -1);
            }
            uint[] actions = {};
            foreach (unowned var key in settings.get_strv ("clipboard-shortcut")) {
                if (key == "") {
                    continue;
                }
                var reply = yield bus.call (
                    NAME, PATH, NAME, "GrabAccelerator", new Variant ("(suu)", key, 0, 0),
                    new VariantType ("(u)"), DBusCallFlags.NONE, -1);
                uint action = reply.get_child_value (0).get_uint32 ();
                if (action == 0) {
                    warning ("%s is taken: the clipboard history has no shortcut", key);
                } else {
                    actions += action;
                }
            }
            grabbed = actions;
        } catch (Error e) {
            warning ("Clipboard shortcut: %s", e.message);
        }
    }
}
