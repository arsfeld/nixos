# Gala (Pantheon's window manager) with a focus fix. Switching with Alt+Tab to an
# X11 game that was too busy to answer, then to another window, left the game
# impossible to focus from the dock or Alt+Tab; the patch says why. Found with
# Age of Empires IV on blackbird, 2026-12-30: in a headless Gala every attempt
# failed before the patch and none after. Drop it once upstream's pop_modal ()
# no longer passes get_current_time ().
#
# Gala is replaced only at login, so a change takes effect after a logout.
{
  flake.modules.nixos.pantheon-gala = {
    key = "modules/desktop/pantheon-gala";
    imports = [
      ({
        config,
        lib,
        ...
      }: {
        config = lib.mkIf config.services.desktopManager.pantheon.enable {
          nixpkgs.overlays = [
            (_final: prev: {
              pantheon = prev.pantheon.overrideScope (_pfinal: pprev: {
                gala = pprev.gala.overrideAttrs (old: {
                  patches = (old.patches or []) ++ [./focus-timestamp.patch];
                });
              });
            })
          ];
        };
      })
    ];
  };
}
