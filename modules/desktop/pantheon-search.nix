# Pantheon Search: one window for apps, files, calculations, settings, session
# actions and the clipboard history, after macOS' Spotlight, in place of
# elementary's Applications menu. Package: packages/pantheon-search, whose
# CLAUDE.md says how it works and how to look at it without a Pantheon session.
# Design: docs/superpowers/specs/2026-12-30-pantheon-search-design.md.
#
# Keys: a tap of Super, Alt+F2 or Super+Space opens it, Super+V opens the
# clipboard history. The first three are Gala's own bindings for the
# Applications menu, given a different command here; Super+V is grabbed by the
# service (its setting clipboard-shortcut). Super+Space and Super+Shift+Space
# switched the keyboard layout; both are cleared, because every Pantheon host has
# one layout. These are system defaults: a value in the user's own dconf
# database still wins.
#
# Wingpanel loads indicators only when it starts, so the panel button changes at
# the next login. The stock Applications menu is left out of it.
{
  flake.modules.nixos.pantheon-search = {
    key = "modules/desktop/pantheon-search";
    imports = [
      ({
        config,
        lib,
        pkgs,
        ...
      }: let
        search = pkgs.callPackage ../../packages/pantheon-search/package.nix {};
        toggle = "${lib.getExe search} toggle";
        none = lib.gvariant.mkEmptyArray lib.gvariant.type.string;
      in {
        config = lib.mkIf config.services.desktopManager.pantheon.enable {
          # Also what makes the service known to D-Bus.
          environment.systemPackages = [search];
          services.desktopManager.pantheon.extraWingpanelIndicators = [search.indicator];
          nixpkgs.overlays = [
            (_final: prev: {
              pantheon = prev.pantheon.overrideScope (_pfinal: pprev: {
                wingpanelIndicators =
                  lib.filter (indicator: lib.getName indicator != "wingpanel-applications-menu")
                  pprev.wingpanelIndicators;
              });
            })
          ];
          systemd.packages = [search];
          systemd.user.services.pantheon-search = {
            wantedBy = ["graphical-session.target"];
            # NixOS' minimal service PATH would reach every app started from here.
            environment.PATH = lib.mkForce null;
          };

          programs.dconf.profiles.user.databases = [
            {
              settings = {
                "io/elementary/desktop/wm/behavior" = {
                  overlay-action = toggle;
                  panel-main-menu-action = toggle;
                };
                "io/elementary/desktop/wm/keybindings" = {
                  panel-main-menu = ["<Super>space" "<Alt>F2"];
                  switch-input-source = none;
                  switch-input-source-backward = none;
                };
              };
            }
          ];
        };
      })
    ];
  };
}
