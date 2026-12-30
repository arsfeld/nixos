/* A backlight that gnome-settings-daemon controls: the screen's, or the keyboard's. */
public class ControlCenter.Backlight : Object {
    public signal void changed ();

    private Remote remote;
    // The value to write once the write under way is done; -1 for none.
    private int wanted = -1;
    private bool writing = false;

    /* which: "Screen" or "Keyboard". */
    public Backlight (string which) {
        remote = new Remote (BusType.SESSION, "org.gnome.SettingsDaemon.Power",
            "/org/gnome/SettingsDaemon/Power", "org.gnome.SettingsDaemon.Power." + which);
        remote.changed.connect (() => changed ());
        remote.start.begin ();
    }

    /* 0 to 100, or -1 with no such backlight. */
    public int percent {
        get {
            var value = remote.get_value ("Brightness", VariantType.INT32);
            return value == null ? -1 : value.get_int32 ();
        }
    }

    /* One write at a time: dragging makes far more than the daemon can apply. */
    public async void set_percent (int percent) {
        wanted = percent.clamp (0, 100);
        if (writing) {
            return;
        }
        writing = true;
        while (wanted >= 0) {
            var next = wanted;
            wanted = -1;
            yield remote.set_value ("Brightness", new Variant.int32 (next));
        }
        writing = false;
    }
}

/*
 * power-profiles-daemon. On Pantheon elementary's settings daemon owns the
 * choice, one for mains and one for battery, and reapplies it whenever the
 * charger is plugged in or out, so a change is written there too.
 */
public class ControlCenter.PowerProfiles : Object {
    public signal void changed ();

    private Remote daemon;
    private Remote upower;
    private Settings? settings;
    private string last = "";

    construct {
        settings = find_settings ("io.elementary.settings-daemon.power", "profile-plugged-in");
        daemon = new Remote (BusType.SYSTEM, "net.hadess.PowerProfiles", "/net/hadess/PowerProfiles", "net.hadess.PowerProfiles");
        daemon.changed.connect (() => {
            if (active != "balanced" && active != "") {
                last = active;
            }
            changed ();
        });
        daemon.start.begin ();
        upower = new Remote (BusType.SYSTEM, "org.freedesktop.UPower", "/org/freedesktop/UPower", "org.freedesktop.UPower");
        upower.start.begin ();
    }

    /* Empty when the daemon is not there. */
    public string active {
        owned get { return daemon.get_text ("ActiveProfile"); }
    }

    public string[] available () {
        string[] names = {};
        var profiles = daemon.get_value ("Profiles", new VariantType ("aa{sv}"));
        if (profiles != null) {
            foreach (var profile in profiles) {
                var name = profile.lookup_value ("Profile", VariantType.STRING);
                if (name != null) {
                    names += name.get_string ();
                }
            }
        }
        return names;
    }

    public void toggle () {
        var next = Model.next_profile (active, last, available ());
        if (next != null) {
            choose (next);
        }
    }

    public void choose (string profile) {
        var key = upower.get_flag ("OnBattery") ? "profile-on-good-battery" : "profile-plugged-in";
        if (settings != null && settings.settings_schema.has_key (key)) {
            settings.set_string (key, profile);
        }
        // Directly as well: with the setting already at this value nothing would apply it.
        daemon.set_value.begin ("ActiveProfile", new Variant.string (profile));
    }
}

/* UPower's combined battery. */
public class ControlCenter.Battery : Object {
    public signal void changed ();

    private Remote remote;

    construct {
        remote = new Remote (BusType.SYSTEM, "org.freedesktop.UPower",
            "/org/freedesktop/UPower/devices/DisplayDevice", "org.freedesktop.UPower.Device");
        remote.changed.connect (() => changed ());
        remote.start.begin ();
    }

    public bool present {
        get { return remote.get_flag ("IsPresent"); }
    }

    public double percent {
        get {
            var value = remote.get_value ("Percentage", VariantType.DOUBLE);
            return value == null ? 0 : value.get_double ();
        }
    }

    public BatteryState state {
        get {
            var value = remote.get_value ("State", VariantType.UINT32);
            return value == null || value.get_uint32 () > BatteryState.PENDING_DISCHARGE
                ? BatteryState.UNKNOWN : (BatteryState) value.get_uint32 ();
        }
    }

    public int64 seconds {
        get {
            var value = remote.get_value (state == BatteryState.CHARGING ? "TimeToFull" : "TimeToEmpty", VariantType.INT64);
            return value == null ? 0 : value.get_int64 ();
        }
    }
}

/* The session: keeping it awake, locking it, ending it. */
public class ControlCenter.Session : Object {
    public signal void changed ();

    private const uint32 INHIBIT_SUSPEND_AND_IDLE = 4 | 8;

    private Remote manager;
    private Remote screensaver;
    private Remote logind;
    private uint32 cookie = 0;
    private bool switching = false;

    construct {
        manager = new Remote (BusType.SESSION, "org.gnome.SessionManager", "/org/gnome/SessionManager", "org.gnome.SessionManager");
        screensaver = new Remote (BusType.SESSION, "org.gnome.ScreenSaver", "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver");
        logind = new Remote (BusType.SYSTEM, "org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager");
        manager.start.begin ();
        screensaver.start.begin ();
        logind.start.begin ();
    }

    public bool awake {
        get { return cookie != 0; }
    }

    /* The session manager drops the inhibitor by itself if the panel dies. */
    public async void toggle_awake () {
        if (switching) {
            return;
        }
        switching = true;
        if (cookie != 0) {
            yield manager.call ("Uninhibit", new Variant ("(u)", cookie));
            cookie = 0;
        } else {
            var reply = yield manager.call ("Inhibit", new Variant ("(susu)", "io.elementary.wingpanel", (uint32) 0,
                "Keep Awake is on in Control Center", INHIBIT_SUSPEND_AND_IDLE));
            if (reply != null && reply.is_of_type (new VariantType ("(u)"))) {
                reply.get ("(u)", out cookie);
            }
        }
        switching = false;
        changed ();
    }

    public void lock_screen () {
        screensaver.call.begin ("Lock");
    }

    public void suspend () {
        logind.call.begin ("Suspend", new Variant ("(b)", true));
    }

    /* Both of these ask first, in the dialog of elementary's Quick Settings indicator. */
    public void log_out () {
        manager.call.begin ("Logout", new Variant ("(u)", (uint32) 0));
    }

    public void shut_down () {
        manager.call.begin ("Shutdown");
    }
}
