# Immich screenshots and note photos → Archive
#
# Archives alex's screenshots, and camera photos taken as notes (labels, documents,
# whiteboards, error screens), so they leave the timeline; see archive.py for how each is
# recognised. Immich's own workflows cannot do it: they can only filter on fields Immich
# extracts, and the iOS screenshot marker is no longer one of them.
#
# It has no timer. immich-pixel-sync pulls it in and waits for it on every hourly run,
# because that sync skips archived assets: archiving first is what keeps screenshots out of
# Google Photos. A failure here does not stop the sync.
#
# Like immich-tv-frame it writes to the database directly, so no Immich credential exists
# for it. Try it with `sudo -u media immich-screenshots --dry-run`.
{
  configurations.nixos.galactica.module = {
    config,
    pkgs,
    ...
  }: let
    stateDir = "immich-screenshots";

    immichScreenshots = pkgs.writeShellApplication {
      name = "immich-screenshots";
      runtimeInputs = [pkgs.exiftool config.services.postgresql.package];
      text = ''
        export OWNER_ID=${config.constellation.immichPixelSync.ownerId}
        export STATE_DIR=/var/lib/${stateDir}
        exec ${pkgs.python3}/bin/python3 ${./archive.py} "$@"
      '';
    };
  in {
    environment.systemPackages = [immichScreenshots];

    systemd.services.immich-screenshots = {
      description = "Archive screenshots and note photos in Immich";
      after = ["postgresql.service" "mnt-storage.mount" "immich-machine-learning.service"];
      requires = ["postgresql.service" "mnt-storage.mount"];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${immichScreenshots}/bin/immich-screenshots";
        # Reads Immich's 0600 originals, and maps to the immich database role in db.nix.
        User = "media";
        Group = "media";
        StateDirectory = stateDir;
        # immich-pixel-sync waits for this unit.
        TimeoutStartSec = "15min";
        Nice = 19;
        IOSchedulingClass = "idle";
      };
    };

    systemd.services.immich-pixel-sync = {
      wants = ["immich-screenshots.service"];
      after = ["immich-screenshots.service"];
    };
  };
}
