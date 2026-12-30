/*
 * Draws the top bar's widgets and the charts, with Cairo and Pango only, so
 * the panel (GTK 3) and the app (GTK 4) show exactly the same.
 */
public class Stats.Paint : Object {
    /* As tall as elementary's own icons in the panel. */
    public const int HEIGHT = 24;
    private const double GAP = 6;
    private const int CHART_WIDTH = 36;
    private const int MAX_BARS = 16;
    /* A chart of speeds is never scaled up further than this, or noise fills it. */
    private const double QUIET = 100000;

    public Gdk.RGBA ink;
    public Gdk.RGBA accent;
    /* Orange and red as a share fills up, and charts in the accent colour. */
    public bool coloured = false;

    private Cairo.Context cr;
    private Pango.Context text_context;

    public Paint (Cairo.Context cr, Pango.Context text_context, Gdk.RGBA ink, Gdk.RGBA accent, bool coloured) {
        this.cr = cr;
        this.text_context = text_context;
        this.ink = ink;
        this.accent = accent;
        this.coloured = coloured;
    }

    /* Fixed for a widget, whatever it shows, or its neighbours in the panel would shift. */
    public static double width_of (Pango.Context text_context, Module module, string widget, int parts) {
        double width, height;
        switch (widget) {
            case "value":
                measure (layout_of (text_context, "100%", 1, true), out width, out height);
                return width;
            case "label":
                measure (layout_of (text_context, "100%", 0.9, true), out width, out height);
                return width;
            case "speed":
                measure (layout_of (text_context, "↓ 9.9 MB/s", 0.75, true), out width, out height);
                return width;
            case "history":
                return CHART_WIDTH;
            case "bars":
                return bars_of (parts) * 4 - 1;
            case "ring":
                return 16;
            default:
                return 0;
        }
    }

    public static double total_width (Pango.Context text_context, Module module, string[] widgets, int parts) {
        double total = 0;
        foreach (unowned var widget in widgets) {
            var width = width_of (text_context, module, widget, parts);
            if (width > 0) {
                total += width + (total > 0 ? GAP : 0);
            }
        }
        return total;
    }

    public void widgets (Module module, string[] widgets, Sample? sample, double[] main, double[] second, int parts) {
        double x = 0;
        foreach (unowned var widget in widgets) {
            var width = width_of (text_context, module, widget, parts);
            if (width > 0) {
                this.widget (module, widget, sample, main, second, x, width);
                x += width + GAP;
            }
        }
    }

    private void widget (Module module, string widget, Sample? sample, double[] main, double[] second, double x, double width) {
        var known = sample != null && sample.main >= 0;
        switch (widget) {
            case "value":
                colour (known ? shade (sample.main) : ink, 1);
                put (known ? format_share (sample.main) : "–", 1, x, width, HEIGHT / 2.0, 1);
                break;
            case "label":
                colour (ink, 0.75);
                put (module.tag, 0.6, x, width, 6, 0.5);
                colour (known ? shade (sample.main) : ink, 1);
                put (known ? format_share (sample.main) : "–", 0.9, x, width, 16, 0.5);
                break;
            case "speed":
                speed ("↑", known ? sample.second : -1, x, width, 7);
                speed ("↓", known ? sample.main : -1, x, width, 17);
                break;
            case "history":
                colour (ink, 0.12);
                rounded (x, 3, width, HEIGHT - 6, 3);
                cr.fill ();
                cr.save ();
                rounded (x, 3, width, HEIGHT - 6, 3);
                cr.clip ();
                chart (module, main, second, x, 3, width, HEIGHT - 6);
                cr.restore ();
                break;
            case "bars":
                bars (sample == null ? new double[0] : sample.parts, x, width);
                break;
            case "ring":
                ring (known ? sample.main : 0, x + width / 2, HEIGHT / 2.0, width / 2 - 1.5);
                break;
        }
    }

    private void speed (string arrow, double rate, double x, double width, double middle) {
        colour (ink, 0.75);
        put (arrow, 0.75, x, width, middle, 0);
        colour (ink, 1);
        put (rate < 0 ? "–" : format_rate (rate), 0.75, x, width, middle, 1);
    }

    private static int bars_of (int parts) {
        return parts <= MAX_BARS ? int.max (parts, 1) : MAX_BARS;
    }

    private void bars (double[] parts, double x, double width) {
        var count = bars_of (parts.length);
        for (var i = 0; i < count; i++) {
            // More cores than bars: each stands for the busiest of a few.
            var share = 0.0;
            for (var part = i * parts.length / count; part < (i + 1) * parts.length / count; part++) {
                share = double.max (share, parts[part]);
            }
            colour (ink, 0.2);
            cr.rectangle (x + i * 4, 4, 3, HEIGHT - 8);
            cr.fill ();
            var bar = share * (HEIGHT - 8);
            colour (shade (share), 1);
            cr.rectangle (x + i * 4, HEIGHT - 4 - bar, 3, bar);
            cr.fill ();
        }
    }

