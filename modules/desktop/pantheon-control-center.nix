# Control Center in Pantheon's Wingpanel, after macOS' and GNOME's Quick
# Settings: one popover with Wi-Fi, Bluetooth, power mode, Do Not Disturb, dark
# style, Night Light, keep awake and microphone tiles, brightness and volume
# sliders, the media player and the session buttons.
# Package: packages/wingpanel-indicator-control-center (its CLAUDE.md says how
# to look at it without a Pantheon session).
#
# It hides the icon of elementary's own Quick Settings, but that indicator has
# to stay installed: its plugin owns the log-out and shut-down dialogs, which
# this one's session buttons bring up.
#
# Gated on the upstream option rather than constellation.*, so the VM test
# (tests/pantheon-control-center-test.nix) can import this module alone;
# callPackage rather than the flake overlay's attribute for the same reason.
{
  flake.modules.nixos.pantheon-control-center = {
    key = "modules/desktop/pantheon-control-center";
    imports = [
      ({
        config,
        lib,
        pkgs,
        ...
      }: {
        config = lib.mkIf config.services.desktopManager.pantheon.enable {
          services.desktopManager.pantheon.extraWingpanelIndicators = [
            (pkgs.callPackage ../../packages/wingpanel-indicator-control-center/package.nix {})
          ];
        };
      })
    ];
  };
}
