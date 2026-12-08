# glances on aarch64-linux: phys_core() returns None in the build sandbox,
# so tests/test_plugin_load.py::test_phys_core_returns_int fails its int
# assertion. Measured 2026-11-10 on basestar (the only failure; 616 passed).
# Delete once nixpkgs' aarch64-linux glances builds on Hydra.
final: prev:
prev.lib.optionalAttrs (prev.stdenv.hostPlatform.isAarch64 && prev.stdenv.hostPlatform.isLinux) {
  glances = prev.glances.overridePythonAttrs (old: {
    disabledTests = (old.disabledTests or []) ++ ["test_phys_core_returns_int"];
  });
}
