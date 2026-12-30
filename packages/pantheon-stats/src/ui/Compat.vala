/* The few calls that differ between GTK 3 (the panel) and GTK 4 (the app). */
namespace Stats.Compat {
    public void append (Gtk.Box box, Gtk.Widget child) {
#if GTK4
        box.append (child);
#else
        box.add (child);
#endif
    }

    public void add_class (Gtk.Widget widget, string name) {
#if GTK4
        widget.add_css_class (name);
#else
        widget.get_style_context ().add_class (name);
#endif
    }

    /* elementary's accent, which follows the one set in System Settings. */
    public Gdk.RGBA accent_of (Gtk.Widget widget) {
        Gdk.RGBA accent;
        var style = widget.get_style_context ();
        if (!style.lookup_color ("accent_color", out accent) && !style.lookup_color ("theme_selected_bg_color", out accent)) {
            accent = ink_of (widget);
        }
        return accent;
    }

    public Gdk.RGBA ink_of (Gtk.Widget widget) {
#if GTK4
        return widget.get_color ();
#else
        return widget.get_style_context ().get_color (widget.get_state_flags ());
#endif
    }
}

/* A drawing area that draws the same way in both. */
public class Stats.Canvas : Gtk.DrawingArea {
    public delegate void Draw (Paint paint, Cairo.Context cr, int width, int height);
    private Draw draw_content;
    private bool coloured_always;
    private GLib.Settings general = new GLib.Settings (SCHEMA);

    /* coloured: whatever the setting for the top bar says. */
    public Canvas (bool coloured, owned Draw draw_content) {
        this.draw_content = (owned) draw_content;
        coloured_always = coloured;
        general.changed["colours"].connect (queue_draw);
#if GTK4
        set_draw_func ((area, cr, width, height) => {
            render (cr, width, height);
        });
#endif
    }

#if !GTK4
    public override bool draw (Cairo.Context cr) {
        render (cr, get_allocated_width (), get_allocated_height ());
        return Gdk.EVENT_PROPAGATE;
    }
#endif

    private void render (Cairo.Context cr, int width, int height) {
        var paint = new Paint (cr, get_pango_context (), Compat.ink_of (this), Compat.accent_of (this),
            coloured_always || general.get_boolean ("colours"));
        draw_content (paint, cr, width, height);
    }
}

/* The chosen widgets of one module, as the top bar shows them. */
public class Stats.BarWidgets : Gtk.Box {
    public Monitor monitor { get; construct; }
    /* Only this one, for choosing in the app; otherwise those in the settings. */
    public string? only { get; construct; }

    private Canvas canvas;
    private Gtk.Image icon;

    public BarWidgets (Monitor monitor, string? only = null) {
        Object (monitor: monitor, only: only, orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER);
    }

    construct {
        icon = new Gtk.Image () {
            icon_name = monitor.module.icon,
            pixel_size = 24
        };
        canvas = new Canvas (false, (paint, cr, width, height) => {
            cr.translate (0, (height - Paint.HEIGHT) / 2);
            paint.widgets (monitor.module, chosen (), monitor.last, monitor.main_history, monitor.second_history, parts ());
        });
        canvas.height_request = Paint.HEIGHT;
        Compat.append (this, icon);
        Compat.append (this, canvas);
#if !GTK4
        icon.no_show_all = true;
        canvas.no_show_all = true;
        style_updated.connect (resize);
#endif
        monitor.settings.changed["widgets"].connect (resize);
        monitor.updated.connect (resize);
        resize ();
    }

    private int parts () {
        return monitor.last != null && monitor.last.parts.length > 0 ? monitor.last.parts.length : (int) get_num_processors ();
    }

    /* Without one the module would be on and impossible to find. */
    public string[] chosen () {
        if (only != null) {
            return {only};
        }
        string[] found = {};
        foreach (unowned var widget in monitor.settings.get_strv ("widgets")) {
            if (widget in monitor.module.widgets) {
                found += widget;
            }
        }
        return found.length > 0 ? found : new string[] {"icon"};
    }

    public bool needs_readings () {
        var widgets = chosen ();
        return widgets.length > 1 || widgets[0] != "icon";
    }

    private void resize () {
        var widgets = chosen ();
        icon.visible = "icon" in widgets;
        var width = (int) Math.ceil (Paint.total_width (get_pango_context (), monitor.module, widgets, parts ()));
        canvas.visible = width > 0;
        canvas.width_request = width;
        canvas.queue_draw ();
    }
}
