/*
 * Control Center in Wingpanel: one popover for the switches and sliders that
 * are otherwise spread over a row of indicators, like macOS' Control Center
 * or GNOME's Quick Settings.
 *
 * It takes the code name "session", which no indicator uses since elementary
 * replaced that one: Wingpanel orders by a fixed list of names, puts unknown
 * ones leftmost, and this is the name it puts last, in the corner.
 */
public class ControlCenter.Indicator : Wingpanel.Indicator {
    private Gtk.Image? icon = null;
    private View? view = null;

    public Indicator () {
        Object (code_name: Wingpanel.Indicator.SESSION);
    }

    construct {
        Gtk.IconTheme.get_default ().add_resource_path ("/io/elementary/wingpanel/control-center/icons");
        visible = true;

        var manager = Wingpanel.IndicatorManager.get_default ();
        manager.indicator_added.connect (hide_stock);
        foreach (var indicator in manager.get_indicators ()) {
            hide_stock (indicator);
        }
    }

    /*
     * This one replaces elementary's Quick Settings. That plugin also owns the
     * log-out and shut-down dialogs, so it stays loaded and only its icon goes.
     */
    private void hide_stock (Wingpanel.Indicator indicator) {
        if (indicator.code_name == Wingpanel.Indicator.QUICKSETTINGS) {
            indicator.visible = false;
            message ("Control Center: hid Quick Settings");
        }
    }

    public override Gtk.Widget get_display_widget () {
        if (icon == null) {
            icon = new Gtk.Image () {
                // Quick Settings' own icon, at its size.
                icon_name = "control-center-symbolic",
                pixel_size = 24,
                tooltip_text = "Control Center"
            };
            // The services take a moment to answer: ask before the first click, once the panel is up.
            Timeout.add_seconds (2, () => {
                get_widget ();
                return Source.REMOVE;
            });
        }
        return icon;
    }

    public override Gtk.Widget? get_widget () {
        if (view == null) {
            view = new View ();
            view.dismissed.connect (() => close ());
            message ("Control Center: ready");
        }
        return view;
    }

    public override void opened () {
        message ("Control Center: opened");
        view.opened ();
    }

    public override void closed () {
        view.reset ();
    }
}

public Wingpanel.Indicator? get_indicator (Module module, Wingpanel.IndicatorManager.ServerType server_type) {
    // The login screen has no session to control.
    if (server_type != Wingpanel.IndicatorManager.ServerType.SESSION) {
        return null;
    }
    return new ControlCenter.Indicator ();
}
