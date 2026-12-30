# elementary's power indicator with the statistics added. Takes the nixpkgs one.
{
  lib,
  power,
}:
power.overrideAttrs (old: {
  patches = (old.patches or []) ++ [./indicator.patch];
  stats = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [./Processes.vala ./Readings.vala ./StatsList.vala ./tests/TestReadings.vala];
  };
  postPatch = (old.postPatch or "") + "cp -r --no-preserve=mode $stats src/Stats\n";
  # Runs tests/TestReadings.vala.
  doCheck = true;
})
