/* Starts apps and opens files. */
[DBus (name = "net.hadess.SwitcherooControl")]
private interface PantheonSearch.Switcheroo : Object {
    [DBus (name = "HasDualGpu")]
    public abstract bool has_dual_gpu { owned get; }
    [DBus (name = "GPUs")]
    public abstract HashTable<string, Variant>[] gpus { owned get; }
}

public class PantheonSearch.Launcher : Object {
    private static Switcheroo? switcheroo = null;

    public static void init () {
        Bus.get_proxy.begin<Switcheroo> (
            BusType.SYSTEM, "net.hadess.SwitcherooControl", "/net/hadess/SwitcherooControl", DBusProxyFlags.NONE, null,
            (obj, res) => {
                try {
                    switcheroo = Bus.get_proxy.end<Switcheroo> (res);
                } catch (Error e) {
                    debug ("switcheroo-control: %s", e.message);
                }
            });
    }

    public static bool dual_gpu {
        get { return switcheroo != null && ((DBusProxy) switcheroo).get_name_owner () != null && switcheroo.has_dual_gpu; }
    }

    private static Gdk.AppLaunchContext context () {
        var context = Gdk.Display.get_default ().get_app_launch_context ();
        context.launched.connect ((info, data) => {
            int32 pid = 0;
            if (data.lookup ("pid", "i", out pid) && pid > 0) {
                own_scope.begin (info == null ? "app" : (info.get_id () ?? "app"), pid);
            }
        });
        return context;
    }

    /*
     * A systemd scope of its own for each app, as GNOME does, so that stopping
     * this service does not stop what it started.
     */
    private static async void own_scope (string id, int pid) {
        var name = id.has_suffix (".desktop") ? id.substring (0, id.length - 8) : id;
        var escaped = new StringBuilder ();
        foreach (uint8 c in name.data) {
            escaped.append (((char) c).isalnum () || c == '.' || c == '_' ? "%c".printf (c) : "\\x%02x".printf (c));
        }
        var pids = new VariantBuilder (new VariantType ("au"));
        pids.add ("u", (uint32) pid);
        var properties = new VariantBuilder (new VariantType ("a(sv)"));
        properties.add ("(sv)", "PIDs", pids.end ());
        properties.add ("(sv)", "CollectMode", new Variant.string ("inactive-or-failed"));
        yield Desktop.call (
            BusType.SESSION, "org.freedesktop.systemd1", "/org/freedesktop/systemd1", "org.freedesktop.systemd1.Manager",
            "StartTransientUnit",
            new Variant ("(ssa(sv)a(sa(sv)))", "app-search-%s-%d.scope".printf (escaped.str, pid), "fail", properties,
                new VariantBuilder (new VariantType ("a(sa(sv))"))));
    }

    /** Bring the app's window forward, or start it; `fresh` always starts it. */
    public static async void open_app (DesktopAppInfo app, bool fresh) {
        if (!fresh) {
            foreach (var window in yield Desktop.windows ()) {
                if (window.app == app.get_id ()) {
                    Desktop.focus (window.id);
                    return;
                }
            }
        }
        start (app, app.get_boolean ("PrefersNonDefaultGPU"));
    }

    public static void start (DesktopAppInfo app, bool discrete_gpu) {
        var launch = context ();
        if (discrete_gpu && dual_gpu) {
            foreach (var gpu in switcheroo.gpus) {
                if (!gpu["Default"].get_boolean ()) {
                    var environment = gpu["Environment"].get_strv ();
                    for (int i = 0; i + 1 < environment.length; i += 2) {
                        launch.setenv (environment[i], environment[i + 1]);
                    }
                    break;
                }
            }
        }
        try {
            app.launch (null, launch);
        } catch (Error e) {
            failed (app.get_display_name (), e);
        }
    }

    public static void action (DesktopAppInfo app, string name) {
        app.launch_action (name, context ());
    }

    public static void open_uri (string uri) {
        AppInfo.launch_default_for_uri_async.begin (uri, context (), null, (obj, res) => {
            try {
                AppInfo.launch_default_for_uri_async.end (res);
            } catch (Error e) {
                failed (uri, e);
            }
        });
    }

    public static void show_in_files (string uri) {
        Desktop.call.begin (
            BusType.SESSION, "org.freedesktop.FileManager1", "/org/freedesktop/FileManager1", "org.freedesktop.FileManager1",
            "ShowItems", new Variant ("(ass)", strv ({uri}), ""));
    }

    private static VariantBuilder strv (string[] values) {
        var builder = new VariantBuilder (VariantType.STRING_ARRAY);
        foreach (unowned var value in values) {
            builder.add ("s", value);
        }
        return builder;
    }

    private static void failed (string what, Error e) {
        warning ("%s: %s", what, e.message);
        var notification = new Notification ("Could not open %s".printf (what));
        notification.set_body (e.message);
        GLib.Application.get_default ().send_notification (null, notification);
    }
}
