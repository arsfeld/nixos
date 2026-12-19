# Keep the desktop and SSH responsive while agents and builds thrash.
#
# agents.slice (home/home.nix) gets IOWeight=20 and MemoryHigh, but on
# 2026-12-19 neither protected anything: a runaway cross build pushed the
# agents past MemoryHigh, the kernel reclaimed them into swap and they re-read
# their binaries straight back, saturating both NVMe drives. The NVMe drives ran
# the `none` scheduler, which ignores cgroup IO weights, and no cgroup on the
# desktop/SSH path had memory.low, so gala and sshd faulted behind ~80 blocked
# tasks.
{
  configurations.nixos.raider.module = {lib, ...}: {
    # bfq honours io.weight (systemd writes io.bfq.weight), so IOWeight on
    # agents.slice and nix-daemon actually yields to the desktop. This
    # overrides modules/gaming.nix's NVMe rule ("none"), which is right for a
    # gaming-only box but leaves raider with no IO isolation at all; mkAfter
    # puts this rule after it in 99-local.rules, so it wins. bfq is already
    # loaded there for the SATA disks.
    services.udev.extraRules = lib.mkAfter ''
      # raider: bfq on NVMe so cgroup IO weights apply (see interactivity.nix)
      ACTION=="add|change", SUBSYSTEM=="block", KERNEL=="nvme[0-9]*n[0-9]*", ATTR{queue/scheduler}="bfq"
    '';

    # memory.low chain for the interactive paths. Without memory_recursiveprot
    # a cgroup is only protected if every ancestor also has memory.low, and
    # nix-builds.nix's MemoryLow=6G on user.slice stopped at user.slice: every
    # cgroup below it had low=0. agents.slice stays at 0, so it is the first
    # thing reclaimed. The desktop's own slices are set in home/home.nix.
    systemd.slices."user-1000" = {
      overrideStrategy = "asDropin";
      sliceConfig.MemoryLow = "6G";
    };
    # The user manager: session.slice (gala, pipewire) and app.slice.
    systemd.services."user@1000" = {
      overrideStrategy = "asDropin";
      serviceConfig.MemoryLow = "4G";
    };
    # Login sessions: SSH and zellij land in session-*.scope beside
    # user@1000.service. A prefix drop-in covers every transient scope; NixOS
    # has no systemd.scopes option, hence the raw unit text.
    systemd.units."session-.scope" = {
      overrideStrategy = "asDropin";
      text = ''
        [Scope]
        MemoryLow=512M
      '';
    };
    systemd.slices.system = {
      overrideStrategy = "asDropin";
      sliceConfig.MemoryLow = "1G";
    };
    systemd.services.sshd.serviceConfig.MemoryLow = "256M";
  };
}
