/*
 * The panel itself: tiles, sliders, what is playing and the session buttons,
 * with a page for each thing that has a list behind it. Knows nothing of
 * Wingpanel, so tests/preview.vala can show it in a plain window.
 */
public class ControlCenter.View : Gtk.Box {
    /* The popover should close: something else is taking over the screen. */
    public signal void dismissed ();

    private Wifi wifi = new Wifi ();
    private Bluetooth bluetooth = new Bluetooth ();
    private PowerProfiles profiles = new PowerProfiles ();
    private Audio audio = new Audio ();
    private Media media = new Media ();
    private Session session = new Session ();
    private Battery battery = new Battery ();
    private Backlight screen_light = new Backlight ("Screen");
    private Backlight keyboard_light = new Backlight ("Keyboard");
    private Settings? notifications = find_settings ("io.elementary.notifications", "do-not-disturb");
    private Settings? colours = find_settings ("io.elementary.settings-daemon.prefers-color-scheme", "color-scheme");
    private Settings? night_light = find_settings ("org.gnome.settings-daemon.plugins.color", "night-light-enabled");

    private Gtk.Stack stack;
    private Gtk.Grid grid;
    private Tile[] tiles = {};

    public View () {
        Object (orientation: Gtk.Orientation.VERTICAL, spacing: 0);
    }

    construct {
        var provider = new Gtk.CssProvider ();
        provider.load_from_resource ("/io/elementary/wingpanel/control-center/style.css");
        Gtk.StyleContext.add_provider_for_screen (Gdk.Screen.get_default (), provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION);

        name = "control-center";
        stack = new Gtk.Stack () {
            hhomogeneous = true,
            vhomogeneous = false,
            transition_type = Gtk.StackTransitionType.SLIDE_LEFT_RIGHT,
            transition_duration = 200
        };
        add (stack);

        grid = new Gtk.Grid () {
            column_homogeneous = true,
            column_spacing = 6,
            row_spacing = 6
        };
        var home = new Gtk.Box (Gtk.Orientation.VERTICAL, 9);
        home.get_style_context ().add_class ("cc-home");
        home.add (grid);
        stack.add_named (home, "home");

        add_wifi ();
        add_bluetooth ();
        add_profiles ();
        add_do_not_disturb ();
        add_dark_style ();
        add_night_light ();
        add_keep_awake ();
        add_microphone ();
        home.add (make_sliders ());

        var card = new MediaCard (media);
        card.raised.connect (() => dismissed ());
        home.add (card);
        home.add (make_footer ());
        lay_out ();
        show_all ();
        // The stack settles on the first child to become visible, which was a page.
        stack.visible_child = home;
    }

    /* The popover opened. */
    public void opened () {
        wifi.scan ();
        bluetooth.forget_failures ();
    }

    /* The popover closed: next time starts at the top level again. */
    public void reset () {
        var kind = stack.transition_type;
        stack.transition_type = Gtk.StackTransitionType.NONE;
        stack.visible_child_name = "home";
        stack.transition_type = kind;
    }

    public void show_page (string name) {
        if (stack.get_child_by_name (name) != null) {
            stack.visible_child_name = name;
        }
    }

    private void open_settings (string uri) {
        dismissed ();
        try {
            AppInfo.launch_default_for_uri (uri, null);
        } catch (Error e) {
            message ("%s: %s", uri, e.message);
        }
    }

    private Tile add_tile (string title, bool has_page = false) {
        var tile = new Tile (title, has_page);
        tile.show_all ();
        tile.no_show_all = true;
        tile.notify["visible"].connect (lay_out);
        tiles += tile;
        return tile;
    }

    /* Two columns of the tiles this machine has a use for. */
    private void lay_out () {
        foreach (unowned var child in grid.get_children ()) {
            grid.remove (child);
        }
        var index = 0;
        foreach (var tile in tiles) {
            if (tile.visible) {
                grid.attach (tile, index % 2, index / 2);
                index++;
            }
        }
    }

    private Page add_page (string name, string title, string? settings_uri, string? settings_name = null) {
        var page = new Page (title, settings_uri, settings_name);
        page.back.connect (() => stack.visible_child_name = "home");
        page.settings_requested.connect (open_settings);
        page.show_all ();
        stack.add_named (page, name);
        return page;
    }

    private void add_wifi () {
        var tile = add_tile ("Wi-Fi", true);
        var page = add_page ("wifi", "Wi-Fi", "settings://network");
        tile.toggled.connect (wifi.toggle);
        tile.page_requested.connect (() => {
            wifi.scan ();
            show_page ("wifi");
        });
        page.toggled.connect (wifi.toggle);

        var networks = new GenericArray<Network> ();
        page.chosen.connect ((ssid) => {
            foreach (unowned var network in networks) {
                if (network.ssid == ssid) {
                    wifi.choose (network);
                    return;
                }
            }
        });
        wifi.ask_password.connect ((dialog) => {
            // Not transient for the panel: closing the popover hides that, and the dialog with it.
            dismissed ();
            dialog.present ();
        });
        wifi.changed.connect (() => {
            var state = wifi.state;
            tile.visible = wifi.available;
            var on = state != WifiState.OFF && state != WifiState.BLOCKED;
            tile.show_state (on, Model.wifi_icon (state == WifiState.CONNECTED ? wifi.strength : 100), Model.wifi_text (state, wifi.ssid));
            page.show_toggle (on);

            networks = wifi.networks ();
            var items = new GenericArray<Item> ();
            if (on) {
                foreach (unowned var network in networks) {
                    items.add (new Item (network.ssid) {
                        icon = Model.wifi_icon (network.strength),
                        title = network.ssid,
                        locked = network.secure,
                        checked = network.active,
                        busy = network.active && state == WifiState.CONNECTING
                    });
                }
            }
            page.set_items (items, on ? "Looking for networks…" : "Wi-Fi is off");
        });
        tile.visible = false;
    }

