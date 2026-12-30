/* NetworkManager's first Wi-Fi device. */
public class ControlCenter.Wifi : Object {
    public signal void changed ();
    /* A network with no saved profile needs a password: ask with this dialog. */
    public signal void ask_password (NMA.WifiDialog dialog);

    private NM.Client? client = null;
    private NM.DeviceWifi? device = null;
    private ulong[] device_handlers = {};

    construct {
        start.begin ();
    }

    private async void start () {
        try {
            client = yield new NM.Client.async (null);
        } catch (Error e) {
            message ("wifi: %s", e.message);
            return;
        }
        client.device_added.connect (find_device);
        client.device_removed.connect (find_device);
        client.notify["wireless-enabled"].connect (() => changed ());
        client.notify["wireless-hardware-enabled"].connect (() => changed ());
        client.notify["nm-running"].connect (() => changed ());
        find_device ();
    }

    private void find_device () {
        NM.DeviceWifi? found = null;
        foreach (unowned var candidate in client.get_devices ()) {
            if (candidate is NM.DeviceWifi) {
                found = (NM.DeviceWifi) candidate;
                break;
            }
        }
        if (found != device) {
            if (device != null) {
                foreach (var handler in device_handlers) {
                    SignalHandler.disconnect (device, handler);
                }
            }
            device_handlers = {};
            device = found;
            if (device != null) {
                device_handlers += device.notify["state"].connect (() => changed ());
                device_handlers += device.notify["active-access-point"].connect (() => changed ());
                device_handlers += device.access_point_added.connect (() => changed ());
                device_handlers += device.access_point_removed.connect (() => changed ());
            }
        }
        changed ();
    }

    public bool available {
        get { return client != null && client.nm_running && device != null; }
    }

    public WifiState state {
        get {
            if (!available || !client.wireless_enabled) {
                return available && !client.wireless_hardware_enabled ? WifiState.BLOCKED : WifiState.OFF;
            }
            if (!client.wireless_hardware_enabled) {
                return WifiState.BLOCKED;
            }
            var now = device.get_state ();
            if (now == NM.DeviceState.ACTIVATED) {
                return WifiState.CONNECTED;
            }
            return now >= NM.DeviceState.PREPARE && now < NM.DeviceState.ACTIVATED
                ? WifiState.CONNECTING : WifiState.DISCONNECTED;
        }
    }

    public string? ssid {
        owned get {
            unowned var ap = available ? device.get_active_access_point () : null;
            return ap == null ? null : name_of (ap);
        }
    }

    public uint strength {
        get {
            unowned var ap = available ? device.get_active_access_point () : null;
            return ap == null ? 100 : ap.get_strength ();
        }
    }

    private static string name_of (NM.AccessPoint ap) {
        // Hidden networks broadcast no name.
        unowned var ssid = ap.get_ssid ();
        return ssid == null || ssid.get_size () == 0 ? "" : NM.Utils.ssid_to_utf8 (ssid.get_data ());
    }

    private static bool is_secure (NM.AccessPoint ap) {
        return (ap.get_flags () & NM.@80211ApFlags.PRIVACY) != 0 || (ap.get_wpa_flags () | ap.get_rsn_flags ()) != 0;
    }

    public GenericArray<Network> networks () {
        var seen = new GenericArray<Network> ();
        if (available) {
            unowned var active = device.get_active_access_point ();
            foreach (unowned var ap in device.get_access_points ()) {
                seen.add (new Network (name_of (ap), ap.get_strength (), is_secure (ap), ap == active));
            }
        }
        return Model.merge_networks (seen);
    }

    public void toggle () {
        if (client != null) {
            set_enabled.begin (!client.wireless_enabled);
        }
    }

    private async void set_enabled (bool on) {
        try {
            yield client.dbus_set_property (NM.DBUS_PATH, NM.DBUS_INTERFACE, "WirelessEnabled", new Variant.boolean (on), -1, null);
        } catch (Error e) {
            message ("wifi: %s", e.message);
        }
    }

