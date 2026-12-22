/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Turns the monitors off once the greeter has been idle, and on again at the
 * first input, through the compositor's own D-Bus interfaces.
 */

[DBus (name = "org.gnome.Mutter.IdleMonitor")]
private interface GreeterSessionManager.IdleMonitor : GLib.Object {
    public signal void watch_fired (uint32 id);
    public abstract uint64 get_idletime () throws GLib.Error;
    public abstract uint32 add_user_active_watch () throws GLib.Error;
}

public class GreeterSessionManager.IdleBlank : GLib.Object {
    private const uint64 BLANK_AFTER_MS = 60000;
    private const uint CHECK_SECONDS = 5;
    private const int POWER_SAVE_ON = 0;
    private const int POWER_SAVE_OFF = 3;

    private GLib.DBusConnection bus;
    private IdleMonitor idle_monitor;
    private uint32 active_watch = 0;

    construct {
        try {
            bus = GLib.Bus.get_sync (SESSION);
            idle_monitor = bus.get_proxy_sync (
                "org.gnome.Mutter.IdleMonitor", "/org/gnome/Mutter/IdleMonitor/Core"
            );
        } catch (Error e) {
            critical ("Idle blanking is off: %s", e.message);
            return;
        }

        idle_monitor.watch_fired.connect ((id) => {
            if (id == active_watch) {
                active_watch = 0;
                try {
                    set_power_save (POWER_SAVE_ON);
                } catch (Error e) {
                    critical ("Could not turn the monitors on: %s", e.message);
                }
            }
        });

        // Checked repeatedly rather than with one idle watch, which fires once
        // per idle period: anything that lights the monitors again without
        // input (a hotplug, gsd-power) would leave them on until someone came.
        GLib.Timeout.add_seconds (CHECK_SECONDS, () => {
            try {
                blank_if_idle ();
            } catch (Error e) {
                warning ("Could not turn the monitors off: %s", e.message);
            }
            return GLib.Source.CONTINUE;
        });
    }

    private void blank_if_idle () throws GLib.Error {
        if (idle_monitor.get_idletime () < BLANK_AFTER_MS || get_power_save () != POWER_SAVE_ON) {
            return;
        }

        // The way back on is armed first: never dark without it.
        if (active_watch == 0) {
            active_watch = idle_monitor.add_user_active_watch ();
        }
        set_power_save (POWER_SAVE_OFF);
    }

    private int get_power_save () throws GLib.Error {
        var reply = call_properties (
            "Get", new Variant ("(ss)", "org.gnome.Mutter.DisplayConfig", "PowerSaveMode"), new VariantType ("(v)")
        );
        return reply.get_child_value (0).get_variant ().get_int32 ();
    }

    private void set_power_save (int mode) throws GLib.Error {
        call_properties (
            "Set",
            new Variant ("(ssv)", "org.gnome.Mutter.DisplayConfig", "PowerSaveMode", new Variant.int32 (mode)),
            null
        );
    }

    private Variant call_properties (string method, Variant args, VariantType? reply) throws GLib.Error {
        return bus.call_sync (
            "org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig",
            "org.freedesktop.DBus.Properties", method, args, reply, NONE, 5000
        );
    }
}
