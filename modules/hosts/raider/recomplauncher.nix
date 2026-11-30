# RecompLauncher: finds, installs and runs PC recomps/decomps (github:elripalda/RecompLauncher).
# Upstream's overlay builds it against raider's own pkgs (no second nixpkgs) and wraps it in
# Steam's runtime environment, so the prebuilt games it downloads run on NixOS. The weekly
# `nix flake update` moves the input.
{inputs, ...}: {
  configurations.nixos.raider.module = {pkgs, ...}: {
    nixpkgs.overlays = [inputs.recomplauncher.overlays.default];
    environment.systemPackages = [pkgs.recomplauncher];
  };
}
