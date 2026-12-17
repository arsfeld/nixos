# https://gradient.arsfeld.one: Gradient CI's server (nixpkgs' services.gradient).
# It holds no Nix: workers clone, evaluate and build, and the server keeps the
# results in its binary cache under /var/lib/gradient. Workers: galactica's own
# local worker, plus the remote ones in modules/_gradient.nix, all in
# team "server", which the module gives to every new project. The worker side,
# and how CI work yields to everything else: modules/gradient-worker.nix.
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    ...
  }: let
    cfg = config.services.gradient;
    domain = config.media.config.domain;
    gradient = import ../../../_gradient.nix;
    inherit (gradient) remoteWorkers;
    port = gradient.serverPort;
  in {
    sops.secrets = let
      server.restartUnits = ["gradient-server.service"];
    in
      {
        gradient-jwt = server;
        gradient-crypt = server;
        # argon2id hash of `gradient-admin-password` (also in galactica.yaml, to log in).
        gradient-admin-password-hash = server;
        gradient-project-nixos-ssh-key = server;
        gradient-cache-nixos-signing-key = server;
      }
      // lib.mapAttrs' (host: _: lib.nameValuePair "gradient-worker-${host}-token" server) remoteWorkers;

    services.gradient = {
      enable = true;
      domain = "gradient.${domain}";
      secrets = {
        jwtFile = config.sops.secrets.gradient-jwt.path;
        cryptFile = config.sops.secrets.gradient-crypt.path;
      };

      environmentVariables = {
        # Remote workers dial ws://galactica.bat-boa.ts.net:<port>/proto. Only
        # tailscale0 is trusted here, so the firewall keeps the port off the
        # LAN; the public name goes through Caddy below, which does not proxy
        # /proto.
        GRADIENT_LISTEN_ADDR = "0.0.0.0";
        GRADIENT_PORT = port;
        # The shared cluster in db.nix (PostgreSQL 19; Gradient needs 18 or
        # newer), over the socket with peer auth.
        GRADIENT_DATABASE_URL = "postgresql://gradient@localhost/gradient?host=/run/postgresql";
      };

      # The module only knows nginx; galactica serves through Caddy.
      nginx.enable = false;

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

        # This repo, cloned over HTTPS (it is public; the SSH key is required
        # by the schema and unused). Team "server" is granted explicitly: its
        # new_projects default applies to projects made in the UI, not here.
        projects.nixos = {
          created_by = "arosenfeld";
          private_key_file = config.sops.secrets.gradient-project-nixos-ssh-key.path;
          teams = [
            {
              team = "server";
              workers = true;
              users = false;
            }
          ];
        };

        # Workers take jobs only from projects with a cache to write to.
        # Public key: gradient-nixos:VZHeIdKWJVlRhaU+tYlUGtmAYQGZDwIAzkfgUS6EEX4=
        # Setting upstream_caches replaces the cache.nixos.org default.
        caches.nixos = {
          created_by = "arosenfeld";
          signing_key_file = config.sops.secrets.gradient-cache-nixos-signing-key.path;
          projects = [{name = "nixos";}];
          max_storage_gb = 50;
          upstream_caches =
            lib.mapAttrsToList (url: public_key: {
              type = "external";
              display_name = lib.removePrefix "https://" url;
              inherit url public_key;
            }) {
              "https://cache.nixos.org" = "cache.nixos.org-1:6NCHdD59X431o0gWypbMrAURkbJ16ZPMQFGspcDShjY=";
              "https://cache.arsfeld.dev" = "cache.arsfeld.dev-1:rf7PgrG/BVE3llOcYdiP0hNqIvOSvIQoz7zoH1kt1d8=";
            };
        };

        # A small first target: the standalone home-manager configuration.
        tasks.home-manager = {
          project = "nixos";
          created_by = "arosenfeld";
          repository = "https://github.com/arsfeld/nixos.git";
          wildcard = ["legacyPackages.x86_64-linux.homeConfigurations.arosenfeld.activationPackage"];
          triggers = [
            {
              type = "polling";
              config = {
                interval_secs = 300;
                branch = "master";
              };
            }
          ];
        };
      };
    };

    # Gradient's own login, not Authelia: the API, the CLI and `nix` reading
    # the cache all need the hostname without a browser session. The paths
    # mirror the module's nginx vhost, minus /proto.
    services.caddy.virtualHosts."gradient.${domain}" = {
      useACMEHost = domain;
      extraConfig = ''
        @server path /api/* /cache/*
        handle @server {
          reverse_proxy 127.0.0.1:${toString port} {
            flush_interval -1
          }
        }
        handle {
          root * ${cfg.packages.frontend}/share/gradient-frontend
          try_files {path} /index.html
          file_server
        }
      '';
    };

    services.postgresql = {
      # Gradient refuses to run below 256: its graph writes hold an advisory
      # lock per shared build and dependency. 1024 is what its own
      # postgres.enable would set; it costs a little shared memory, cluster-wide.
      settings.max_locks_per_transaction = 1024;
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
