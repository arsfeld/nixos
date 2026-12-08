# https://gradient.arsfeld.one: Gradient CI's server (github.com/wavelens/gradient).
# It holds no Nix: workers clone, evaluate and build, and the server keeps the
# results in its binary cache under /var/lib/gradient. Workers: galactica's own
# local worker, plus the remote ones in modules/_gradient-workers.nix, all in
# team "server" and given to every new project. The worker side, and how CI
# work yields to everything else: modules/gradient-worker.nix.
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    ...
  }: let
    domain = config.media.config.domain;
    remoteWorkers = import ../../../_gradient-workers.nix;
  in {
    sops.secrets = let
      server.restartUnits = ["gradient-server.service"];
    in
      {
        gradient-jwt = server;
        gradient-crypt = server;
        # argon2id hash of `gradient-admin-password` (also in galactica.yaml, to log in).
        gradient-admin-password-hash = server;
      }
      // lib.mapAttrs' (host: _: lib.nameValuePair "gradient-worker-${host}-token" server) remoteWorkers;

    services.gradient = {
      enable = true;
      domain = "gradient.${domain}";
      # Remote workers dial ws://galactica.bat-boa.ts.net:3000/proto (the port is
      # repeated in gradient-worker.nix). Only tailscale0 is trusted here, so the
      # firewall keeps the port off the LAN; the public name goes through Caddy,
      # which proxies everything but /proto.
      listenAddr = "0.0.0.0";
      port = 3000;
      secrets = {
        jwtFile = config.sops.secrets.gradient-jwt.path;
        cryptFile = config.sops.secrets.gradient-crypt.path;
      };

      # The shared cluster in db.nix (PostgreSQL 19, which Gradient requires).
      # Not postgres.enable: that also retunes the whole cluster for Gradient,
      # synchronous_commit = off included, for every database on it.
      postgres.enable = false;

      # Gradient's own login, not Authelia: the API, the CLI and `nix` reading
      # the cache all need the hostname without a browser session.
      reverseProxy.caddy = {
        enable = true;
        useACMEHost = domain;
      };

      grantLocalWorkerToNewProjects = true;

      state = {
        users.arosenfeld = {
          email = "admin@${domain}";
          password_file = config.sops.secrets.gradient-admin-password-hash.path;
          superuser = true;
        };
        workers =
          lib.mapAttrs (host: id: {
            worker_id = id;
            team = "server";
            token_file = config.sops.secrets."gradient-worker-${host}-token".path;
          })
          remoteWorkers;
      };
    };

    services.postgresql = {
      ensureDatabases = ["gradient"];
      ensureUsers = [
        {
          name = "gradient";
          ensureDBOwnership = true;
        }
      ];
    };
    systemd.services.gradient-server = {
      after = ["postgresql.target"];
      requires = ["postgresql.target"];
    };
  };
}
