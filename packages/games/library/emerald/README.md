# Pokémon Emerald (pokeemerald-wasm)

`index.html`, `style.css` and `js/app.js` are the browser frontend from
[tripplyons/pokeemerald-wasm](https://github.com/tripplyons/pokeemerald-wasm) at commit
`fd83f5b6e609b61b0b10777e32c74343e1a81b41`, adapted for this site:

- the masthead and Google Analytics script are gone; the page has a title screen with a
  Play button and touch controls (including L and R), keeping the site's back button visible
  on the title only
- saves are written to `emerald.v1` as JSON `{flash, at}` (base64 of the 128 KiB GBA flash
  image and when it was written) so `web/sync.js` mirrors them to the games server and
  `web/games.js` merges them by the higher save counter; progress shows badges and play time
- the upstream `web/index.html` was replaced by this page and the wasm is fetched as
  `pokeemerald.wasm` instead of `/build/wasm/pokeemerald.wasm`
- X is A, Z is B, Q is L, W is R, Enter is Start and Shift is Select, like the DS emulator

`pokeemerald.wasm` is not committed: `packages/pokeemerald/package.nix` builds it from the
pinned upstream tree and `packages/games/package.nix` installs it next to this page.
`packages/pokeemerald` swaps the Makefile's `uv run python` for `python3` (the scripts only
use the standard library) and drops an explicit `SETUP_PREREQS=1` from the asset generator,
whose command-line setting would otherwise carry through `MAKEFLAGS` into its own recursive
`make generated` forever.

The upstream tree has **no license file** and embeds Pokémon Emerald's graphics, data and
music from the [pret/pokeemerald](https://github.com/pret/pokeemerald) decompilation (itself
an unlicensed reverse-engineering project). The build is an unofficial fan work, not
affiliated with Nintendo, Creatures or GAME FREAK. The wasm reserves 256 MiB of WebAssembly
linear memory. See `packages/pokeemerald/package.nix` for the source revision and hash.
