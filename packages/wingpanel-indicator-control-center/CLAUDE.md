# The Control Center Wingpanel indicator

Wired in by `modules/desktop/pantheon-control-center.nix` on every Pantheon host.

- `src/Model.vala` is pure and unit-tested (`tests/TestModel.vala`, run in `checkPhase`): put
  wording, icon choice and sorting there with a test. `src/services/` talks to the system and
  emits `changed`; `src/widgets/` draws; `src/View.vala` joins the two.
- **A tile shows only what its service reports,** so a refused change never looks done. One whose
  service is absent is hidden, which is how one build fits a laptop and a desktop.
- **It runs inside the panel, so an abort takes the panel down.** Open settings only through
  `find_settings`: GLib aborts on a missing schema or key. The schemas it reads come from the
  `buildInputs` in `package.nix`, through nixpkgs' Wingpanel wrapper.
- **The code name is `session`,** not `control-center`: Wingpanel orders by a fixed list of
  names, and that unused one is rightmost. `open-indicator` takes `<'session'>`.
- **It replaces elementary's Quick Settings by hiding its icon** (`hide_stock`), at run time, so the
  `.deb` does it too. That plugin must stay installed: it owns the log-out and shut-down dialogs.
- `src/icons` other than `control-center`, `-night` and `-awake` are elementary's (GPL-3), from
  its own indicators, which bundle them, so no icon theme has them.

## Looking at it

    just pantheon::control-center-preview out.png              # or: out.png wifi PREVIEW_DARK=1

draws it with simulated services, touching no session. `PREVIEW_DRIVE` runs a script of `xdotool`
clicks first; the services print every call they get. In raider's real panel:
`just pantheon::panel-run control-center`. `tests/pantheon-control-center-test.nix` checks the
real Wingpanel in a VM (`nix build .#checks.x86_64-linux.pantheon-control-center-test -L`) and
asserts the log lines in `Indicator.vala`.
