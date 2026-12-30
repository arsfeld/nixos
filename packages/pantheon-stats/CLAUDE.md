# Pantheon Stats

System statistics in the top bar and an app to choose them, after macOS' [Stats](https://github.com/exelban/stats).
Design and what comes next: `docs/superpowers/specs/2026-12-30-pantheon-stats-design.md`.

- `src/core`: modules and their readings, with no GTK. `tests/TestSources.vala` covers them with a made-up
  `/proc` and `/sys` and runs in `checkPhase`. Put any new reading there with a test.
- `src/core/Monitor.vala`: one module's settings, timer and recent history.
- `src/ui`: everything drawn, compiled twice: GTK 3 for the panel and GTK 4 (`-D GTK4`) for the app. What
  differs between the two belongs in `Compat.vala`.
- `src/panel`: Wingpanel makes one indicator per plugin file, so each module is a tiny plugin
  (`Plugin.vala.in`) over one shared library. It sorts unknown ones by name, hence `stats-<n>-<id>`.
- `src/app`: the app. `io.github.arsfeld.stats memory` opens that page; the popovers use it.

To add a module: `all_modules ()` and `create_source ()` in `Core.vala`, its source, a schema in `data/`, an icon,
the lists in `meson.build`, `ci/check-install.sh` and `tests/preview.vala`.

Rules:
- **A reading the machine lacks is left out,** never shown as zero. `Sample.main` is negative while unknown.
- **Nothing is read unless something shows it,** and per-app lists only while a popover or the app is open. An icon
  on its own costs nothing.
- **Reading happens on a thread:** this runs inside the panel.
- **A widget's width never depends on its value,** or its neighbours would shift.
- **Nor does a popover's** (`PopoverBox`). `preview.sh panel` logs each width it takes; more than one is a bug.
- **Network counts hardware only.** A VPN's or container's traffic crosses the same card and would count twice.
- **Nix wraps programs,** so the kernel's name for all of elementary's apps is `.io.elementary.`:
  `name_of` takes names from the command line. `Processes.vala` is twice in the repo (here and in
  `modules/desktop/pantheon-power`); fix both.
- Processor time needs two readings, so the second comes half a second after opening, with
  "Measuring…" until then.
- An app's memory is what its processes have to themselves (resident less shared).

Look at it with `just pantheon::stats-preview out.png panel processor` (or `app`, with `PREVIEW_MODE=settings` for its settings, and `PREVIEW_DARK=1`), on a made-up
computer whose clock runs ten times as fast (`STATS_PREVIEW_ROOT`). A new build shows in the panel after a new login.

`debian/` and `ci/` make the package for elementary OS 8; `.github/workflows/pantheon-stats-deb.yml` checks it in
elementary's own Wingpanel and releases it, and arsfeld/pantheon-extras publishes it.
