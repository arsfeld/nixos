/*
 * What the panel says and which icon it says it with, as pure functions of
 * what the services reported. No I/O and no GTK, so tests/TestModel.vala
 * covers all of it.
 */
namespace ControlCenter {
    /* One Wi-Fi network: every access point with the same SSID is one entry. */
    public class Network : Object {
        public string ssid { get; construct; }
        public uint strength { get; set; }
        public bool secure { get; set; }
        public bool active { get; set; }

        public Network (string ssid, uint strength, bool secure, bool active) {
            Object (ssid: ssid, strength: strength, secure: secure, active: active);
        }
    }

    public enum WifiState { OFF, BLOCKED, DISCONNECTED, CONNECTING, CONNECTED }

    /* UPower's State property. */
    public enum BatteryState { UNKNOWN, CHARGING, DISCHARGING, EMPTY, FULL, PENDING_CHARGE, PENDING_DISCHARGE }
}

namespace ControlCenter.Model {
    /*
     * One entry per SSID, with its strongest access point; the connected one
     * first, then by strength, then by name so equal ones do not swap places.
     */
    public GenericArray<Network> merge_networks (GenericArray<Network> seen) {
        var by_ssid = new HashTable<string, Network> (str_hash, str_equal);
        var merged = new GenericArray<Network> ();
        foreach (unowned var ap in seen) {
            if (ap.ssid == "") {
                continue;
            }
            unowned Network? known = by_ssid[ap.ssid];
            if (known == null) {
                var entry = new Network (ap.ssid, ap.strength, ap.secure, ap.active);
                by_ssid[ap.ssid] = entry;
                merged.add (entry);
            } else {
                known.strength = uint.max (known.strength, ap.strength);
                known.secure = known.secure || ap.secure;
                known.active = known.active || ap.active;
            }
        }
        merged.sort ((a, b) => {
            if (a.active != b.active) {
                return a.active ? -1 : 1;
            }
            // Bars, not percent: raw strength jitters and would reorder the list under the pointer.
            var bars = wifi_bars (b.strength) - wifi_bars (a.strength);
            return bars != 0 ? bars : a.ssid.collate (b.ssid);
        });
        return merged;
    }

    /* 0 to 3, at the thresholds of elementary's own network indicator. */
    public int wifi_bars (uint strength) {
        return strength < 30 ? 0 : strength < 55 ? 1 : strength < 80 ? 2 : 3;
    }

    public string wifi_icon (uint strength) {
        const string[] NAMES = {"weak", "ok", "good", "excellent"};
        return "control-center-wifi-%s-symbolic".printf (NAMES[wifi_bars (strength)]);
    }

    public string wifi_text (WifiState state, string? ssid) {
        switch (state) {
            case WifiState.OFF:
                return "Off";
            case WifiState.BLOCKED:
                return "Blocked by a switch";
            case WifiState.CONNECTING:
                return "Connecting…";
            case WifiState.CONNECTED:
                return ssid != null && ssid != "" ? ssid : "Connected";
            default:
                return "Not connected";
        }
    }

    public string bluetooth_text (bool powered, string[] connected) {
        if (!powered) {
            return "Off";
        }
        switch (connected.length) {
            case 0:
                return "On";
            case 1:
                return connected[0];
            default:
                return "%d devices".printf (connected.length);
        }
    }

    public string on_off (bool on) {
        return on ? "On" : "Off";
    }

    public string profile_label (string profile) {
        switch (profile) {
            case "power-saver":
                return "Power Saver";
            case "balanced":
                return "Balanced";
            case "performance":
                return "Performance";
            default:
                return profile;
        }
    }

    public string profile_icon (string profile) {
        switch (profile) {
            case "power-saver":
            case "performance":
                return "control-center-%s-symbolic".printf (profile);
            default:
                return "control-center-balanced-symbolic";
        }
    }

