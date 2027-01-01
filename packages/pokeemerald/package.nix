# Pokémon Emerald recompiled from the pret/pokeemerald decompilation to WebAssembly
# (https://github.com/tripplyons/pokeemerald-wasm). Used by the games site's
# library/emerald/ page (packages/games). The upstream tree carries no license and embeds
# Emerald's graphics, data and music; see packages/games/library/emerald/README.md.
{
  lib,
  stdenv,
  fetchFromGitHub,
  gnumake,
  llvmPackages,
  pkg-config,
  libpng,
  python3,
  zlib,
}: let
  rev = "fd83f5b6e609b61b0b10777e32c74343e1a81b41";
in
  stdenv.mkDerivation {
    pname = "pokeemerald-wasm";
    version = builtins.substring 0 7 rev;

    src = fetchFromGitHub {
      owner = "tripplyons";
      repo = "pokeemerald-wasm";
      inherit rev;
      hash = "sha256-r+RdllNV8AUv4beRa4S0k7cQBvI7xDICcjNBoHAhovA=";
    };

    nativeBuildInputs = [
      gnumake
      llvmPackages.clang-unwrapped
      llvmPackages.lld
      pkg-config
      python3
    ];
    # clang's builtin headers live in its separate lib output; make sure the sandbox has it.
    buildInputs = [
      libpng
      llvmPackages.clang-unwrapped.lib
      zlib
    ];

    # The Makefile shells out to `uv run python`, but the build scripts only use the
    # standard library. The asset generator passes SETUP_PREREQS=1 on the make command
    # line, which MAKEFLAGS carries into its own recursive `make generated`, re-entering
    # setup forever; its default (1 for the asset target) already does the job.
    postPatch = ''
      substituteInPlace Makefile --replace-fail 'uv run python' 'python3'
      substituteInPlace tools/generate_wasm_assets.py --replace-fail \
        "['make', 'NODEP=1', 'SETUP_PREREQS=1', target]" \
        "['make', 'NODEP=1', target]"
    '';

    buildPhase = ''
      runHook preBuild
      make -j$NIX_BUILD_CORES wasm \
        WASM_CC=${llvmPackages.clang-unwrapped}/bin/clang \
        WASM_LD=${lib.getExe' llvmPackages.lld "wasm-ld"}
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall
      install -Dm644 build/wasm/pokeemerald.wasm $out/pokeemerald.wasm
      runHook postInstall
    '';

    meta = {
      description = "Pokémon Emerald decompilation compiled to WebAssembly";
      homepage = "https://github.com/tripplyons/pokeemerald-wasm";
      platforms = lib.platforms.linux;
    };
  }
