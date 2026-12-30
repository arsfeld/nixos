# What preview.sh runs in: the package as built for the hosts and a virtual display.
{pkgs}: let
  stats = pkgs.callPackage ../package.nix {};
in
  pkgs.mkShell {
    inputsFrom = [stats];
    packages = with pkgs; [dbus imagemagick python3 xorg-server];
    PREVIEW_PLUGINS = "${stats}/lib/wingpanel";
    PREVIEW_APP = "${stats}/bin/io.github.arsfeld.stats";
    PREVIEW_SCHEMAS = "${stats}/share/gsettings-schemas/${stats.name}";
    PREVIEW_DATA = "${stats}/share:" + pkgs.lib.makeSearchPath "share" (with pkgs.pantheon; [elementary-gtk-theme elementary-icon-theme]);
    PREVIEW_DBUS_CONFIG = "${pkgs.dbus}/share/dbus-1/session.conf";
    GDK_PIXBUF_MODULE_FILE = "${pkgs.librsvg}/${pkgs.gdk-pixbuf.moduleDir}.cache";
    FONTCONFIG_FILE = pkgs.makeFontsConf {fontDirectories = [pkgs.inter];};
  }
