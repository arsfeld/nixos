# What preview.sh runs in: the indicator as built for the hosts, a virtual
# display, and Python for the simulated services.
{pkgs}: let
  power = import ../_package.nix {
    inherit (pkgs) lib;
    power = pkgs.pantheon.wingpanel-indicator-power;
  };
in
  pkgs.mkShell {
    inputsFrom = [power];
    packages = with pkgs; [
      bubblewrap
      dbus
      imagemagick
      xorg-server
      (python3.withPackages (p: [p.dbus-python p.pygobject3]))
    ];
    PREVIEW_INDICATOR = "${power}/lib/wingpanel/libpower.so";
    PREVIEW_SCHEMAS = "${power}/share/gsettings-schemas/${power.name}";
    PREVIEW_DATA = pkgs.lib.makeSearchPath "share" (with pkgs.pantheon; [elementary-gtk-theme elementary-icon-theme]);
    PREVIEW_DBUS_CONFIG = "${pkgs.dbus}/share/dbus-1/session.conf";
    GDK_PIXBUF_MODULE_FILE = "${pkgs.librsvg}/${pkgs.gdk-pixbuf.moduleDir}.cache";
    FONTCONFIG_FILE = pkgs.makeFontsConf {fontDirectories = [pkgs.inter];};
  }
