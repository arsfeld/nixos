{
  configurations.nixos.blackbird.module = {config, ...}: {
    # The dual-boot Windows system partition, on the kernel's ntfs3 driver. Not
    # ntfs-3g: a FUSE mount blocks suspend when its server is frozen before a
    # process waiting on it (netdata's statfs did that on 2026-12-29, and the
    # laptop stayed awake in a bag). ntfs3 refuses a volume marked dirty; boot
    # Windows and shut it down fully (not Fast Startup) to clear that.
    fileSystems."/mnt/win" = {
      device = "/dev/disk/by-uuid/EA7E0DF27E0DB879";
      fsType = "ntfs3";
      options = [
        "uid=1000"
        "gid=${toString config.users.groups.users.gid}"
        "fmask=0022"
        "dmask=0022"
        "windows_names" # refuse file names Windows cannot open
        "nofail" # never hold up boot if Windows is reinstalled or removed
      ];
    };
  };
}
