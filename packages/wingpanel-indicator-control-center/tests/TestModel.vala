using ControlCenter;

void eq (string? got, string? want) {
    if (got != want) {
        error ("got '%s', want '%s'", got ?? "(null)", want ?? "(null)");
    }
}

Variant metadata (string text) {
    try {
        return Variant.parse (VariantType.VARDICT, text);
    } catch (Error e) {
        error (e.message);
    }
}

void main (string[] args) {
    Test.init (ref args);

    Test.add_func ("/networks", () => {
        var seen = new GenericArray<Network> ();
        seen.add (new Network ("cafe", 90, false, false));
        seen.add (new Network ("home", 20, true, false));
        seen.add (new Network ("", 99, false, false));
        seen.add (new Network ("home", 60, true, true));
        seen.add (new Network ("b", 82, true, false));
        seen.add (new Network ("far", 5, true, false));
        var merged = Model.merge_networks (seen);
        assert (merged.length == 4);
        eq (merged[0].ssid, "home"); // connected first, two access points in one entry
        assert (merged[0].strength == 60 && merged[0].active);
        eq (merged[1].ssid, "b"); // as many bars as cafe: by name, so jitter does not swap them
        eq (merged[2].ssid, "cafe");
        eq (merged[3].ssid, "far");
        assert (Model.merge_networks (new GenericArray<Network> ()).length == 0);
        eq (Model.wifi_icon (0), "control-center-wifi-weak-symbolic");
        eq (Model.wifi_icon (100), "control-center-wifi-excellent-symbolic");
    });

    Test.add_func ("/tile-text", () => {
        eq (Model.wifi_text (WifiState.CONNECTED, "home"), "home");
        eq (Model.wifi_text (WifiState.CONNECTED, null), "Connected");
        eq (Model.wifi_text (WifiState.OFF, "home"), "Off");
        eq (Model.bluetooth_text (false, {"Buds"}), "Off");
        eq (Model.bluetooth_text (true, {}), "On");
        eq (Model.bluetooth_text (true, {"Buds"}), "Buds");
        eq (Model.bluetooth_text (true, {"Buds", "Mouse"}), "2 devices");
    });

    Test.add_func ("/profiles", () => {
        string[] all = {"power-saver", "balanced", "performance"};
        eq (Model.next_profile ("performance", "performance", all), "balanced");
        eq (Model.next_profile ("balanced", "power-saver", all), "power-saver");
        eq (Model.next_profile ("balanced", "", all), "performance");
        eq (Model.next_profile ("balanced", "balanced", {"power-saver", "balanced"}), "power-saver");
        eq (Model.next_profile ("balanced", "", {"balanced"}), null);
        eq (Model.next_profile ("", "", {}), null);
        eq (Model.profile_label ("power-saver"), "Power Saver");
        eq (Model.profile_label ("custom"), "custom");
    });

    Test.add_func ("/volume", () => {
        eq (Model.volume_icon (50, true), "audio-volume-muted-symbolic");
        eq (Model.volume_icon (0, false), "audio-volume-muted-symbolic");
        eq (Model.volume_icon (10, false), "audio-volume-low-symbolic");
        eq (Model.volume_icon (50, false), "audio-volume-medium-symbolic");
        eq (Model.volume_icon (100, false), "audio-volume-high-symbolic");
        assert (Model.is_internal_sink ("easyeffects_sink"));
        assert (!Model.is_internal_sink ("alsa_output.pci-0000_04_00.6.analog-stereo"));
    });

    Test.add_func ("/battery", () => {
        eq (Model.battery_text (83.6, BatteryState.DISCHARGING, 3 * 3600 + 5 * 60), "84%, 3 h 05 min left");
        eq (Model.battery_text (50, BatteryState.CHARGING, 1500), "50%, 25 min to full");
        eq (Model.battery_text (50, BatteryState.CHARGING, 0), "50%, charging");
        eq (Model.battery_text (50, BatteryState.DISCHARGING, 0), "50%");
        eq (Model.battery_text (100, BatteryState.FULL, 0), "100%, charged");
        eq (Model.battery_text (80, BatteryState.PENDING_CHARGE, 900), "80%");
        eq (Model.duration (90 * 3600), null);
        eq (Model.battery_icon (5, BatteryState.DISCHARGING), "battery-caution-symbolic");
        eq (Model.battery_icon (80, BatteryState.CHARGING), "battery-full-charging-symbolic");
    });

    Test.add_func ("/track", () => {
        var song = metadata ("{'xesam:title': <'Song'>, 'xesam:artist': <['A', 'B']>, 'mpris:artUrl': <'file:///a.png'>}");
        eq (Model.track_title (song, "Spotify"), "Song");
        eq (Model.track_artist (song), "A, B");
        eq (Model.track_art (song), "file:///a.png");
        var odd = metadata ("{'xesam:title': <5>, 'xesam:artist': <'Solo'>, 'mpris:artUrl': <''>}");
        eq (Model.track_title (odd, "Firefox"), "Firefox");
        eq (Model.track_artist (odd), "Solo");
        eq (Model.track_art (odd), null);
        eq (Model.track_title (null, "VLC"), "VLC");
        eq (Model.track_artist (new Variant.string ("x")), "");
    });

    Test.add_func ("/pick-player", () => {
        assert (Model.pick_player ({}, 0) == -1);
        assert (Model.pick_player ({"Paused", "Playing"}, 0) == 1);
        assert (Model.pick_player ({"Playing", "Playing"}, 1) == 1);
        assert (Model.pick_player ({"Paused", "Paused"}, 1) == 1);
        assert (Model.pick_player ({"Paused"}, 4) == 0);
    });

    Test.run ();
}
