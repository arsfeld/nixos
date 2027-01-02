# The games at games.arsfeld.one: a homepage, the games and a small server that keeps their
# saves (modules/hosts/galactica/services/games.nix).
#
#   library/<name>/  a game, copied unchanged from where it was made (Claude artifacts). To
#                    update one, replace its files. Rillwork is now edited here: the notebook look
#                    is library/rillwork/notebook.js, rules and levels are in its index.html
#                    Huefall is edited here too: rules and bonus rounds are in js/core.js
#                    Wishfall is edited here too: boards and worlds are in js/levels.js, the
#                    constellations in js/figures.js, the painted skies in js/gl.js
#                    Trestle's crossings are in js/levels.js and tools/trestle-dailies.mjs; after
#                    changing one, or the rules in js/sim.js, run tools/trestle-solve.mjs, which
#                    finds what each can be built for and writes js/plans.js
#                    Branchline's rules are js/sim.js and js/rail.js, its regions, prices and engines
#                    js/data.js
#                    Nintendo DS is library/nds/: an emulator using ds-anywhere's melonDS WASM
#                    build in vendor/ (GPL-3.0, see vendor/LICENSE); its saves live in the
#                    nds.v1 localStorage key and are merged per game code.
#                    Pokémon Emerald is library/emerald/: the pokeemerald decompilation compiled
#                    to WebAssembly by pokeemerald-wasm (packages/pokeemerald, no license; see
#                    library/emerald/README.md); saves live in emerald.v1 and merge by the higher
#                    save counter.
#   web/            the homepage and the installable app; sync.js, which the server puts in
#                    every game's page; games.js, what is known about each game; pace.js, also in
#                    every page, which keeps the 3D games smooth on slow screens
#   test_tidebloom.mjs  Tidebloom's time and save-joining rules: it earns while closed and may be
#                    open twice, so a save must never lose hours or be paid for them twice
#   test_tilewright.mjs  every Tilewright puzzle can be solved without guessing, and its hints are true
#   test_cloverleaf.mjs  every Cloverleaf city can be played by a bot, and saves come back whole
#   test_trestle.mjs  every Trestle crossing has a bridge that holds and stars that can be won
#                    Stillhour's story is js/story.js, its places js/maps.js, its numbers js/data.js
#   test_stillhour.mjs  Stillhour's battles can be won at the level the story brings you to, and saves join
#                    Wildbell's creatures are js/data.js, its people js/cast.js, its story js/scenes.js, its
#                    land js/region.js; after changing the land run tools/wildbell-bake.mjs, after
#                    changing how a creature looks tools/wildbell-icons.cjs
#   test_wildbell.mjs  all 150 of Wildbell's creatures can be befriended, its battles can be won, and saves join
#                    Pokébell is Wildbell reborn in Kanto: the same engine and bell story, but its 150 creatures are
#                    Kanto's, from Bulbasaur to Mewtwo, and its land is Gen 1 Kanto — Pallet, Viridian, Pewter,
#                    Cerulean, Vermilion, Celadon, Lavender, Fuchsia, Saffron and Cinnabar, the numbered routes and
#                    landmarks, and all eight Gym Leaders. Names, types, stats, evolutions, moves, items, text and the
#                    songbook art are Pokémon's (tools/pokebell-art.py builds the images from PokeAPI); sculpted bodies
#                    are Wildbell's looks mapped to each Pokémon. Its land is js/region.js, baked by tools/pokebell-bake.mjs
#   test_pokebell.mjs  all 150 Kanto Pokémon can be befriended, Kanto's cities, routes and Gyms exist,
#                    Kanto opens in story order at fair levels (js/gates.js), everyone in the cast can be drawn, and saves join
#                    Moonhare's levels are js/levels/*.js, its rules js/sim.js, js/foes.js and js/bosses.js,
#                    its figures sculpted in tools/moonhare/ (run bake.mjs after changing one)
#   test_moonhare.mjs  a bot can win every Moonhare level, its songs keep time, and saves join
#                    Westbound's races are js/data.js, its roads js/track.js, its rules js/sim.js and the
#                    look of each place js/places.js and js/props.js
#   test_westbound.mjs  a bot can win every Westbound race and take every sun, its tunes keep time, and saves join
#   test_branchline.mjs  a bot can win every Branchline region, no railway jams, track and stations built by
#                        hand can be undone, and saves come back
#   test_wishfall.mjs  every newer Wishfall board can be won, and old boards and daily boards stay put
#   test_huefall.mjs  bonus rounds can be solved and are easy, and ordinary levels stay the boards they were
#   gen1recomp/      Gen1Recomp, a desktop game made with LÖVE: what turns its source, fetched below,
#                    into a page. See its README.md; its launcher is proprietary, so it is deleted
#   test_gen1recomp.mjs  its save files round-trip, and two browsers' copies join
#   test_emerald.mjs  Emerald's newer save slot wins, and progress reads its badges and play time
#   test_nds.mjs     DS saves stay per game code, round-trip, and fall back when gzip is unavailable
#   test_saves.mjs   whose save a browser ends up with as people sign in and out
#   test_pace.mjs    slow screens get fewer pixels until frames are on time, fast ones lose nothing
#   server.py        serves both and stores saves
#
# To add a game: its files in library/, an entry in web/games.js, a band in web/index.html
# (with a one-line description), its name in web/sw.js, and art in web/art/: <name>-wide.webp for
# the list and <name>-icon.webp, a 384 px square, for the icon view. It works if it keeps its progress under one localStorage key. A game that
# earns by the clock should also set `live` there and handle `sync:newer` (see web/sync.js).
#
# Shared Nintendo DS ROMs live outside the package, in --roms (on galactica /var/lib/games/roms)
# and are listed at /api/nds/roms; only saves and fast-resume snapshots are per user.
#
# Try it: python3 server.py --web web --library library --saves /tmp/saves --dev-user me
{
  lib,
  fetchFromGitHub,
  python3,
  nodejs,
  runCommand,
  makeWrapper,
  pokeemerald,
}: let
  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [./server.py ./test_server.py ./test_saves.mjs ./test_tidebloom.mjs ./test_tilewright.mjs ./test_huefall.mjs ./test_cloverleaf.mjs ./test_nds.mjs ./test_gen1recomp.mjs ./gen1recomp ./test_emerald.mjs ./test_trestle.mjs ./test_branchline.mjs ./test_stillhour.mjs ./test_wildbell.mjs ./test_pokebell.mjs ./test_moonhare.mjs ./test_westbound.mjs ./test_wishfall.mjs ./test_pace.mjs ./web ./library];
  };
  # What is fetched ends up in our public binary cache, and the project's launcher may not be
  # passed on (LICENSE.MD, term 2), so it goes before the source is stored.
  gen1recomp = fetchFromGitHub {
    owner = "bryanthaboi";
    repo = "gen1recomp";
    tag = "v0.4.35";
    postFetch = ''
      cd $out
      rm -r src/import/{RomImporter,LauncherView,LauncherSettings,OnlinePanel,CartLabelArt,CartShape}.lua \
        src/mods/LauncherMods.lua assets/{launcher,labels}
      find . -mindepth 1 -maxdepth 1 ! -name main.lua ! -name conf.lua ! -name LICENSE.MD \
        ! -name src ! -name data ! -name assets ! -name tools -exec rm -r {} +
      find tools -type f ! -name 'rom_manifest*.json' -delete
    '';
    hash = "sha256-sr5J7Bx8UYkVbuz3YoxxupBzYFa+Y4YKEPekpk+P1zc=";
  };
  # LÖVE for browsers.
  lovejs = fetchFromGitHub {
    owner = "2dengine";
    repo = "love.js";
    rev = "87c5645cfb7b70a0b58e9ab0d656e0fb4c0960d7";
    hash = "sha256-L7LlSuFQmQZkxH1sxcA6Cl9ZURpb/Ag26+SaPBCo5vA=";
  };
