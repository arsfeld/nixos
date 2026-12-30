/* What Gala says about windows, over its DesktopIntegration interface. */
namespace PantheonSearch.Desktop {
    private const string NAME = "org.pantheon.gala";
    private const string PATH = "/org/pantheon/gala/DesktopInterface";
    private const string INTERFACE = "org.pantheon.gala.DesktopIntegration";

    public class Window : Object {
        public uint64 id;
        /** Its app's desktop id, such as "io.elementary.files.desktop". */
        public string app = "";
        public string title = "";
        public bool focused = false;
    }

    public async GenericArray<Window> windows () {
        var windows = new GenericArray<Window> ();
        try {
            var bus = yield Bus.get (BusType.SESSION);
            var reply = yield bus.call (
                NAME, PATH, INTERFACE, "GetWindows", null, new VariantType ("(a(ta{sv}))"), DBusCallFlags.NO_AUTO_START, 1000);
            var list = reply.get_child_value (0);
            for (size_t i = 0; i < list.n_children (); i++) {
                var properties = new VariantDict (list.get_child_value (i).get_child_value (1));
                var window = new Window () { id = list.get_child_value (i).get_child_value (0).get_uint64 () };
                properties.lookup ("app-id", "s", out window.app);
                properties.lookup ("title", "s", out window.title);
                properties.lookup ("has-focus", "b", out window.focused);
                window.app = window.app ?? "";
                window.title = window.title ?? "";
                windows.add (window);
            }
        } catch (Error e) {
            debug ("Gala's windows: %s", e.message);
        }
        return windows;
    }

    public async Window? focused_window () {
        foreach (var window in yield windows ()) {
            if (window.focused) {
                return window;
            }
        }
        return null;
    }

    public void focus (uint64 id) {
        call.begin (BusType.SESSION, NAME, PATH, INTERFACE, "FocusWindow", new Variant ("(t)", id));
    }

    /** A D-Bus call whose answer does not matter; a failure is logged. */
    public async void call (BusType type, string name, string path, string iface, string method, Variant? parameters) {
        try {
            var bus = yield Bus.get (type);
            yield bus.call (name, path, iface, method, parameters, null, DBusCallFlags.NONE, -1);
        } catch (Error e) {
            warning ("%s.%s: %s", iface, method, e.message);
        }
    }
}
