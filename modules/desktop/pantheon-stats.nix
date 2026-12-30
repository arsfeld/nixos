# Stats in Pantheon's top bar, after macOS' Stats: processor, memory and
# network, each with the widgets chosen in the Stats app, which this also adds.
# Package: packages/pantheon-stats (its CLAUDE.md says how to look at it without
# a Pantheon session).
{
  flake.modules.nixos.pantheon-stats = {
    key = "modules/desktop/pantheon-stats";
    imports = [
      ({
        config,
        lib,
        pkgs,
        ...
      }: let
        stats = pkgs.callPackage ../../packages/pantheon-stats/package.nix {};
      in {
        config = lib.mkIf config.services.desktopManager.pantheon.enable {
          services.desktopManager.pantheon.extraWingpanelIndicators = [stats];
          # The app, and the icons its indicators use.
          environment.systemPackages = [stats];
        };
      })
    ];
  };
}