in
  runCommand "games" {
    nativeBuildInputs = [makeWrapper nodejs python3];
    meta = {
      description = "Homepage, games and save server for games.arsfeld.one";
      mainProgram = "games";
    };
  } ''
    cd ${src}
    PYTHONDONTWRITEBYTECODE=1 python3 -m unittest test_server
    node --test test_saves.mjs test_tidebloom.mjs test_tilewright.mjs test_huefall.mjs test_cloverleaf.mjs test_nds.mjs test_gen1recomp.mjs test_emerald.mjs test_trestle.mjs test_branchline.mjs test_stillhour.mjs test_wildbell.mjs test_pokebell.mjs test_moonhare.mjs test_westbound.mjs test_wishfall.mjs test_pace.mjs

    mkdir -p $out/share/games
    cp -r server.py web library $out/share/games/
    chmod -R u+w $out/share/games/library
    install -m644 ${pokeemerald}/pokeemerald.wasm $out/share/games/library/emerald/pokeemerald.wasm
    python3 gen1recomp/build.py ${gen1recomp} ${lovejs} $out/share/games/library/gen1recomp
    makeWrapper ${python3}/bin/python3 $out/bin/games \
      --add-flags "-I $out/share/games/server.py --web $out/share/games/web --library $out/share/games/library"
  ''
