# Pantheon Search: a launcher with clipboard history

## Goal

macOS' Spotlight now also holds the clipboard history. Give Pantheon the same: one centred
window, opened by one key, that finds apps, open windows, files, settings and actions, does
sums, and pastes anything copied earlier. It replaces elementary's Applications menu, both the
panel button and its keys.

## Decisions

- **A window of our own, not a bigger Wingpanel popover.** A popover hangs from the panel's
  corner and lives in the panel's process, where a crash takes the panel down. Vicinae, which
  raider has, is centred but drawn in its own style, and cannot see the clipboard under Gala.
- **An always running service.** The clipboard has to be watched anyway, and a window that
  already exists opens in about 30 ms (measured in software rendering; the first opening
  after login takes about half a second).
- **elementary's own shell protocol for the window** (`io_elementary_pantheon_shell_v1`):
  centred, focused and blurred, with no Gala patch. It asks for a panel object only for the
  blur and never anchors it. Gala puts a centred window on every workspace, so pantheon-paper
  does not tile it.
- **The clipboard is watched over X11.** Wayland shows it only to the focused window and Gala
  has no data-control protocol, but Mutter mirrors it to XWayland whatever has the focus. This
  rests on Mutter's behaviour, so check copying after a Mutter update.
- **Pasting is a real Ctrl+V** (Ctrl+Shift+V in terminals) through Mutter's RemoteDesktop API,
  sent once the previous window has the focus back.
- **Files by name from an index in memory**, walked again when older than two minutes and the
  window opens. No indexing daemon, no search in contents: Vicinae's indexer cost raider 10% of
  a CPU for days.
- **The stock menu is not installed**: the module takes it out of Wingpanel's indicators, so it
  returns if this feature goes. The `.deb` for elementary OS cannot, so the button hides it.

## Privacy

Whatever is marked secret by a password manager is never stored, nor anything copied from the
apps in `clipboard-ignored-apps`. If the clipboard is emptied within five minutes, as browser
extensions do, its last text is forgotten. The history is kept for 8 hours by default (30
minutes to 7 days, or off, in the view's menu), at most 200 entries and 96 MB, only in memory.
A password copied from anything else, a plain text file say, is kept like any text until it
expires or is deleted (Delete on the entry).

## Keys

| Key | |
|---|---|
| Super, Alt+F2, Super+Space | open or close |
| Super+V | clipboard history |
| Enter, Ctrl+Enter | open or paste; the alternative (new window, show in Files, plain text) |
| Ctrl+1 to Ctrl+4, Tab | apps, files, actions, clipboard |
| Delete | forget the selected clip |
| Escape | clear, then close |

A tab chooses what is listed first and in full, not what can be found: typing in apps, files or actions
searches everything. Only the clipboard is a list of its own.

On raider Vicinae moves from Super+Space to Super+Shift+Space.

## Not done

Search in file contents, results from the web, plugins, pinned clips, and a page in System
Settings.
