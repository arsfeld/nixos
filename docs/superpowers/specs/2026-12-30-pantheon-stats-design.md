# Pantheon Stats

A system monitor for Pantheon's top bar, after [Stats](https://github.com/exelban/stats) for macOS:
independent modules, each shown with the widgets you pick, and an app to look at them and set them up.
Today `pantheon-power` puts a fixed list behind the battery icon, so a machine without a battery
(raider) shows nothing and there is nothing to choose.

## Modules

| Module | In the top bar | In its popover | Read from |
|---|---|---|---|
| Processor | use, per-core bars, history | history, cores, load, speed, busiest apps | `/proc/stat`, `/proc/loadavg`, cpufreq |
| Graphics | use | use, video memory, watts, temperature per card | `amdgpu` in `/sys`, `nvidia-smi` |
| Memory | use, history | used, cached, swap, pressure, largest apps | `/proc/meminfo`, `/proc/pressure/memory` |
| Disks | space, read and write speed | space per disk, speed history, busiest apps | `statvfs`, `/proc/diskstats` |
| Network | up and down speed, history | speed history, interface, addresses, totals since login | `/proc/net/dev`, NetworkManager |
| Sensors | any chosen sensors | temperatures, fans, watts | hwmon |
| Battery | percent, watts | what `pantheon-power` shows now | `power_supply`, UPower |

Stats' clock and Bluetooth modules are left out: elementary's clock and the Control Center cover them.
Its fan control is unmaintained upstream and needs root here, so it is out too.

## Widgets

A module shows any number of these, in the order chosen, from those that suit it:

- **Value**: `12%`, optionally with a small label above it (`CPU`).
- **History**: a small line chart of the last minute or so.
- **Bars**: one for the total, or one per core.
- **Ring**: a filled circle for a share, such as memory or disk space.
- **Speed**: two rows, up and down or write and read.
- **Sensors**: chosen readings in two rows.

Widgets are monochrome in the bar by default, like elementary's own icons, with an option to colour by load.

## Separate or combined

By default each module is its own icon with its own popover. **Combine modules** puts all of them
in one icon with one popover, which also allows any order.

Wingpanel makes one indicator per plugin file and sorts unknown ones by name, so each module is a small
plugin file over one shared library. Order between separate icons is therefore fixed. An
indicator can hide itself, so turning modules on and off works without logging out.

## The app

`io.github.arsfeld.stats`, "Stats", in the applications menu and behind each popover's settings button.
A sidebar lists the modules; each page has the live charts at full size, the switch for the module,
its widgets with a preview (add, remove, reorder), the update interval and which popover sections show.
A General page holds combine, colours, temperature unit and "slower on battery".

## How it is built

- `packages/pantheon-stats`, Vala, packaged like `wingpanel-indicator-control-center`.
- **core**: readings with no GTK, tested against made-up `/proc` and `/sys`. Starts from
  `Readings.vala` and `Processes.vala` in `pantheon-power`.
- **widgets**: Cairo drawing shared by the panel (GTK 3, as Wingpanel 8 is) and the app (GTK 4).
- **plugins**: one thin file per module, plus the combined one.
- **Settings** in GSettings, one path per module, applied live.

Rules carried over from `pantheon-power`: a missing reading is left out, never zero; reads
happen off the panel's main thread; a sleeping NVIDIA card is not woken.

**What it costs.** A bar widget has to be read all the time, unlike a popover. Only modules with a visible
widget are read, only for what that widget needs, every 3 seconds by default and every 10 on
battery with "slower on battery" on. Per-app lists are read only while a popover or the app is open.

A crash in a plugin takes the panel down until it restarts, so it is developed in the headless preview
and checked in elementary's own Wingpanel in CI before any release.

## Order of work

1. Core, and Processor, Memory and Network, each with its widgets and popover.
2. The app, with widget choice and live settings.
3. Disks, Graphics, Sensors and Battery.
4. Combined mode, then optional alerts (for example, processor above 90% for a minute).

Each step ships to blackbird, raider and pantheon-extras. `pantheon-power` stays until step 3 is out.
