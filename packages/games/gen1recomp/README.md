# Gen1Recomp in a browser

Based on the Pokemon Gen 1 Recompilation Project by BOIS CLUB GAMES, LLC
(https://github.com/bryanthaboi/gen1recomp), a desktop game made with LÖVE. This folder turns it
into a page for games.arsfeld.one. It is under that project's licence: the GPL 3.0 with its extra
terms. No cartridge data is here; the player adds a file of their own, which stays in their browser.

- `build.py` packs the project's source with the files below (package.nix runs it).
- `lua/` makes LÖVE in a browser behave like the desktop's. love.js runs Lua 5.1 without threads,
  and an error inside LÖVE's own code cannot be caught there, so `guard.lua` checks first.
- `lua/RomImporter.lua` and `page/` replace the project's launcher, which is proprietary and must
  not be copied. package.nix deletes it from the source it fetches.
- Only the Game Boy and Game Boy Color games: the later ones need LuaJIT, which browsers lack.

To update, change the version and hash in package.nix. The build stops if a line it changes moved.
