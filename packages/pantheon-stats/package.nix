# Stats for Pantheon, after macOS' Stats: the processor, memory and network in
# the top bar, each with the widgets and popover you choose, and an app to look
# at them and set them up. Added to Pantheon by modules/desktop/pantheon-stats.nix.
{pkgs, ...}:
pkgs.stdenv.mkDerivation {
  pname = "pantheon-stats";
  version = "0.1.0";

  # Only the sources, so editing this file or CLAUDE.md does not rebuild it.
  src = pkgs.lib.fileset.toSource {
    root = ./.;
    fileset = pkgs.lib.fileset.unions [./meson.build ./data ./src ./vapi ./tests/TestSources.vala];
  };

  nativeBuildInputs = with pkgs; [
    desktop-file-utils
    gettext
    glib
    gtk4 # gtk4-update-icon-cache
    meson
    ninja
    pkg-config
    vala
    wrapGAppsHook4
  ];
  buildInputs = with pkgs; [
    glib
    gtk3 # the panel
    gtk4 # the app
    libgee
    pantheon.granite # Wingpanel's
    pantheon.granite7
    pantheon.wingpanel
  ];

  # Runs tests/TestSources.vala.
  doCheck = true;

  meta = {
    description = "System statistics in Pantheon's top bar, and an app to choose them";
    mainProgram = "io.github.arsfeld.stats";
    license = pkgs.lib.licenses.gpl3Plus;
    platforms = pkgs.lib.platforms.linux;
  };
}
