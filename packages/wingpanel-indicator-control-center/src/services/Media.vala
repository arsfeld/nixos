/* One MPRIS player. */
public class ControlCenter.Player : Object {
    public string bus_name { get; construct; }
    public signal void changed ();

    private Remote player;
    private Remote app;

    public Player (string bus_name) {
        Object (bus_name: bus_name);
    }

    construct {
        player = new Remote (BusType.SESSION, bus_name, "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2.Player");
        app = new Remote (BusType.SESSION, bus_name, "/org/mpris/MediaPlayer2", "org.mpris.MediaPlayer2");
        player.changed.connect (() => changed ());
        app.changed.connect (() => changed ());
        player.start.begin (DBusProxyFlags.DO_NOT_AUTO_START);
        app.start.begin (DBusProxyFlags.DO_NOT_AUTO_START);
    }

    public string status { owned get { return player.get_text ("PlaybackStatus"); } }
    public string identity { owned get { return app.get_text ("Identity"); } }
    public string desktop_entry { owned get { return app.get_text ("DesktopEntry"); } }
    public Variant? metadata { owned get { return player.get_value ("Metadata", VariantType.VARDICT); } }
    public bool can_go_next { get { return player.get_flag ("CanGoNext"); } }
    public bool can_go_previous { get { return player.get_flag ("CanGoPrevious"); } }

    /* method: PlayPause, Next, Previous. */
    public void control (string method) {
        player.call.begin (method);
    }

    public void raise () {
        app.call.begin ("Raise");
    }
}

/* Every MPRIS player on the bus, and the one worth showing. */
public class ControlCenter.Media : Object {
    public signal void changed ();
    public Player? current { get; private set; default = null; }

    private const string PREFIX = "org.mpris.MediaPlayer2";
    private GenericArray<Player> players = new GenericArray<Player> ();

    construct {
        start.begin ();
    }

    private async void start () {
        try {
            var bus = yield Bus.get (BusType.SESSION);
            bus.signal_subscribe ("org.freedesktop.DBus", "org.freedesktop.DBus", "NameOwnerChanged", "/org/freedesktop/DBus",
                PREFIX, DBusSignalFlags.MATCH_ARG0_NAMESPACE, (conn, sender, path, iface, name, parameters) => {
                    string player, old_owner, new_owner;
                    parameters.get ("(sss)", out player, out old_owner, out new_owner);
                    remove (player);
                    if (new_owner != "") {
                        add (player);
                    }
                    pick ();
                });
            var reply = yield bus.call ("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "ListNames",
                null, new VariantType ("(as)"), DBusCallFlags.NONE, -1);
            foreach (unowned string name in reply.get_child_value (0).get_strv ()) {
                if (name.has_prefix (PREFIX + ".")) {
                    remove (name);
                    add (name);
                }
            }
        } catch (Error e) {
            message ("media: %s", e.message);
        }
        pick ();
    }

    private void add (string name) {
        // playerctld repeats whichever player is active, which would show it twice.
        if (name == PREFIX + ".playerctld") {
            return;
        }
        var player = new Player (name);
        player.changed.connect (pick);
        players.add (player);
    }

    private void remove (string name) {
        for (var i = 0; i < players.length; i++) {
            if (players[i].bus_name == name) {
                players.remove_index (i);
                return;
            }
        }
    }

    private void pick () {
        // One that has said nothing yet, or is stopped, has nothing to show.
        var candidates = new GenericArray<Player> ();
        string[] statuses = {};
        var shown = -1;
        foreach (var player in players) {
            if (player.status == "Playing" || player.status == "Paused") {
                if (player == current) {
                    shown = candidates.length;
                }
                candidates.add (player);
                statuses += player.status;
            }
        }
        var index = Model.pick_player (statuses, shown);
        current = index < 0 ? null : candidates[index];
        changed ();
    }
}
