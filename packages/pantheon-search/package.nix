# Pantheon Search: a launcher with a clipboard history, in place of
# elementary's Applications menu. A GTK 4 service that owns the window and
# watches the clipboard, the Wingpanel indicator that opens it, and
# `pantheon-search`, the command keyboard shortcuts run. CLAUDE.md here says
# how it works and how to look at it without a Pantheon session.
# Added to Pantheon by modules/desktop/pantheon-search.nix.
{pkgs, ...}:
pkgs.stdenv.mkDerivation {
  pname = "pantheon-search";
  version = "0.1.0";

  # Only the sources, so editing this file or CLAUDE.md does not rebuild it.
  src = pkgs.lib.fileset.toSource {
    root = ./.;
    fileset = pkgs.lib.fileset.unions [./meson.build ./meson_options.txt ./src ./protocol ./data ./tests/TestCore.vala];
  };

  # Apart, because NixOS merges the whole of every indicator's output into its
  # Wingpanel, and that build fails on a package with a systemd unit.
  outputs = ["out" "indicator"];
  postInstall = "moveToOutput lib/wingpanel $indicator";

  mesonFlags = ["-Dqalc=${pkgs.lib.getExe' pkgs.libqalculate "qalc"}"];

  nativeBuildInputs = with pkgs; [meson ninja pkg-config vala glib wayland-scanner wrapGAppsHook4];
  buildInputs = with pkgs; [
    gtk4
    pantheon.granite7
    wayland
    libx11
    # File type icons: GTK's own SVG renderer draws many of elementary's blank.
    librsvg
    # The indicator is loaded by Wingpanel, a GTK 3 program.
    gtk3
    libgee
    pantheon.wingpanel
    # Only for their settings schemas: dark style, Do Not Disturb and the panel's transparency.
    pantheon.elementary-settings-daemon
    pantheon.elementary-notifications
  ];

  # Runs tests/TestCore.vala.
  doCheck = true;

  meta = {
    description = "Launcher with clipboard history for Pantheon";
    license = pkgs.lib.licenses.gpl3Plus;
    mainProgram = "pantheon-search";
    platforms = pkgs.lib.platforms.linux;
  };
}