    public void scan () {
        if (available && client.wireless_enabled) {
            // Refused when the last scan was seconds ago; the list is fresh then anyway.
            device.request_scan_async.begin (null, (obj, res) => {
                try {
                    ((NM.DeviceWifi) obj).request_scan_async.end (res);
                } catch (Error e) {
                    debug ("wifi scan: %s", e.message);
                }
            });
        }
    }

    /* Connects to a network, or disconnects from it when it is the active one. */
    public void choose (Network network) {
        if (!available) {
            return;
        }
        if (network.active) {
            disconnect_device.begin ();
            return;
        }
        unowned NM.AccessPoint? best = null;
        foreach (unowned var ap in device.get_access_points ()) {
            if (name_of (ap) == network.ssid && (best == null || ap.get_strength () > best.get_strength ())) {
                best = ap;
            }
        }
        if (best == null) {
            return;
        }
        foreach (unowned var saved in client.get_connections ()) {
            if (device.connection_valid (saved) && best.connection_valid (saved)) {
                activate.begin (saved, best.get_path ());
                return;
            }
        }
        var fresh = new_connection (best);
        if (!is_secure (best)) {
            add_and_activate.begin (fresh, best.get_path ());
            return;
        }
        NMA.WifiDialog? dialog = new NMA.WifiDialog (client, fresh, device, best, false);
        if (dialog == null) {
            message ("wifi: libnma made no dialog for this network");
            return;
        }
        dialog.response.connect ((response) => {
            if (response == Gtk.ResponseType.OK) {
                NM.Device chosen_device;
                NM.AccessPoint chosen_ap;
                var connection = dialog.get_connection (out chosen_device, out chosen_ap);
                add_and_activate.begin (connection, chosen_ap == null ? null : chosen_ap.get_path ());
            }
            dialog.destroy ();
        });
        ask_password (dialog);
    }

    /* As elementary's network indicator does it: libnma works out WEP and WPA itself, but not these. */
    private static NM.Connection new_connection (NM.AccessPoint ap) {
        var connection = NM.SimpleConnection.new ();
        connection.add_setting (new NM.SettingConnection () {
            uuid = NM.Utils.uuid_generate (),
            id = name_of (ap),
            type = NM.SettingWireless.SETTING_NAME
        });
        connection.add_setting (new NM.SettingWireless () {
            ssid = ap.get_ssid ()
        });
        var flags = ap.get_wpa_flags () | ap.get_rsn_flags ();
        string? key_mgmt = null;
        if ((flags & NM.@80211ApSecurityFlags.KEY_MGMT_802_1X) != 0) {
            key_mgmt = "wpa-eap";
            var eap = new NM.Setting8021x ();
            eap.add_eap_method ("ttls");
            eap.phase2_auth = "mschapv2";
            connection.add_setting (eap);
        } else if ((flags & NM.@80211ApSecurityFlags.KEY_MGMT_PSK) != 0) {
            key_mgmt = null; // also covers WPA2/WPA3 mixed networks
        } else if ((flags & NM.@80211ApSecurityFlags.KEY_MGMT_SAE) != 0) {
            key_mgmt = "sae";
        } else if ((flags & (NM.@80211ApSecurityFlags.KEY_MGMT_OWE | NM.@80211ApSecurityFlags.KEY_MGMT_OWE_TM)) != 0) {
            key_mgmt = "owe";
        }
        if (key_mgmt != null) {
            connection.add_setting (new NM.SettingWirelessSecurity () {
                key_mgmt = key_mgmt
            });
        }
        return connection;
    }

    private async void activate (NM.Connection connection, string? ap) {
        try {
            yield client.activate_connection_async (connection, device, ap, null);
        } catch (Error e) {
            message ("wifi: %s", e.message);
        }
    }

    private async void add_and_activate (NM.Connection connection, string? ap) {
        try {
            yield client.add_and_activate_connection_async (connection, device, ap, null);
        } catch (Error e) {
            message ("wifi: %s", e.message);
        }
    }

    private async void disconnect_device () {
        try {
            yield device.disconnect_async (null);
        } catch (Error e) {
            message ("wifi: %s", e.message);
        }
    }
}
