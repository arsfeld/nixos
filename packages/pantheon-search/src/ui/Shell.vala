/*
 * What makes the window a part of the desktop instead of an app: Gala centres
 * it on every workspace, gives it the keyboard and
 * blurs what is behind it. On Wayland through elementary's shell protocol, on
 * X11 through the same requests in a window property.
 */
public class PantheonSearch.ShellSurface : Object {
    private static Pantheon.Desktop.Shell? shell = null;
    private static Wl.RegistryListener listener;

    private Gdk.Surface surface;
    private Pantheon.Desktop.ExtendedBehavior? behavior = null;
    /* Gala offers blur to panels only. Asking for the object does not make the window a panel; anchoring it would. */
    private Pantheon.Desktop.Panel? blur = null;

    public ShellSurface (Gdk.Surface surface) {
        this.surface = surface;
    }

    /**
     * Right after the window is presented. Each time it is shown Gala has a new window that knows none of this, but
     * the surface under it stays the same, and the shell objects can be had once per surface.
     */
    public void attach () {
        if (surface is Gdk.Wayland.Surface) {
            if (shell == null) {
                bind ();
            }
            if (shell == null) {
                return;
            }
            if (behavior == null) {
                unowned var wl_surface = ((Gdk.Wayland.Surface) surface).get_wl_surface ();
                behavior = shell.get_extended_behavior (wl_surface);
                blur = shell.get_panel (wl_surface);
            }
            behavior.make_centered ();
        }
    }

    /** Before the window is hidden: Gala does not forget the blur of a window that is gone, and may mistake a new one for it. */
    public void detach () {
        if (blur != null) {
            blur.remove_blur ();
        }
    }

    public void focus () {
        if (behavior != null) {
            behavior.focus ();
        }
    }

    /** Blur and take clicks only where the card is: the window around it is empty space for its shadow. */
    public void set_card (Gdk.Rectangle card, int width, int height, int radius) {
        surface.set_input_region (new Cairo.Region.rectangle ({card.x, card.y, card.width, card.height}));
        int right = width - card.x - card.width;
        int bottom = height - card.y - card.height;
        if (blur != null) {
            blur.add_blur (card.x, right, card.y, bottom, radius);
        } else if (surface is Gdk.X11.Surface) {
            unowned var xdisplay = ((Gdk.X11.Display) surface.display).get_xdisplay ();
            var hints = "centered=1:blur=%d,%d,%d,%d,%d".printf (card.x, right, card.y, bottom, radius);
            xdisplay.change_property (
                ((Gdk.X11.Surface) surface).get_xid (), xdisplay.intern_atom ("_MUTTER_HINTS", false),
                X.XA_STRING, 8, 0, (uchar[]) hints, hints.length);
        }
    }

    private static void bind () {
        unowned var display = ((Gdk.Wayland.Display) Gdk.Display.get_default ()).get_wl_display ();
        var registry = display.get_registry ();
        listener.global = on_global;
        registry.add_listener (listener, null);
        display.roundtrip ();
        if (shell == null) {
            warning ("Not running under Gala: an ordinary window");
        }
    }

    private static void on_global (void* data, Wl.Registry registry, uint32 name, string iface, uint32 version) {
        if (iface == "io_elementary_pantheon_shell_v1") {
            shell = registry.bind<Pantheon.Desktop.Shell> (name, ref Pantheon.Desktop.Shell.iface, uint32.min (version, 1));
        }
    }
}