    private void add_bluetooth () {
        var tile = add_tile ("Bluetooth", true);
        var page = add_page ("bluetooth", "Bluetooth", "settings://network/bluetooth");
        tile.toggled.connect (bluetooth.toggle);
        tile.page_requested.connect (() => show_page ("bluetooth"));
        page.toggled.connect (bluetooth.toggle);
        page.chosen.connect ((path) => bluetooth.toggle_device.begin (path));
        bluetooth.changed.connect (() => {
            var on = bluetooth.powered;
            string[] connected = {};
            var items = new GenericArray<Item> ();
            foreach (unowned var device in bluetooth.devices ()) {
                if (device.connected) {
                    connected += device.name;
                }
                var detail = "";
                if (bluetooth.has_failed (device.path)) {
                    detail = "Could not connect";
                } else if (device.connected) {
                    detail = device.battery >= 0 ? "Connected, %d%% battery".printf (device.battery) : "Connected";
                }
                items.add (new Item (device.path) {
                    icon = device.icon,
                    title = device.name,
                    detail = detail,
                    checked = device.connected,
                    busy = bluetooth.is_busy (device.path)
                });
            }
            tile.visible = bluetooth.available;
            tile.show_state (on, on ? "bluetooth-symbolic" : "bluetooth-disabled-symbolic", Model.bluetooth_text (on, connected));
            page.show_toggle (on);
            page.set_items (on ? items : new GenericArray<Item> (), on ? "No paired devices" : "Bluetooth is off");
        });
        tile.visible = false;
    }

    private void add_profiles () {
        var tile = add_tile ("Power Mode", true);
        var page = add_page ("profiles", "Power Mode", "settings://power", "Power");
        tile.toggled.connect (profiles.toggle);
        tile.page_requested.connect (() => show_page ("profiles"));
        page.chosen.connect (profiles.choose);
        profiles.changed.connect (() => {
            var active = profiles.active;
            tile.visible = active != "";
            tile.show_state (active != "balanced", Model.profile_icon (active), Model.profile_label (active));
            var items = new GenericArray<Item> ();
            foreach (unowned string profile in profiles.available ()) {
                items.add (new Item (profile) {
                    icon = Model.profile_icon (profile),
                    title = Model.profile_label (profile),
                    checked = profile == active
                });
            }
            page.set_items (items);
        });
        tile.visible = false;
    }

    private void add_do_not_disturb () {
        if (notifications == null) {
            return;
        }
        var tile = add_tile ("Do Not Disturb");
        tile.toggled.connect (() => notifications.set_boolean ("do-not-disturb", !notifications.get_boolean ("do-not-disturb")));
        follow (notifications, "do-not-disturb", () => {
            var on = notifications.get_boolean ("do-not-disturb");
            tile.show_state (on, on ? "notification-disabled-symbolic" : "notification-symbolic", Model.on_off (on));
        });
    }

    private void add_dark_style () {
        if (colours == null) {
            return;
        }
        var tile = add_tile ("Dark Style");
        tile.toggled.connect (() => colours.set_string ("color-scheme",
            colours.get_string ("color-scheme") == "prefer-dark" ? "no-preference" : "prefer-dark"));
        follow (colours, "color-scheme", () => {
            var on = colours.get_string ("color-scheme") == "prefer-dark";
            tile.show_state (on, "control-center-dark-symbolic", Model.on_off (on));
        });
    }

    private void add_night_light () {
        if (night_light == null) {
            return;
        }
        var tile = add_tile ("Night Light");
        tile.toggled.connect (() => night_light.set_boolean ("night-light-enabled", !night_light.get_boolean ("night-light-enabled")));
        follow (night_light, "night-light-enabled", () => {
            var on = night_light.get_boolean ("night-light-enabled");
            tile.show_state (on, "control-center-night-symbolic", Model.on_off (on));
        });
    }

    private delegate void Update ();

    private static void follow (Settings settings, string key, owned Update update) {
        update ();
        settings.changed[key].connect (() => update ());
    }

    private void add_keep_awake () {
        var tile = add_tile ("Keep Awake");
        tile.toggled.connect (() => session.toggle_awake.begin ());
        session.changed.connect (() => {
            tile.show_state (session.awake, "control-center-awake-symbolic",
                Model.on_off (session.awake));
        });
        session.changed ();
    }

