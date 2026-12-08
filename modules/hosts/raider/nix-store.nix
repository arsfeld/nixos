{
  configurations.nixos.raider.module = {lib, ...}: {
    nix.settings = {
      keep-derivations = lib.mkDefault true;
      keep-outputs = lib.mkDefault true;
    };

    nix.gc.options = lib.mkForce "--max-free 75G --min-free 25G";
  };
}