    /*
     * A click on the power mode tile: back to Balanced, or from Balanced to
     * the mode last used (Performance at first, or whatever the machine has).
     */
    public string? next_profile (string active, string last, string[] available) {
        if (active != "balanced") {
            return "balanced" in available ? "balanced" : null;
        }
        foreach (unowned string wanted in new string[] {last, "performance", "power-saver"}) {
            if (wanted != "balanced" && wanted in available) {
                return wanted;
            }
        }
        return null;
    }

    public string volume_icon (double percent, bool muted) {
        if (muted || percent < 0.5) {
            return "audio-volume-muted-symbolic";
        }
        return percent < 34 ? "audio-volume-low-symbolic"
            : percent < 67 ? "audio-volume-medium-symbolic" : "audio-volume-high-symbolic";
    }

    /* EasyEffects' own sink: choosing it as the output would loop it into itself. */
    public bool is_internal_sink (string name) {
        return name.has_prefix ("easyeffects_");
    }

    public string battery_icon (double percent, BatteryState state) {
        var level = percent < 10 ? "caution" : percent < 30 ? "low" : percent < 70 ? "good" : "full";
        if (state == BatteryState.FULL) {
            return "battery-full-charged-symbolic";
        }
        return state == BatteryState.CHARGING ? "battery-%s-charging-symbolic".printf (level)
            : "battery-%s-symbolic".printf (level);
    }

    /* seconds: to empty or to full, whichever the state is about; 0 when UPower has no estimate. */
    public string battery_text (double percent, BatteryState state, int64 seconds) {
        var level = "%d%%".printf ((int) Math.round (percent));
        if (state == BatteryState.FULL) {
            return level + ", charged";
        }
        if (state != BatteryState.CHARGING && state != BatteryState.DISCHARGING) {
            return level;
        }
        var time = duration (seconds);
        if (time == null) {
            return state == BatteryState.CHARGING ? level + ", charging" : level;
        }
        return state == BatteryState.CHARGING ? "%s, %s to full".printf (level, time) : "%s, %s left".printf (level, time);
    }

    /* Null for no estimate, and for one too long to mean anything (UPower gives days when idle). */
    public string? duration (int64 seconds) {
        if (seconds < 60 || seconds > 24 * 3600) {
            return null;
        }
        var minutes = (int) (seconds / 60);
        return minutes < 60 ? "%d min".printf (minutes) : "%d h %02d min".printf (minutes / 60, minutes % 60);
    }

    public string track_title (Variant? metadata, string player) {
        var title = metadata_string (metadata, "xesam:title");
        return title != null && title != "" ? title : player;
    }

    public string track_artist (Variant? metadata) {
        var artists = lookup (metadata, "xesam:artist");
        if (artists == null) {
            return "";
        }
        // A list by the spec; some players send a plain string.
        if (artists.is_of_type (VariantType.STRING)) {
            return artists.get_string ();
        }
        return artists.is_of_type (VariantType.STRING_ARRAY) ? string.joinv (", ", artists.get_strv ()) : "";
    }

    public string? track_art (Variant? metadata) {
        var url = metadata_string (metadata, "mpris:artUrl");
        return url == "" ? null : url;
    }

    private string? metadata_string (Variant? metadata, string key) {
        var value = lookup (metadata, key);
        return value != null && value.is_of_type (VariantType.STRING) ? value.get_string () : null;
    }

    private Variant? lookup (Variant? metadata, string key) {
        if (metadata == null || !metadata.is_of_type (VariantType.VARDICT)) {
            return null;
        }
        return metadata.lookup_value (key, null);
    }

    /*
     * The player to show: one that is playing, preferring the one shown now;
     * else the one shown now; else the first. -1 with no players.
     */
    public int pick_player (string[] statuses, int current) {
        if (current >= 0 && current < statuses.length && statuses[current] == "Playing") {
            return current;
        }
        for (var i = 0; i < statuses.length; i++) {
            if (statuses[i] == "Playing") {
                return i;
            }
        }
        if (current >= 0 && current < statuses.length) {
            return current;
        }
        return statuses.length > 0 ? 0 : -1;
    }
}
