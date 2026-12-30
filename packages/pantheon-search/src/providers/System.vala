/* Pages of System Settings, and what the session itself can do. */
public class PantheonSearch.SystemItems : Object {
    /* uri, title, icon, other words. Upstream's settings:// addresses; switchboard has no list to ask for. */
    private const string[,] PAGES = {
        {"about", "System", "application-x-firmware", "about version update hardware firmware drivers"},
        {"applications/defaults", "Default Apps", "io.elementary.settings.applications", "browser email"},
        {"applications/startup", "Startup Apps", "io.elementary.settings.applications", "autostart login"},
        {"applications/permissions", "App Permissions", "io.elementary.settings.applications", "flatpak sandbox"},
        {"network/bluetooth", "Bluetooth", "bluetooth", "headphones pair devices"},
        {"time", "Date & Time", "preferences-system-time", "clock timezone calendar"},
        {"display", "Displays", "preferences-desktop-display", "monitor screen resolution scale refresh rate"},
        {"display/night-light", "Night Light", "preferences-desktop-display", "warm blue"},
        {"input/keyboard/layout", "Keyboard Layout", "preferences-desktop-keyboard", "language input"},
        {"input/keyboard/shortcuts", "Keyboard Shortcuts", "preferences-desktop-keyboard", "keys hotkeys keybindings"},
        {"input/pointer/mouse", "Mouse", "preferences-desktop-peripherals", "pointer cursor speed"},
        {"input/pointer/touch", "Touchpad", "preferences-desktop-peripherals", "trackpad tap scroll"},
        {"input/pointer/gestures", "Gestures", "preferences-desktop-peripherals", "swipe pinch"},
        {"network", "Network", "preferences-system-network", "wifi wireless ethernet vpn proxy"},
        {"notifications", "Notifications", "preferences-system-notifications", "do not disturb bubbles"},
        {"accounts/online", "Online Accounts", "io.elementary.settings.onlineaccounts", "mail calendar"},
        {"desktop/appearance", "Appearance", "preferences-desktop", "dark style theme accent colour color"},
        {"desktop/wallpaper", "Wallpaper", "preferences-desktop-wallpaper", "background picture"},
        {"desktop/dock", "Dock & Panel", "preferences-desktop", "transparency hide"},
        {"desktop/multitasking", "Multitasking", "preferences-desktop", "hot corners workspaces windows"},
        {"desktop/text", "Text", "preferences-desktop", "font size dyslexia"},
        {"power", "Power", "preferences-system-power", "battery sleep suspend energy"},
        {"printer", "Printers", "printer", "print scan"},
        {"privacy/location", "Location Services", "preferences-system-privacy", "gps"},
        {"security/firewall", "Firewall", "preferences-system-privacy", "ports"},
        {"security/locking", "Screen Locking", "preferences-system-privacy", "lock"},
        {"security/housekeeping", "Housekeeping", "preferences-system-privacy", "trash temporary downloads old files"},
        {"network/share", "Sharing", "preferences-system-sharing", "dlna media"},
        {"sound/output", "Sound Output", "multimedia-volume-control", "volume speakers audio"},
        {"sound/input", "Sound Input", "multimedia-volume-control", "microphone mic audio"}
    };

    private Usage usage;
    private Settings? colours = find_settings ("io.elementary.settings-daemon.prefers-color-scheme", "color-scheme");
    private Settings? notifications = find_settings ("io.elementary.notifications", "do-not-disturb");

    public SystemItems (Usage usage) {
        this.usage = usage;
    }

    /* Settings whose schema is not installed abort the program when opened, so look first. */
    private static Settings? find_settings (string id, string key) {
        var schema = SettingsSchemaSource.get_default ().lookup (id, true);
        return schema != null && schema.has_key (key) ? new Settings (id) : null;
    }

    public void search (string query, GenericArray<Item> into) {
        if (AppInfo.get_default_for_uri_scheme ("settings") != null) {
            for (int i = 0; i < PAGES.length[0]; i++) {
                var uri = "settings://" + PAGES[i, 0];
                add (into, query, new Item (SETTINGS, PAGES[i, 1], "", new ThemedIcon (PAGES[i, 2]), 0, () => {
                    Launcher.open_uri (uri);
                }) { id = uri }, PAGES[i, 3]);
            }
        }

        action (into, query, "Lock", "system-lock-screen", "screen", () => {
            Desktop.call.begin (
                BusType.SESSION, "org.gnome.ScreenSaver", "/org/gnome/ScreenSaver", "org.gnome.ScreenSaver", "Lock", null);
        });
        action (into, query, "Suspend", "system-suspend", "sleep", () => {
            Desktop.call.begin (
                BusType.SYSTEM, "org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager",
                "Suspend", new Variant ("(b)", true));
        });
        // These three ask first, in elementary's own dialog.
        action (into, query, "Log Out…", "system-log-out", "logout sign out exit", () => {
            session ("Logout", new Variant ("(u)", 0));
        });
        action (into, query, "Restart…", "system-reboot", "reboot", () => {
            session ("Reboot", null);
        });
        action (into, query, "Shut Down…", "system-shutdown", "shutdown power off turn off", () => {
            session ("Shutdown", null);
        });
        action (into, query, "Take a Screenshot", "io.elementary.screenshot", "capture screen area window", () => {
            try {
                AppInfo.create_from_commandline (
                    "io.elementary.screenshot", null, AppInfoCreateFlags.NONE
                ).launch (null, Gdk.Display.get_default ().get_app_launch_context ());
            } catch (Error e) {
                warning ("Screenshot: %s", e.message);
            }
        });
        if (colours != null) {
            bool dark = colours.get_enum ("color-scheme") == 1;
            action (into, query, dark ? "Use Light Style" : "Use Dark Style", "preferences-desktop-theme", "dark light mode theme", () => {
                colours.set_enum ("color-scheme", dark ? 2 : 1);
            });
        }
        if (notifications != null) {
            bool quiet = notifications.get_boolean ("do-not-disturb");
            action (into, query, quiet ? "Turn Off Do Not Disturb" : "Turn On Do Not Disturb",
                quiet ? "notification" : "notification-disabled", "notifications quiet dnd silence", () => {
                notifications.set_boolean ("do-not-disturb", !quiet);
            });
        }
        action (into, query, "Trash", "user-trash-full", "empty bin delete", () => {
            Launcher.open_uri ("trash:///");
        });
    }

    private void session (string method, Variant? parameters) {
        Desktop.call.begin (
            BusType.SESSION, "org.gnome.SessionManager", "/org/gnome/SessionManager", "org.gnome.SessionManager",
            method, parameters);
    }

    private void action (GenericArray<Item> into, string query, string title, string icon, string words, owned Item.Run run) {
        add (into, query, new Item (ACTIONS, title, "", new ThemedIcon.with_default_fallbacks (icon), 0, (owned) run) {
            id = "action " + title, verb = "Run"
        }, words);
    }

    private void add (GenericArray<Item> into, string query, Item item, string words) {
        double boost = usage_boost (usage.points (item.id));
        if (query == "") {
            // Browsing: actions first, then the pages, each in the order above.
            item.score = (item.section == ACTIONS ? 50 : 10) + boost - into.length * 0.01;
            into.add (item);
            return;
        }
        double score = double.max (match_score (query, fold (item.title)), match_score (query, words) * 0.65);
        if (score >= 25) {
            item.score = score * 0.95 + boost;
            into.add (item);
        }
    }
}
