/* preview INDICATOR.so: loads it as Wingpanel does and opens its popover on a plain window. */
[CCode (has_target = false)]
delegate Wingpanel.Indicator GetIndicator (Module module, Wingpanel.IndicatorManager.ServerType type);

int main (string[] args) {
    Gtk.init (ref args);
    Gtk.Settings.get_default ().gtk_icon_theme_name = "elementary";
    var module = Module.open (args[1], ModuleFlags.LAZY);
    if (module == null) {
        error ("%s", Module.error ());
    }
    module.make_resident ();
    void* symbol;
    if (!module.symbol ("get_indicator", out symbol)) {
        error ("%s", Module.error ());
    }
    var indicator = ((GetIndicator) symbol) (module, Wingpanel.IndicatorManager.ServerType.SESSION);
    var button = indicator.get_display_widget ();
    button.halign = Gtk.Align.CENTER;
    button.valign = Gtk.Align.START;
    var window = new Gtk.Window () {
        default_width = 460,
        default_height = 900,
        child = button,
        decorated = false
    };
    window.show_all ();

    // Once UPower has answered, as when someone clicks the icon.
    Timeout.add (1000, () => {
        // As Wingpanel's own popover.
        var popover = new Gtk.Popover (button) {
            width_request = 256,
            modal = false,
            position = Gtk.PositionType.BOTTOM,
            child = indicator.get_widget ()
        };
        popover.popup ();
        popover.show_all ();
        indicator.opened ();
        return Source.REMOVE;
    });
    Gtk.main ();
    return 0;
}
