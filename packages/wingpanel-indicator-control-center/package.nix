# Control Center for Wingpanel: Wi-Fi, Bluetooth, power mode, Do Not Disturb
# and the like as tiles, brightness and volume sliders, the media player and
# the session buttons, in one popover.
# Added to Pantheon by modules/desktop/pantheon-control-center.nix.
{pkgs, ...}:
pkgs.stdenv.mkDerivation {
  pname = "wingpanel-indicator-control-center";
  version = "0.1.0";

  # Only the sources, so editing this file or CLAUDE.md does not rebuild it.
  src = pkgs.lib.fileset.toSource {
    root = ./.;
    fileset = pkgs.lib.fileset.unions [./meson.build ./src ./tests/TestModel.vala ./tests/preview.vala];
  };

  nativeBuildInputs = with pkgs; [meson ninja pkg-config vala];
  buildInputs = with pkgs; [
    glib
    gtk3
    libgee
    libnma
    libpulseaudio
    networkmanager
    pantheon.granite
    pantheon.wingpanel
    # Only for their settings schemas: nixpkgs' Wingpanel wrapper puts those of
    # every indicator's inputs on the panel's search path.
    gnome-settings-daemon
    pantheon.elementary-notifications
    pantheon.elementary-settings-daemon
  ];

  # Runs tests/TestModel.vala.
  doCheck = true;

  meta = {
    description = "Control Center for Wingpanel";
    license = pkgs.lib.licenses.gpl3Plus;
    platforms = pkgs.lib.platforms.linux;
  };
}
