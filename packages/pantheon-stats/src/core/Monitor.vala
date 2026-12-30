/*
 * One module's settings, readings and recent history. It reads only while
 * something shows it, and on a thread, since it runs inside the panel.
 */
public class Stats.Monitor : Object {
    /* How many readings a chart holds. */
    public const int HISTORY = 60;
    /* Seconds between readings while a popover or the app is open. */
    private const uint DETAIL_INTERVAL = 2;
    private const uint BATTERY_INTERVAL = 10;

    public Module module { get; construct; }
    public GLib.Settings settings { get; construct; }
    public GLib.Settings general { get; construct; }
    public Sample? last { get; private set; default = null; }
    /* Oldest first. */
    public double[] main_history = {};
    public double[] second_history = {};

    public signal void updated ();

    private Source source;
    private bool in_bar = false;
    private int viewers = 0;
    private uint timer = 0;
    private uint timer_interval = 0;
    private bool reading = false;

    public Monitor (Module module) {
        Object (
            module: module,
            settings: new GLib.Settings (SCHEMA + "." + module.id),
            general: new GLib.Settings (SCHEMA)
        );
    }

    construct {
        source = module.create_source ();
        settings.changed["interval"].connect (schedule);
        general.changed["slower-on-battery"].connect (schedule);
    }

    ~Monitor () {
        if (timer != 0) {
            GLib.Source.remove (timer);
        }
    }

    /* Whether a widget in the top bar needs readings. */
    public void show_in_bar (bool shown) {
        if (in_bar != shown) {
            in_bar = shown;
            schedule ();
        }
    }

    /* While a popover or a page of the app is open. */
    public void add_viewer () {
        viewers++;
        schedule ();
        tick ();
    }

    public void remove_viewer () {
        viewers--;
        schedule ();
    }

    private uint wanted_interval () {
        if (viewers > 0) {
            return DETAIL_INTERVAL;
        }
        if (!in_bar) {
            return 0;
        }
        var interval = settings.get_uint ("interval");
        return general.get_boolean ("slower-on-battery") && on_battery () ? uint.max (interval, BATTERY_INTERVAL) : interval;
    }

    private void schedule () {
        var interval = wanted_interval ();
        if (interval == timer_interval) {
            return;
        }
        if (timer != 0) {
            GLib.Source.remove (timer);
            timer = 0;
        }
        var stopped = timer_interval == 0;
        timer_interval = interval;
        if (interval == 0) {
            // What comes after the pause does not follow on from what came before.
            source.forget ();
            main_history = {};
            second_history = {};
            return;
        }
        SourceFunc due = () => {
            tick ();
            // Plugged in or unplugged since.
            schedule ();
            return timer_interval == interval ? GLib.Source.CONTINUE : GLib.Source.REMOVE;
        };
        // Whole seconds, so that the computer wakes up once for all of them.
        timer = preview_root () == null ? Timeout.add_seconds (interval, (owned) due) : Timeout.add (interval * 100, (owned) due);
        if (stopped) {
            tick ();
        }
    }

    private void tick () {
        if (!reading) {
            read.begin ();
        }
    }

    private async void read () {
        reading = true;
        var detail = viewers > 0;
        Sample? sample = null;
        SourceFunc resume = read.callback;
        new Thread<void> ("stats", () => {
            sample = source.read (detail);
            Idle.add ((owned) resume);
        });
        yield;
        reading = false;
        // Stopped meanwhile.
        if (timer_interval == 0) {
            source.forget ();
            return;
        }
        if (sample.main >= 0) {
            main_history = push (main_history, sample.main);
            second_history = push (second_history, sample.second);
        } else if (last != null) {
            // The first reading of a rate has nothing to compare with: keep the number shown.
            sample.main = last.main;
            sample.second = last.second;
            sample.parts = last.parts;
        }
        last = sample;
        updated ();
    }

    private static double[] push (double[] history, double value) {
        var kept = history.length >= HISTORY ? history[1:history.length] : history;
        kept += value;
        return kept;
    }
}
