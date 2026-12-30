# games (packages/games): Rillwork, Huefall, Wishfall, Tidebloom, Catchwork and
# Sunholm behind one homepage at https://games.arsfeld.one, installable as an app. Each person's saves live here, so a game
# carries on in whatever browser it is opened.
#
# Saves are /var/lib/games/<login>/<game>.json, backed up with the rest of /var/lib. The login
# is Authelia's Remote-User header, which the server trusts: it listens on loopback only.
#
# The browser fetches the app's manifest and icons without the login cookie, so auth.nix lets
# those through. They hold nothing private.
{
  configurations.nixos.galactica.module = {
    lib,
    pkgs,
    ...
  }: let
    port = 8598;
  in {
    # host: the default (the hostname) resolves to 127.0.0.2 here. Authelia-gated: no bypassAuth.
    media.services.games = {
      inherit port;
      host = "127.0.0.1";
    };

    systemd.services.games = {
      description = "games: homepage, games and saves";
      wantedBy = ["multi-user.target"];
      serviceConfig = {
        ExecStart = "${lib.getExe pkgs.games} --saves %S/games --port ${toString port}";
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