    private void add_microphone () {
        var tile = add_tile ("Microphone");
        tile.toggled.connect (audio.toggle_input_mute);
        audio.changed.connect (() => {
            tile.visible = audio.has_input;
            tile.show_state (!audio.input_muted, audio.input_muted ? "microphone-sensitivity-muted-symbolic" : "audio-input-microphone-symbolic",
                audio.input_muted ? "Muted" : "On");
        });
        tile.visible = false;
    }

    private Gtk.Widget make_sliders () {
        var box = new Gtk.Box (Gtk.Orientation.VERTICAL, 0);

        // Not to 0: on many panels that is a black screen.
        var screen = new SliderRow ("Display brightness", false, false, 1);
        screen.set_icon ("display-brightness-symbolic");
        bind_backlight (screen, screen_light);
        box.add (screen);

        var keyboard = new SliderRow ("Keyboard brightness");
        keyboard.set_icon ("keyboard-brightness-symbolic");
        bind_backlight (keyboard, keyboard_light);
        box.add (keyboard);

        var volume = new SliderRow ("Volume", true, true);
        var page = add_page ("sound", "Sound", "settings://sound");
        volume.show_all ();
        volume.no_show_all = true;
        volume.visible = false;
        volume.moved.connect (audio.set_percent);
        volume.icon_clicked.connect (audio.toggle_mute);
        volume.page_requested.connect (() => show_page ("sound"));
        page.chosen.connect ((name) => {
            foreach (unowned var sink in audio.sinks) {
                if (sink.name == name) {
                    audio.choose (sink);
                    return;
                }
            }
        });
        audio.changed.connect (() => {
            volume.visible = audio.has_output;
            volume.set_icon (Model.volume_icon (audio.percent, audio.muted), audio.muted ? "Unmute" : "Mute");
            volume.set_value (audio.muted ? 0 : audio.percent);
            var items = new GenericArray<Item> ();
            foreach (unowned var sink in audio.sinks) {
                items.add (new Item (sink.name) {
                    icon = "audio-card-symbolic",
                    title = sink.description,
                    checked = audio.is_default (sink)
                });
            }
            page.set_items (items, "No outputs");
        });
        box.add (volume);
        return box;
    }

    private static void bind_backlight (SliderRow row, Backlight light) {
        row.show_all ();
        row.no_show_all = true;
        row.visible = false;
        row.moved.connect ((value) => light.set_percent.begin ((int) Math.round (value)));
        light.changed.connect (() => {
            row.visible = light.percent >= 0;
            if (light.percent >= 0) {
                row.set_value (light.percent);
            }
        });
    }

    private Gtk.Widget make_footer () {
        var charge = new Gtk.Image () {
            pixel_size = 16
        };
        var level = new Gtk.Label (null);
        level.get_style_context ().add_class ("cc-detail");
        var status = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6);
        status.add (charge);
        status.add (level);
        status.show_all ();
        status.no_show_all = true;
        status.visible = false;
        battery.changed.connect (() => {
            status.visible = battery.present;
            charge.icon_name = Model.battery_icon (battery.percent, battery.state);
            level.label = Model.battery_text (battery.percent, battery.state, battery.seconds);
        });

        var page = add_page ("session", "Session", null);
        var items = new GenericArray<Item> ();
        items.add (new Item ("lock") {
            icon = "system-lock-screen-symbolic",
            title = "Lock"
        });
        items.add (new Item ("suspend") {
            icon = "control-center-suspend-symbolic",
            title = "Suspend"
        });
        items.add (new Item ("logout") {
            icon = "system-log-out-symbolic",
            title = "Log Out…"
        });
        items.add (new Item ("shutdown") {
            icon = "system-shutdown-symbolic",
            title = "Restart or Shut Down…"
        });
        page.set_items (items);
        page.chosen.connect ((key) => {
            dismissed ();
            switch (key) {
                case "lock":
                    session.lock_screen ();
                    break;
                case "suspend":
                    session.suspend ();
                    break;
                case "logout":
                    session.log_out ();
                    break;
                case "shutdown":
                    session.shut_down ();
                    break;
            }
        });

        var settings = footer_button ("preferences-system-symbolic", "System Settings");
        settings.clicked.connect (() => open_settings ("settings://"));
        var lock_button = footer_button ("system-lock-screen-symbolic", "Lock");
        lock_button.clicked.connect (() => page.chosen ("lock"));
        var power = footer_button ("system-shutdown-symbolic", "Suspend, log out or shut down");
        power.clicked.connect (() => show_page ("session"));

        var footer = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 6);
        footer.get_style_context ().add_class ("cc-footer");
        footer.pack_start (status, false);
        footer.pack_end (power, false);
        footer.pack_end (lock_button, false);
        footer.pack_end (settings, false);
        return footer;
    }

    private static Gtk.Button footer_button (string icon, string text) {
        var button = new Gtk.Button.from_icon_name (icon, Gtk.IconSize.BUTTON) {
            tooltip_text = text
        };
        button.get_accessible ().accessible_name = text;
        button.get_style_context ().add_class ("cc-round");
        return button;
    }
}
