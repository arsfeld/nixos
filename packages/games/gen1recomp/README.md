# Gen1Recomp in a browser

Based on the Pokemon Gen 1 Recompilation Project by BOIS CLUB GAMES, LLC
(https://github.com/bryanthaboi/gen1recomp), a desktop game made with LÖVE. This folder turns it
into a page for games.arsfeld.one. It is under that project's licence: the GPL 3.0 with its extra
terms. No cartridge data is here; the player can pick a shared `.gb`/`.gbc` cartridge from
`/var/lib/games/roms` on galactica (listed at `/api/gen1recomp/roms`, matched by SHA-1) or add a
file of their own, which stays in their browser.

- `build.py` packs the project's source with the files below (package.nix runs it).
- `lua/` makes LÖVE in a browser behave like the desktop's. love.js runs Lua 5.1 without threads,
  and an error inside LÖVE's own code cannot be caught there, so `guard.lua` checks first. It also
  applies the page's CSS safe-area insets to `love.window.getSafeArea`, keeping the touch controls
  clear of the phone's status bar and home indicator.
- `page/` sizes the canvas in CSS pixels with LÖVE's high-DPI mode on, so Retina phones draw the
  game at device resolution.
- `lua/RomImporter.lua` and `page/` replace the project's launcher, which is proprietary and must
  not be copied. package.nix deletes it from the source it fetches.
- Only the Game Boy and Game Boy Color games: the later ones need LuaJIT, which browsers lack.

To update, change the version and hash in package.nix. The build stops if a line it changes moved.
