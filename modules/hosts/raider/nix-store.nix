{
  configurations.nixos.raider.module = {lib, ...}: {
    nix.settings = {
      keep-derivations = lib.mkDefault true;
      keep-outputs = lib.mkDefault true;
    };

    # Longer than the fleet's 7 days, for more generations to roll back to. It has
    # to be --delete-older-than: without it the GC never drops a generation, and
    # 123 of them had piled up by 2026-12-24.
    nix.gc.options = lib.mkForce "--delete-older-than 14d";
  };
}
