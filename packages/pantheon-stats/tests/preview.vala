/* preview DIR MODULE: the plugins in DIR as Wingpanel shows them, with the popover of MODULE open. */
[CCode (has_target = false)]
delegate Wingpanel.Indicator? GetIndicator (Module module, Wingpanel.IndicatorManager.ServerType type);

int main (string[] args) {
    Gtk.init (ref args);
    Gtk.Settings.get_default ().gtk_icon_theme_name = "elementary";
    // In memory, so every run starts from the defaults. PREVIEW_WIDGETS=processor:ring,bars;network:history
    foreach (unowned var choice in (Environment.get_variable ("PREVIEW_WIDGETS") ?? "").split (";")) {
        var parts = choice.split (":");
        if (parts.length == 2) {
            new Settings ("io.github.arsfeld.stats." + parts[0]).set_strv ("widgets", parts[1].split (","));
        }
    }
    new Settings ("io.github.arsfeld.stats").set_boolean ("colours", Environment.get_variable ("PREVIEW_COLOURS") != null);

    var bar = new Gtk.Box (Gtk.Orientation.HORIZONTAL, 12) {
        halign = Gtk.Align.CENTER,
        valign = Gtk.Align.START,
        margin_top = 3
    };
    Wingpanel.Indicator? opened = null;
    foreach (unowned var name in new string[] {"processor", "memory", "network"}) {
        var module = Module.open (Path.build_filename (args[1], "libstats-" + name + ".so"), ModuleFlags.LAZY);
        if (module == null) {
            error ("%s", Module.error ());
        }
        module.make_resident ();
        void* symbol;
        if (!module.symbol ("get_indicator", out symbol)) {
            error ("%s", Module.error ());
        }
        var indicator = ((GetIndicator) symbol) (module, Wingpanel.IndicatorManager.ServerType.SESSION);
        bar.add (indicator.get_display_widget ());
        indicator.ref ();
        if (name == args[2]) {
            opened = indicator;
        }
    }
    var window = new Gtk.Window () {
        default_width = 420,
        default_height = 560,
        child = bar,
        decorated = false
    };
    window.show_all ();
    Timeout.add (1000, () => {
        // As Wingpanel's own popover.
        var popover = new Gtk.Popover (opened.get_display_widget ()) {
            width_request = 256,
            modal = false,
            position = Gtk.PositionType.BOTTOM,
            child = opened.get_widget ()
        };
        // One line in the log per width: more than one means the popover jumps about.
        var width = 0;
        popover.size_allocate.connect ((allocation) => {
            if (allocation.width != width) {
                width = allocation.width;
                message ("popover width %d", width);
            }
        });
        popover.popup ();
        popover.show_all ();
        opened.opened ();
        return Source.REMOVE;
    });
    Gtk.main ();
    return 0;
}
