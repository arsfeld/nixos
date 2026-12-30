/*
 * One D-Bus interface whose service may be absent, or come and go: every
 * property reads as null until there is one. Nothing here can throw or block,
 * since this code runs inside the panel.
 */
public class ControlCenter.Remote : Object {
    public BusType bus { get; construct; }
    public string name { get; construct; }
    public string path { get; construct; }
    public string iface { get; construct; }

    public signal void changed ();
    public signal void emitted (string signal_name, Variant parameters);

    private DBusProxy? proxy = null;

    public Remote (BusType bus, string name, string path, string iface) {
        Object (bus: bus, name: name, path: path, iface: iface);
    }

    /* flags: DO_NOT_AUTO_START for a service that must not be launched just to be looked at. */
    public async void start (DBusProxyFlags flags = DBusProxyFlags.NONE) {
        try {
            proxy = yield new DBusProxy.for_bus (bus, flags | DBusProxyFlags.GET_INVALIDATED_PROPERTIES, null, name, path, iface);
        } catch (Error e) {
            message ("%s: %s", iface, e.message);
            return;
        }
        proxy.g_properties_changed.connect (() => changed ());
        proxy.g_signal.connect ((sender, signal_name, parameters) => emitted (signal_name, parameters));
        proxy.notify["g-name-owner"].connect (() => changed ());
        changed ();
    }

    /* Null when the service is not running, has no such property, or it has another type. */
    public Variant? get_value (string property, VariantType type) {
        if (proxy == null || proxy.g_name_owner == null) {
            return null;
        }
        var value = proxy.get_cached_property (property);
        return value != null && value.is_of_type (type) ? value : null;
    }

    public string get_text (string property) {
        var value = get_value (property, VariantType.STRING);
        return value == null ? "" : value.get_string ();
    }

    public bool get_flag (string property) {
        var value = get_value (property, VariantType.BOOLEAN);
        return value != null && value.get_boolean ();
    }

    public async bool set_value (string property, Variant value) {
        return (yield invoke (DBUS_PROPERTIES, "Set", new Variant ("(ssv)", iface, property, value))) != null;
    }

    public async Variant? call (string method, Variant? parameters = null) {
        return yield invoke (iface, method, parameters);
    }

    private const string DBUS_PROPERTIES = "org.freedesktop.DBus.Properties";

    private async Variant? invoke (string on, string method, Variant? parameters) {
        if (proxy == null) {
            return null;
        }
        try {
            // No timeout: polkit may be asking the user.
            return yield proxy.g_connection.call (name, path, on, method, parameters, null, DBusCallFlags.NONE, int.MAX);
        } catch (Error e) {
            message ("%s.%s: %s", iface, method, e.message);
            return null;
        }
    }
}

namespace ControlCenter {
    /*
     * Settings for a schema that may be missing, or lack the key: GLib aborts
     * on either, and here that would take the panel down.
     */
    public Settings? find_settings (string schema_id, string key) {
        if (!has_setting (schema_id, key)) {
            message ("no setting %s %s", schema_id, key);
            return null;
        }
        return new Settings (schema_id);
    }

    public bool has_setting (string schema_id, string key) {
        var source = SettingsSchemaSource.get_default ();
        var schema = source == null ? null : source.lookup (schema_id, true);
        return schema != null && schema.has_key (key);
    }
}
