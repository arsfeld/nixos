public class ControlCenter.BluetoothDevice : Object {
    public string path { get; set; }
    public string name { get; set; }
    public string icon { get; set; }
    public bool connected { get; set; }
    /* -1 when the device does not report one. */
    public int battery { get; set; default = -1; }
}

/* BlueZ: the adapters' power and the paired devices. */
public class ControlCenter.Bluetooth : Object {
    public signal void changed ();

    private const string ADAPTER_IFACE = "org.bluez.Adapter1";
    private const string DEVICE_IFACE = "org.bluez.Device1";
    private const string BATTERY_IFACE = "org.bluez.Battery1";

    private DBusObjectManagerClient? manager = null;
    // elementary's own switch, restored at login: elementary OS 8's Bluetooth
    // daemon keeps it under this name, the newer indicator under the other.
    private string switch_schema = "io.elementary.desktop.bluetooth";
    private string switch_key = "enabled";
    private Settings? settings;
    // Device paths with a connection being made or dropped, and those where it failed.
    private GenericSet<string> busy = new GenericSet<string> (str_hash, str_equal);
    private GenericSet<string> failed = new GenericSet<string> (str_hash, str_equal);

    construct {
        if (!has_setting (switch_schema, switch_key)) {
            switch_schema = "io.elementary.desktop.wingpanel.bluetooth";
            switch_key = "bluetooth-enabled";
        }
        settings = find_settings (switch_schema, switch_key);
        start.begin ();
    }

    private async void start () {
        try {
            manager = yield new DBusObjectManagerClient.for_bus (BusType.SYSTEM, DBusObjectManagerClientFlags.DO_NOT_AUTO_START,
                "org.bluez", "/", (manager, path, iface) => iface == null ? typeof (DBusObjectProxy) : typeof (DBusProxy), null);
        } catch (Error e) {
            message ("bluetooth: %s", e.message);
            return;
        }
        manager.object_added.connect (() => changed ());
        manager.object_removed.connect (() => changed ());
        manager.interface_added.connect (() => changed ());
        manager.interface_removed.connect (() => changed ());
        manager.interface_proxy_properties_changed.connect ((object, proxy) => {
            // Everything else, RSSI above all, changes constantly while devices are around.
            if (proxy.g_interface_name == ADAPTER_IFACE || proxy.g_interface_name == DEVICE_IFACE || proxy.g_interface_name == BATTERY_IFACE) {
                changed ();
            }
        });
        changed ();
    }

    private GenericArray<DBusProxy> proxies (string iface) {
        var found = new GenericArray<DBusProxy> ();
        if (manager != null) {
            foreach (var object in manager.get_objects ()) {
                var proxy = object.get_interface (iface) as DBusProxy;
                if (proxy != null) {
                    found.add (proxy);
                }
            }
        }
        return found;
    }

    private static Variant? property (DBusProxy proxy, string name, VariantType type) {
        var value = proxy.get_cached_property (name);
        return value != null && value.is_of_type (type) ? value : null;
    }

    private static bool flag (DBusProxy proxy, string name) {
        var value = property (proxy, name, VariantType.BOOLEAN);
        return value != null && value.get_boolean ();
    }

    public bool available {
        get { return proxies (ADAPTER_IFACE).length > 0; }
    }

    public bool powered {
        get {
            foreach (var adapter in proxies (ADAPTER_IFACE)) {
                if (flag (adapter, "Powered")) {
                    return true;
                }
            }
            return false;
        }
    }

    public void toggle () {
        var on = !powered;
        if (settings != null) {
            settings.set_boolean (switch_key, on);
        }
        foreach (var adapter in proxies (ADAPTER_IFACE)) {
            call.begin (adapter, "org.freedesktop.DBus.Properties.Set",
                new Variant ("(ssv)", ADAPTER_IFACE, "Powered", new Variant.boolean (on)));
        }
    }

    /* Paired devices, connected ones first. */
    public GenericArray<BluetoothDevice> devices () {
        var found = new GenericArray<BluetoothDevice> ();
        foreach (var proxy in proxies (DEVICE_IFACE)) {
            if (!flag (proxy, "Paired")) {
                continue;
            }
            var alias = property (proxy, "Alias", VariantType.STRING);
            var icon = property (proxy, "Icon", VariantType.STRING);
            var device = new BluetoothDevice () {
                path = proxy.g_object_path,
                name = alias != null ? alias.get_string () : "Unknown device",
                icon = (icon != null ? icon.get_string () : "bluetooth") + "-symbolic",
                connected = flag (proxy, "Connected")
            };
            var battery = manager.get_interface (proxy.g_object_path, BATTERY_IFACE) as DBusProxy;
            var level = battery == null ? null : property (battery, "Percentage", VariantType.BYTE);
            if (level != null) {
                device.battery = level.get_byte ();
            }
            found.add (device);
        }
        found.sort ((a, b) => a.connected != b.connected ? (a.connected ? -1 : 1) : a.name.collate (b.name));
        return found;
    }

    public bool is_busy (string path) {
        return path in busy;
    }

    public bool has_failed (string path) {
        return path in failed;
    }

    public void forget_failures () {
        failed.remove_all ();
    }

    public async void toggle_device (string path) {
        var proxy = manager == null ? null : manager.get_interface (path, DEVICE_IFACE) as DBusProxy;
        if (proxy == null || path in busy) {
            return;
        }
        busy.add (path);
        failed.remove (path);
        changed ();
        var done = yield call (proxy, flag (proxy, "Connected") ? "Disconnect" : "Connect", null);
        busy.remove (path);
        if (!done) {
            failed.add (path);
        }
        changed ();
    }

    private async bool call (DBusProxy proxy, string method, Variant? parameters) {
        try {
            yield proxy.call (method, parameters, DBusCallFlags.NONE, 60000, null);
            return true;
        } catch (Error e) {
            message ("bluetooth: %s", e.message);
            return false;
        }
    }
}