    private void ring (double share, double x, double y, double radius) {
        cr.set_line_width (3);
        colour (ink, 0.2);
        cr.new_sub_path ();
        cr.arc (x, y, radius, 0, 2 * Math.PI);
        cr.stroke ();
        if (share > 0) {
            colour (shade (share), 1);
            cr.arc (x, y, radius, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * share);
            cr.stroke ();
        }
    }

    /* The newest on the right. A share fills the height at 100%; speeds are scaled to the peak. */
    public void chart (Module module, double[] main, double[] second, double x, double y, double width, double height) {
        var top = 1.0;
        if (module.rates) {
            top = double.max (peak_of (module, main, second), QUIET);
            line (second, top, x, y, width, height, false);
        }
        line (main, top, x, y, width, height, true);
    }

    public static double peak_of (Module module, double[] main, double[] second) {
        var peak = 0.0;
        foreach (var value in main) {
            peak = double.max (peak, value);
        }
        if (module.rates) {
            foreach (var value in second) {
                peak = double.max (peak, value);
            }
        }
        return peak;
    }

    private void line (double[] values, double top, double x, double y, double width, double height, bool filled) {
        if (values.length < 2) {
            return;
        }
        var step = width / (Monitor.HISTORY - 1);
        var left = x + width - (values.length - 1) * step;
        var tint = coloured ? accent : ink;
        for (var i = 0; i < values.length; i++) {
            // Inside by half the line, or it is cut at the top and bottom.
            var level = y + height - 0.75 - (values[i] / top).clamp (0, 1) * (height - 1.5);
            if (i == 0) {
                cr.move_to (left, level);
            } else {
                cr.line_to (left + i * step, level);
            }
        }
        if (filled) {
            var path = cr.copy_path ();
            cr.line_to (x + width, y + height);
            cr.line_to (left, y + height);
            cr.close_path ();
            colour (tint, 0.35);
            cr.fill ();
            cr.append_path (path);
            colour (tint, 1);
        } else {
            colour (ink, 0.55);
        }
        cr.set_line_width (filled ? 1.5 : 1);
        cr.set_line_join (Cairo.LineJoin.ROUND);
        cr.stroke ();
    }

    /* Rows of cores as columns, for the popover. */
    public void columns (double[] parts, double width, double height) {
        if (parts.length == 0) {
            return;
        }
        var gap = parts.length > 32 ? 1.0 : 3.0;
        var column = (width - gap * (parts.length - 1)) / parts.length;
        for (var i = 0; i < parts.length; i++) {
            var x = i * (column + gap);
            colour (ink, 0.12);
            cr.rectangle (x, 0, column, height);
            cr.fill ();
            var bar = double.max (parts[i] * height, 1);
            colour (coloured ? shade (parts[i]) : ink, 1);
            cr.rectangle (x, height - bar, column, bar);
            cr.fill ();
        }
    }

    private Gdk.RGBA shade (double share) {
        if (!coloured) {
            return ink;
        }
        var found = accent;
        if (share >= 0.9) {
            found.parse ("#ed5353"); // elementary's Strawberry 300
        } else if (share >= 0.7) {
            found.parse ("#ffa154"); // Orange 300
        }
        return found;
    }

    private void colour (Gdk.RGBA rgba, double alpha) {
        cr.set_source_rgba (rgba.red, rgba.green, rgba.blue, rgba.alpha * alpha);
    }

    private void rounded (double x, double y, double width, double height, double radius) {
        cr.new_sub_path ();
        cr.arc (x + width - radius, y + radius, radius, -Math.PI / 2, 0);
        cr.arc (x + width - radius, y + height - radius, radius, 0, Math.PI / 2);
        cr.arc (x + radius, y + height - radius, radius, Math.PI / 2, Math.PI);
        cr.arc (x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
        cr.close_path ();
    }

    private static Pango.Layout layout_of (Pango.Context text_context, string words, double scale, bool bold) {
        var layout = new Pango.Layout (text_context);
        layout.set_text (words, -1);
        var attributes = new Pango.AttrList ();
        attributes.insert (Pango.attr_scale_new (scale));
        if (bold) {
            attributes.insert (Pango.attr_weight_new (Pango.Weight.SEMIBOLD));
        }
        // Digits of one width, so a changing number does not shake.
        attributes.insert (new Pango.AttrFontFeatures ("tnum"));
        layout.set_attributes (attributes);
        return layout;
    }

    private static void measure (Pango.Layout layout, out double width, out double height) {
        int w, h;
        layout.get_pixel_size (out w, out h);
        width = w;
        height = h;
    }

    private void put (string words, double scale, double x, double width, double middle, double align) {
        var layout = layout_of (text_context, words, scale, true);
        double text_width, text_height;
        measure (layout, out text_width, out text_height);
        cr.move_to (x + (width - text_width) * align, middle - text_height / 2);
        Pango.cairo_show_layout (cr, layout);
    }
}
