# A reading-and-triage UI over MailFlow's API, served by galactica's Caddy at
# webmail.arsfeld.one/next/ (modules/hosts/galactica/services/mailflow-ui.nix).
# Spec: docs/superpowers/specs/2026-12-15-mailflow-ui-design.md and
# docs/superpowers/specs/2026-12-15-mailflow-ui-compose-design.md
{
  lib,
  buildNpmPackage,
}:
buildNpmPackage {
  pname = "mailflow-ui";
  version = "0.2.0";
  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./package.json
      ./package-lock.json
      ./index.html
      ./vite.config.ts
      ./svelte.config.js
      ./tsconfig.json
      ./src
      ./tests
    ];
  };
  npmDepsHash = "sha256-Y66ntvCy8ozLWI5W91Pa5Bd9ZDII9SoktMfKU1Wwx30=";
  # svelte-check and vitest gate the build, as in packages/plab.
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
}
