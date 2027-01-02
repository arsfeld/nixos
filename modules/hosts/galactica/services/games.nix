# games (packages/games): browser games behind one homepage at https://games.arsfeld.one,
# installable as an app. Anyone may play; a guest's progress stays in their browser. Signing in
# with an Authelia login is optional and keeps it here, so a game carries on in any browser.
#
# Saves are /var/lib/games/<login>/<game>.json, backed up with the rest of /var/lib. The login
# is Authelia's Remote-User header, which the server trusts: it listens on loopback only, and
# Caddy drops any such header a visitor sends. auth.nix lets everything through except /login;
# on what it lets through, Authelia still names whoever is signed in. Shared ROMs (.nds for the
# DS emulator, .gb/.gbc cartridges for Gen1Recomp) live in /var/lib/games/roms (copied there on
# the host, not from nix) and are public. Fast-resume snapshots live in
# /var/lib/games/<login>/.nds-resume/.
{
  configurations.nixos.galactica.module = {
    lib,
    pkgs,
    ...
  }: let
    port = 8598;
  in {
    # host: the default (the hostname) resolves to 127.0.0.2 here.
    media.services.games = {
      inherit port;
      host = "127.0.0.1";
      # The gateway's own forward_auth would leave a visitor's headers in place; see below.
      bypassAuth = true;
    };

    # `route` keeps the order as written: strip first, then ask. Only pages, saves and /login
    # depend on who is asking, so the games' files are served without going through Authelia.
    services.caddy.virtualHosts."games.arsfeld.one".extraConfig = ''
      route {
        request_header -Remote-*
        @who path_regexp ^/(api/.*|login|[a-z0-9-]*/?)$
        forward_auth @who 127.0.0.1:9091 {
          uri /api/authz/forward-auth?authelia_url=https://auth.arsfeld.one
          header_up X-Forwarded-Method {method}
          header_up X-Forwarded-Proto {scheme}
          header_up X-Forwarded-Host {host}
          header_up X-Forwarded-Uri {uri}
          header_up X-Original-URL {scheme}://{host}{uri}
          copy_headers Remote-User
        }
      }
    '';

    systemd.services.games = {
      description = "games: homepage, games and saves";
      wantedBy = ["multi-user.target"];
      serviceConfig = {
        ExecStart = "${lib.getExe pkgs.games} --saves %S/games --roms %S/games/roms --port ${toString port} --logout-url https://auth.arsfeld.one/logout?rd=https%%3A%%2F%%2Fgames.arsfeld.one%%2F";
        DynamicUser = true;
        StateDirectory = "games";
        StateDirectoryMode = "0700";
        UMask = "0077";
        Restart = "always";
        RestartSec = "5s";
        CapabilityBoundingSet = "";
        LockPersonality = true;
        MemoryMax = "256M";
        NoNewPrivileges = true;
        PrivateDevices = true;
        ProtectClock = true;
        ProtectControlGroups = true;
        ProtectHome = true;
        ProtectKernelModules = true;
        ProtectKernelTunables = true;
        RestrictAddressFamilies = ["AF_INET" "AF_UNIX"];
        RestrictNamespaces = true;
        SystemCallFilter = ["@system-service"];
      };
    };
  };
}
