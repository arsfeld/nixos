/*
 * "Search" at the left of Wingpanel, opening the launcher. It has the code name
 * of elementary's Applications menu, which it replaces: that puts it in the
 * same place. The NixOS module leaves the stock menu out of the panel.
 */
public class PantheonSearch.Indicator : Wingpanel.Indicator {
    private Gtk.EventBox? display_widget = null;

    public Indicator () {
        Object (code_name: Wingpanel.Indicator.APP_LAUNCHER);
    }

    construct {
        visible = true;
    }

    public override Gtk.Widget get_display_widget () {
        if (display_widget == null) {
            var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
            box.add (new Gtk.Image.from_icon_name ("system-search-symbolic", Gtk.IconSize.MENU));
            box.add (new Gtk.Label ("Search") { vexpand = true });
            display_widget = new Gtk.EventBox () {
                child = box, visible_window = false, tooltip_text = "Apps, files and the clipboard"
            };
            display_widget.show_all ();
            // Handled here, the press never reaches the panel, which would open an empty popover for it.
            display_widget.button_press_event.connect ((event) => {
                if (event.button == Gdk.BUTTON_PRIMARY) {
                    activate ("toggle");
                    return Gdk.EVENT_STOP;
                }
                return Gdk.EVENT_PROPAGATE;
            });
        }
        return display_widget;
    }

    /* No popover: the launcher is its own window. */
    public override Gtk.Widget? get_widget () {
        return null;
    }

    /* Something else opened the "popover": `wingpanel --toggle-indicator=app-launcher`, or sliding along the open menus. */
    public override void opened () {
        Idle.add (() => {
            close ();
            activate ("show");
            return Source.REMOVE;
        });
    }

    public override void closed () { }

    private void activate (string action) {
        var parameter = new VariantBuilder (new VariantType ("av"));
        parameter.add ("v", new Variant.string ("all"));
        Bus.get.begin (BusType.SESSION, null, (obj, res) => {
            try {
                Bus.get.end (res).call.begin (
                    "io.github.arsfeld.search", "/io/github/arsfeld/search", "org.gtk.Actions", "Activate",
                    new Variant ("(sava{sv})", action, parameter, new VariantBuilder (VariantType.VARDICT)),
                    null, DBusCallFlags.NONE, -1, null, (obj, res) => {
                        try {
                            ((DBusConnection) obj).call.end (res);
                        } catch (Error e) {
                            warning ("Search: %s", e.message);
                        }
                    });
            } catch (Error e) {
                warning ("Search: %s", e.message);
            }
        });
    }
}

public Wingpanel.Indicator? get_indicator (Module module, Wingpanel.IndicatorManager.ServerType server_type) {
    // Nothing to launch on the login screen.
    if (server_type != Wingpanel.IndicatorManager.ServerType.SESSION) {
        return null;
    }
    return new PantheonSearch.Indicator ();
}
