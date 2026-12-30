# Power statistics in Pantheon's battery popover

elementary's own `wingpanel-indicator-power` plus two files: `_package.nix` copies `Readings.vala`
and `StatsList.vala` into its source, and `popover.patch` adds the one line that shows them. If an
update breaks the patch, regenerate it; the rest should not need touching.

- `Readings.vala` turns `/sys` into rows and has no GTK; `tests/TestReadings.vala` covers it with a
  made-up `/sys` and runs in the package's `checkPhase`. Put any new sensor there with a test.
- **A reading the machine lacks is left out.** No row is ever a zero standing in for "unknown".
- **Nothing is read while the popover is closed,** so it costs no battery. The graph is UPower's own
  history (`GetHistory "rate"`).
- **It runs inside the panel:** reading happens on a thread, since a driver can take seconds.
- **An NVIDIA card that is asleep is not asked anything:** `nvidia-smi` would wake it.
- **Whole-laptop power is known only on battery,** where it is what the battery gives. On the
  charger the same number is what goes into the battery, hence "Charging at".
- Processor power comes from `amdgpu`, which on a Ryzen with built-in graphics measures the whole
  chip. Intel's equivalent (RAPL, `energy_uj`) is readable by root only, so there it is absent.

Look at it with `just pantheon::power-preview out.png` (or with `PREVIEW_DARK=1`, `PREVIEW_CHARGING=1`),
which loads the built plugin as Wingpanel does.
