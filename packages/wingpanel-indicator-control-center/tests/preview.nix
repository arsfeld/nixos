# What tests/preview.sh runs in: the indicator's own build inputs plus a
# virtual display, a sound server and the simulated services' Python.
{pkgs}:
pkgs.mkShell {
  inputsFrom = [(import ../package.nix {inherit pkgs;})];
  packages = with pkgs; [
    dbus
    imagemagick
    pantheon.wingpanel-indicator-bluetooth # its settings schema
    pulseaudio
    xdotool
    xorg-server
    (python3.withPackages (p: [p.dbus-python p.pygobject3 p.python-dbusmock]))
  ];
  PREVIEW_DATA = pkgs.lib.makeSearchPath "share" (with pkgs.pantheon; [elementary-gtk-theme elementary-icon-theme]);
  PREVIEW_DBUS_CONFIG = "${pkgs.dbus}/share/dbus-1/session.conf";
  GDK_PIXBUF_MODULE_FILE = "${pkgs.librsvg}/${pkgs.gdk-pixbuf.moduleDir}.cache";
  FONTCONFIG_FILE = pkgs.makeFontsConf {fontDirectories = [pkgs.inter];};
}
