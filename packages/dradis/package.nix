{
  lib,
  rustPlatform,
  buildNpmPackage,
}: let
  # The Svelte page, served by dradis from DRADIS_UI. Its own derivation, as in plab.
  ui = buildNpmPackage {
    pname = "dradis-ui";
    version = "0.1.0";
    src = lib.fileset.toSource {
      root = ./ui;
      fileset = lib.fileset.unions [
        ./ui/package.json
        ./ui/package-lock.json
        ./ui/index.html
        ./ui/vite.config.ts
        ./ui/svelte.config.js
        ./ui/tsconfig.json
        ./ui/src
      ];
    };
    npmDepsHash = "sha256-pZ3LiZxCGEpb+l/OM/QSijmWTOf2Bh+dkGcyhWEQ8dI=";
    doCheck = true;
    checkPhase = ''
      runHook preCheck
      npm run check
      npm test
      runHook postCheck
    '';
    installPhase = ''
      runHook preInstall
      cp -r dist $out
      runHook postInstall
    '';
  };
in
  rustPlatform.buildRustPackage {
    pname = "dradis";
    version = "0.1.0";
    src = lib.fileset.toSource {
      root = ./.;
      fileset = lib.fileset.unions [./Cargo.toml ./Cargo.lock ./src ./tests];
    };
    cargoLock.lockFile = ./Cargo.lock;
    passthru = {inherit ui;};
    meta = {
      description = "dradis: galactica's dashboard of services, storage and jobs";
      mainProgram = "dradis";
    };
  }
