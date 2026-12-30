# Power statistics in the popover of Pantheon's battery icon, after the Battery
# and Sensors modules of macOS' Stats: what the laptop draws now and over the
# last hour, processor and graphics power, temperatures, fans, the busiest
# apps, and the battery's health and cycles; optionally the watts in the top bar.
# A machine shows only the readings it has. See CLAUDE.md here for how to look at
# it without a Pantheon session, and for the .deb.
#
# The stock indicator shows its icon only with a battery or a backlight, so a
# desktop such as raider has neither the icon nor these.
{
  flake.modules.nixos.pantheon-power = {
    key = "modules/desktop/pantheon-power";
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
                wingpanel-indicator-power = import ./_package.nix {
                  inherit lib;
                  power = pprev.wingpanel-indicator-power;
                };
              });
            })
          ];
        };
      })
    ];
  };
}
