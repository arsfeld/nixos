/*
 * "Applications" at the left of Wingpanel, opening the launcher instead of
 * elementary's applications menu. It has the same code name, which puts it in
 * the same place. The stock menu is still loaded, only hidden, so
 * `io.elementary.wingpanel --toggle-indicator=app-launcher` still opens it.
 */
public class PantheonSearch.Indicator : Wingpanel.Indicator {
    private Gtk.EventBox? display_widget = null;

    public Indicator () {
        Object (code_name: Wingpanel.Indicator.APP_LAUNCHER);
    }

    construct {
        visible = true;
        var manager = Wingpanel.IndicatorManager.get_default ();
        manager.indicator_added.connect (hide_stock);
        foreach (var indicator in manager.get_indicators ()) {
            hide_stock (indicator);
        }
    }

    /* Hidden rather than removed: it is back as soon as this package is gone. */
    private void hide_stock (Wingpanel.Indicator indicator) {
        if (indicator == this || indicator.code_name != Wingpanel.Indicator.APP_LAUNCHER) {
            return;
        }
        // It shows itself whenever the panel asks for its widget.
        indicator.notify["visible"].connect (() => {
            if (indicator.visible) {
                indicator.visible = false;
            }
        });
        indicator.visible = false;
        message ("Search: hid the applications menu");
    }

    public override Gtk.Widget get_display_widget () {
        if (display_widget == null) {
            var box = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 0);
            box.add (new Gtk.Image.from_icon_name ("system-search-symbolic", Gtk.IconSize.MENU));
            box.add (new Gtk.Label ("Applications") { vexpand = true });
            display_widget = new Gtk.EventBox () {
                child = box, visible_window = false, tooltip_text = "Search apps, files and the clipboard"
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
