public class ControlCenter.Sink : Object {
    public string name { get; set; }
    public string description { get; set; }
}

/*
 * The default output's volume, the outputs to choose from and whether the
 * microphone is muted, through PipeWire's PulseAudio server.
 */
public class ControlCenter.Audio : Object {
    public signal void changed ();

    // Static, so it outlives the context: it has no reference count of its own.
    private static PulseAudio.GLibMainLoop loop;
    private PulseAudio.Context? context = null;
    private uint retry = 0;
    // One round trip of server, sinks and source at a time; more events meanwhile mean one more after it.
    private bool reading = false;
    private bool stale = false;

    private string sink_name = "";
    private string source_name = "";
    private PulseAudio.CVolume volume;
    private GenericArray<Sink> incoming = new GenericArray<Sink> ();

    public GenericArray<Sink> sinks { get; private set; default = new GenericArray<Sink> (); }
    public bool has_output { get; private set; default = false; }
    public bool has_input { get; private set; default = false; }
    public bool muted { get; private set; default = false; }
    public bool input_muted { get; private set; default = false; }

    construct {
        loop = new PulseAudio.GLibMainLoop ();
        connect_server ();
    }

    public double percent {
        get { return has_output ? (double) volume.max () * 100 / PulseAudio.Volume.NORM : 0; }
    }

    public bool is_default (Sink sink) {
        return sink.name == sink_name;
    }

    private void connect_server () {
        context = new PulseAudio.Context (loop.get_api (), "Control Center", null);
        context.set_state_callback (on_state);
        context.connect (null, PulseAudio.Context.Flags.NOFAIL);
    }

    private void on_state (PulseAudio.Context c) {
        switch (c.get_state ()) {
            case PulseAudio.Context.State.READY:
                c.set_subscribe_callback (() => read ());
                c.subscribe (PulseAudio.Context.SubscriptionMask.SINK | PulseAudio.Context.SubscriptionMask.SOURCE
                    | PulseAudio.Context.SubscriptionMask.SERVER);
                reading = false;
                read ();
                break;
            case PulseAudio.Context.State.FAILED:
            case PulseAudio.Context.State.TERMINATED:
                has_output = false;
                has_input = false;
                changed ();
                // Not here: freeing the context inside its own callback is not allowed.
                if (retry == 0) {
                    retry = Timeout.add_seconds (3, () => {
                        retry = 0;
                        connect_server ();
                        return Source.REMOVE;
                    });
                }
                break;
            default:
                break;
        }
    }

    private bool ready () {
        return context != null && context.get_state () == PulseAudio.Context.State.READY;
    }

    private void read () {
        if (reading) {
            stale = true;
            return;
        }
        reading = true;
        stale = false;
        context.get_server_info (on_server);
    }

    private void on_server (PulseAudio.Context c, PulseAudio.ServerInfo? info) {
        sink_name = info == null ? "" : info.default_sink_name ?? "";
        source_name = info == null ? "" : info.default_source_name ?? "";
        incoming = new GenericArray<Sink> ();
        has_output = false;
        c.get_sink_info_list (on_sink);
    }

    private void on_sink (PulseAudio.Context c, PulseAudio.SinkInfo? info, int eol) {
        if (eol == 0 && info != null) {
            if (info.name == sink_name) {
                has_output = info.name != "auto_null";
                volume = info.volume;
                muted = info.mute != 0;
            }
            if (info.name != "auto_null" && (info.name == sink_name || !Model.is_internal_sink (info.name))) {
                incoming.add (new Sink () {
                    name = info.name,
                    description = info.description
                });
            }
            return;
        }
        sinks = incoming;
        if (source_name == "" || source_name.has_suffix (".monitor") || source_name == "auto_null") {
            has_input = false;
            done ();
        } else {
            c.get_source_info_by_name (source_name, on_source);
        }
    }

    private void on_source (PulseAudio.Context c, PulseAudio.SourceInfo? info, int eol) {
        if (eol == 0 && info != null) {
            has_input = true;
            input_muted = info.mute != 0;
            return;
        }
        if (eol < 0) {
            has_input = false;
        }
        done ();
    }

    private void done () {
        reading = false;
        changed ();
        if (stale) {
            read ();
        }
    }

    /* Keeps the balance between channels, and unmutes: moving the slider means wanting to hear it. */
    public void set_percent (double percent) {
        if (!ready () || !has_output) {
            return;
        }
        var target = (uint32) (percent.clamp (0, 100) / 100 * PulseAudio.Volume.NORM);
        var wanted = volume;
        if (wanted.max () == 0) {
            wanted.set (wanted.channels, (PulseAudio.Volume) target);
        } else {
            wanted.scale ((PulseAudio.Volume) target);
        }
        context.set_sink_volume_by_name (sink_name, wanted);
        if (muted && target > 0) {
            context.set_sink_mute_by_name (sink_name, false);
        }
    }

    public void toggle_mute () {
        if (ready () && has_output) {
            context.set_sink_mute_by_name (sink_name, !muted);
        }
    }

    public void toggle_input_mute () {
        if (ready () && has_input) {
            context.set_source_mute_by_name (source_name, !input_muted);
        }
    }

    public void choose (Sink sink) {
        if (ready ()) {
            context.set_default_sink (sink.name);
        }
    }
}
