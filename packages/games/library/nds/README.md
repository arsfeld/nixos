# Nintendo DS emulator

`vendor/wasmemulator.wasm`, `vendor/wasmemulator.js` and `vendor/webmelon.js` are the
WebAssembly core and SDK from [ds-anywhere](https://github.com/brxxn/ds-anywhere), a
melonDS fork compiled to WebAssembly.

- Upstream source: https://github.com/brxxn/ds-anywhere (release branch, commit
  `353fbe8d50e2efba7499513fb387f0f1daed581c`)
- Upstream build page: https://brxxn.github.io/ds-anywhere/
- License: GPL-3.0 (`vendor/LICENSE`)
- Local changes: `vendor/patches/` re-adds savestate save/load bindings to `WasmEmulator`
  (`saveState`/`loadState`, used for fast resume), replaces `std::counting_semaphore`
  with a mutex/condition-variable equivalent for current Emscripten libc++, and exposes
  `saveState`/`loadState` through `webmelon.js` (plus an Emscripten 6 heap view). Rebuild
  with Emscripten 6.0.9: apply the wasmelon patch to `wasmelonDS`, run
  `emcmake cmake -B build -DBUILD_QT_SDL=OFF -DENABLE_OGLRENDERER=OFF` then
  `emmake make wasmemulator`, and copy `build/wasmemulator.js` and
  `build/wasmemulator.wasm` here.

The page around it (`index.html`, `style.css`, `js/app.js`, `js/saves.js`, `js/resume.js`)
is ours: it lists the shared ROMs the games server serves at `/api/nds/roms` (from its
`--roms` directory, on galactica `/var/lib/games/roms`), still lets a visitor load a local
ROM or BIOS without uploading it, exposes the site's touch controls, and stores each
game's `.sav` in the `nds.v1` localStorage key so `web/sync.js` mirrors it to the games
server. Saves are gzipped and base64-encoded when `CompressionStream` is available.

Fast resume snapshots (gzipped melonDS savestates) are saved every 20 seconds while
playing, on pause, and when stopping or leaving. They are stored in IndexedDB per game
code and per login (including a guest copy in the same browser), and for signed-in users
on the games server at `/api/nds/state/<code>` (on galactica
`/var/lib/games/<login>/.nds-resume/`). Picking the game again restores the newest snapshot.

The core allocates a fixed 1 GiB WebAssembly memory, so this game suits desktop-class
browsers; a phone with little memory may refuse to start it.
