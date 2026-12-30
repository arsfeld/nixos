# Power statistics in Pantheon's battery popover

elementary's own `wingpanel-indicator-power` plus three files: `_package.nix` copies `Readings.vala`,
`Processes.vala` and `StatsList.vala` into its source, and `indicator.patch` shows them in the popover
and adds the watts next to the battery icon. If an update breaks the patch, regenerate it; the rest
should not need touching. elementary's master is on GTK 4 for its next release and will need a port.

- `Readings.vala` turns `/sys` into rows and has no GTK; `tests/TestReadings.vala` covers it with a
  made-up `/sys` and `/proc` and runs in the package's `checkPhase`. Put any new sensor there with a test.
- **A reading the machine lacks is left out.** No row is ever a zero standing in for "unknown".
- **Nothing is read while the popover is closed,** so it costs no battery. The graph is UPower's own
  history (`GetHistory "rate"`).
- **It runs inside the panel:** reading happens on a thread, since a driver can take seconds.
- **An NVIDIA card that is asleep is not asked anything:** `nvidia-smi` would wake it.
- **"Busiest Apps" is processor time, not energy,** and says so: Linux has no per-app energy figure.
  A process counts for the app that started it.
- **Nix wraps programs,** so the kernel's name for all of elementary's apps is `.io.elementary.`:
  `name_of` takes names from the command line. `Processes.vala` is twice in the repo (here and in
  `packages/pantheon-stats/src/core`); fix both.
- Processor time needs two readings, so the second comes about half a second after opening, with
  "Measuring…" until then.
- The watts next to the battery icon come from UPower, which refreshes them by itself, so they lag the
  popover's by up to half a minute and cost nothing.
- **Whole-laptop power is known only on battery,** where it is what the battery gives. On the
  charger the same number is what goes into the battery ("Charging the battery at"), or what the battery
  adds to a charger too weak for the load ("From the battery").
- **Every power figure is a mean over the same two seconds** (`Means`). blackbird's `amdgpu` figure is of one
  instant: idle, it moved between 4 and 38 W within seconds (2026-12-30), so a single reading often
  exceeded the whole laptop's. The battery's figure can still trail a jump in load, so "Power use" is never less than
  processor plus graphics.
- **The popover has one width,** set in `StatsList.get_preferred_width`. `preview.sh` logs each width
  it takes; more than one is a bug.
- Processor power comes from `amdgpu`, which on a Ryzen with built-in graphics measures the whole
  chip. Intel's equivalent (RAPL, `energy_uj`) is readable by root only, so there it is absent.

Look at it with `just pantheon::power-preview out.png` (or with `PREVIEW_DARK=1`, `PREVIEW_CHARGING=1`),
or
`PREVIEW_OPEN=sensors,apps,battery`), which loads the built plugin as Wingpanel does. blackbird's real
readings (2026-12-30): `power1_input` only (no `power1_average`), `cycle_count` 0, no battery
temperature, and an `hidpp_battery` that must stay out.

`debian/` and `ci/` make it `pantheon-power` for elementary OS 8, replacing `wingpanel-indicator-power`;
`.github/workflows/pantheon-power-deb.yml` releases it and arsfeld/pantheon-extras publishes it.
