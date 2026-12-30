/*
 * Shows the panel in a popover on a plain window: preview [page]. Made for
 * looking at it, and driving it, against simulated services
 * (tests/mock-services.py), without a Wingpanel.
 */
int main (string[] args) {
    Gtk.init (ref args);
    Gtk.Settings.get_default ().gtk_icon_theme_name = "elementary";
    Gtk.IconTheme.get_default ().add_resource_path ("/io/elementary/wingpanel/control-center/icons");
    if (Environment.get_variable ("PREVIEW_DARK") != null) {
        Gtk.Settings.get_default ().gtk_application_prefer_dark_theme = true;
    }
    var anchor = new Gtk.Label ("Control Center") {
        halign = Gtk.Align.CENTER,
        valign = Gtk.Align.START
    };
    var window = new Gtk.Window () {
        default_width = 460,
        default_height = 800,
        child = anchor,
        decorated = false
    };
    window.destroy.connect (Gtk.main_quit);
    window.show_all ();

    var view = new ControlCenter.View ();
    // As Wingpanel's own popover.
    var popover = new Gtk.Popover (anchor) {
        width_request = 256,
        modal = false,
        position = Gtk.PositionType.BOTTOM,
        child = view
    };
    view.dismissed.connect (() => print ("dismissed\n"));
    popover.popup ();
    popover.show_all ();
    view.opened ();
    if (args.length > 1) {
        Timeout.add (1200, () => {
            view.show_page (args[1]);
            return Source.REMOVE;
        });
    }
    Gtk.main ();
    return 0;
}
