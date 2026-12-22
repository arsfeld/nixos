# Pantheon's login and lock screen (both are LightDM's elementary-greeter) on
# Wayland, with the monitor turned off when nobody is there.
#
# - LightDM starts a greeter under X unless its .desktop file says otherwise.
#   Upstream added that line in elementary/greeter#752, after the revision
#   nixpkgs ships. The next upstream steps (GTK 4, Gala as the greeter's
#   compositor) need Gala 9: when nixpkgs takes them the replacements below fail
#   the build, and this file wants a fresh look.
# - The greeter never blanked: a locked screen stayed lit for 40 hours. It runs
#   gsd-power, which blanks only once org.gnome.ScreenSaver reports active, and
#   nothing in the greeter session provides that. idle-blank.vala, added to the
#   greeter's session manager, does it instead, after 60 s without input.
# - compositor-wayland.patch fixes what only Wayland shows. The compositor never
#   registered Pantheon's shell protocol, so the panel was an ordinary window:
#   it sat mid-screen, and on some starts took the keyboard from the password
#   entry as it mapped, so typing went nowhere (see elementary/gala#2937). And
#   with "locate pointer" on, pressing Ctrl aborted the compositor, and the lock
#   screen with it (elementary/gala#2987).
#
# LightDM reads its configuration at startup, so a change here shows after a
# reboot. If the lock screen ever fails: `loginctl unlock-session <id>` over SSH.
# tests/pantheon-greeter-test.nix covers login, lock, blanking and unlock.
{
  flake.modules.nixos.pantheon-greeter = {
    key = "modules/desktop/pantheon-greeter/default";
    imports = [
      ({
        config,
        lib,
        ...
      }: {
        config = lib.mkIf config.services.desktopManager.pantheon.enable {
          # Pantheon locks the screen through LightDM; under any other display
          # manager locking from the UI does nothing.
          services.xserver.displayManager.lightdm.enable = true;

          nixpkgs.overlays = [
            (_final: prev: {
              pantheon = prev.pantheon.overrideScope (_pfinal: pprev: {
                elementary-greeter = pprev.elementary-greeter.overrideAttrs (old: {
                  patches = (old.patches or []) ++ [./compositor-wayland.patch];
                  postPatch =
                    (old.postPatch or "")
                    + ''
                      substituteInPlace data/io.elementary.greeter.desktop.in \
                        --replace-fail "Type=Application" "Type=Application
                      X-LightDM-Session-Type=wayland"

                      cp ${./idle-blank.vala} session-manager/IdleBlank.vala
                      substituteInPlace session-manager/meson.build \
                        --replace-fail "'main.vala'," "'main.vala', 'IdleBlank.vala',"
                      substituteInPlace session-manager/main.vala \
                        --replace-fail "new SettingsDaemon ();" "new SettingsDaemon (); var idle_blank = new IdleBlank ();"
                    '';
                });
              });
            })
          ];
        };
      })
    ];
  };
}
