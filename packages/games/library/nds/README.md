# Nintendo DS emulator

`vendor/wasmemulator.wasm`, `vendor/wasmemulator.js` and `vendor/webmelon.js` are the
prebuilt WebAssembly core and SDK from [ds-anywhere](https://github.com/brxxn/ds-anywhere),
a melonDS fork compiled to WebAssembly.

- Upstream source: https://github.com/brxxn/ds-anywhere (release branch, commit
  `353fbe8d50e2efba7499513fb387f0f1daed581c`)
- Upstream build page: https://brxxn.github.io/ds-anywhere/
- License: GPL-3.0 (`vendor/LICENSE`)

The page around it (`index.html`, `style.css`, `js/app.js`) is ours: it keeps ROMs and BIOS
files on the visitor's device, exposes the site's touch controls, and stores each game's
`.sav` in the `nds.v1` localStorage key so `web/sync.js` mirrors it to the games server.
Saves are gzipped and base64-encoded when `CompressionStream` is available.

The core allocates a fixed 1 GiB WebAssembly memory, so this game suits desktop-class
browsers; a phone with little memory may refuse to start it.
