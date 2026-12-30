# Pantheon Search

Wired in by `modules/desktop/pantheon-search.nix` on every Pantheon host. Three programs: the
service `io.github.arsfeld.search` (GTK 4; owns the window, watches the clipboard, always
running as the user unit `pantheon-search`), the command `pantheon-search [toggle|show]
[all|apps|files|actions|clipboard]` that shortcuts run, and the Wingpanel button
(`src/indicator`, GTK 3, its own Nix output). Why it is built this way:
`docs/superpowers/specs/2026-12-30-pantheon-search-design.md`.

- `src/core/` is pure and unit-tested (`tests/TestCore.vala`, run in `checkPhase`): ranking,
  expressions, what a clip is, the file index. `src/providers/` finds results, `src/ui/` draws.
- **Clipboard text must never reach a log or the disk.** The history is in
  `$XDG_RUNTIME_DIR/pantheon-search/clipboard` (tmpfs, 0600), so logging out clears it.
- **Read the raw X11 `TARGETS` to see a password manager's marker.** GDK's list of formats
  drops names without a slash, and `x-kde-passwordManagerHint` is one: relying on it stored secrets.
- **The clipboard is empty for a moment between two copies.** "Cleared, so forget the last
  entry" (for browser extensions, which do not mark secrets) waits a second for that reason.
- **Keep the window's shell objects, and never `unrealize ()` it.** Gala gives them once per
  surface; a re-realized window opens without drawing anything.
- **Send the blur only once the window has a size, and remove it before hiding.** Too early and
  Gala blurs the whole rectangle; not removed, a later window can inherit it.
- **An `AsyncReadyCallback` must be a lambda at each call.** One kept in a variable was freed
  before the answers came and aborted the service.
- The window has no `set_keep_above`: it closes when it loses the focus, and asking for it
  before the first frame is a Mutter critical.
- File type icons go through librsvg (`Row.type_picture`), because GTK's own SVG renderer
  draws many of elementary's blank.

- Losing the keyboard closes the window, except to its own menus (`Window.left`). A click on the
  bare wallpaper does not close it: Gala leaves the focus where it was.

## Settings

`io.github.arsfeld.search`: `clipboard-history`, `clipboard-retention` (seconds),
`clipboard-ignored-apps`, `clipboard-shortcut`, `paste-on-select`, `web-search`. The clipboard
view's menu has the history, its retention and Clear; the rest are dconf keys, for nix to set.

## Checking it

`nix build .#pantheon-search` runs the unit tests; there is no VM test. On a host: `journalctl --user -u pantheon-search`
(it logs opening, closing and pasting, and the address of anything that failed to open, never what was copied);
`G_MESSAGES_DEBUG=pantheon-search` in the unit's environment adds why a copy was not kept and
how long each opening took to have the keyboard.
A new build of the service needs `systemctl --user restart pantheon-search`; the panel
button, a new login.

`debian/` and `ci/` make the package for elementary OS 8 (GTK 4.14, so nothing newer);
`.github/workflows/pantheon-search-deb.yml` checks it in elementary's own Wingpanel and releases it, and
arsfeld/pantheon-extras publishes it. Its `debian/pantheon-search.gsettings-override` mirrors the
NixOS module's dconf, except that Super+Space keeps switching keyboard layouts there.
