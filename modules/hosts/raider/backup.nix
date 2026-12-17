# Backups: the backrest plan for the storage repo on galactica.
{
  configurations.nixos.raider.module = {config, ...}: {
    constellation.backrest = {
      repos.storage = {
        uri = "rest:http://galactica.bat-boa.ts.net:8000/";
        passwordFile = config.sops.secrets."restic-password".path;
        # galactica owns prune and check for this repo (it hosts the disk).
        # Three instances pruning one repository would contend for one lock.
        prune = null;
        check = null;
      };
      plans.system = {
        repo = "storage";
        paths = ["/var/lib" "/home" "/root"];
        excludes = [
          "/var/lib/docker"
          "/var/lib/containers"
          "/var/lib/flatpak"
          "/var/lib/project-vms/base"
          "/var/lib/systemd"
          "/var/lib/libvirt"
          "/var/lib/lxcfs"
          "/var/cache"
          "/nix"
          "/mnt"
          "**/.cache"
          "**/.nix-profile"
          # Rootless podman image storage. On galactica this was 1.56M files for
          # almost no bytes — two thirds of that repo's file count. Every layer is
          # re-pullable from a registry. Excluded fleet-wide so the same doesn't
          # accumulate here unnoticed.
          "**/.local/share/containers"
          # Build outputs and dev toolchains across repos and agent worktrees.
          # Cargo skips writing CACHEDIR.TAG whenever target/ already exists:
          # mydia-rs/target (410 GiB) and one Claude worktree target/ (239 GiB)
          # blew the daily scan from 406 GB to 2.06 TB / 4.9M files. Scoped to
          # Code and T3 worktrees so non-code folders named target stay backed up.
          "**/node_modules"
          "**/.devenv"
          "**/.direnv"
          "/home/*/Code/**/target"
          "/home/*/Code/**/_build"
          "/home/*/.t3-server/worktrees/**/target"
          "/home/*/.t3-server/worktrees/**/_build"
          "/home/*/.t3-server/caches"
          "/home/*/.cargo/registry"
          "/home/*/.cargo/git"
          "/home/*/.rustup/toolchains"
          "/home/*/.rustup/downloads"
          "/home/*/.rustup/tmp"
        ];
        excludeIfPresent = [".nobackup" "CACHEDIR.TAG"];
        # raider never suspends (no-suspend.nix). clock = "last-run" drifted
        # forward by each run's duration until backups landed at 10:00 during
        # desktop work. Pin to 04:30 local, staggered after basestar (03:30)
        # and pegasus (Sun 04:00).
        schedule.cron = "30 4 * * *";
        # Was keep-all, which combined with the absent prune policy meant nothing
        # was ever removed from this repo. Matches the d7/w4/m6 that galactica
        # already uses for its hetzner and pegasus plans.
        retention = {
          daily = 7;
          weekly = 4;
          monthly = 6;
        };
      };
    };

    # Keep restic off the P-cores (0-7, see configuration.nix), cap worker
    # concurrency so hashing doesn't saturate the SATA /home SSD (disko-config.nix),
    # and reclaim cgroup page/index cache before swapping user.slice (nix-builds.nix).
    systemd.services.backrest = {
      environment.GOMAXPROCS = "2";
      serviceConfig = {
        AllowedCPUs = "8-15";
        MemoryHigh = "4G";
      };
    };
  };
}
