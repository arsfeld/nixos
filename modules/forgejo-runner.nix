# Constellation Forgejo Actions runner module
#
# Runs a Forgejo Actions runner against the configured Forgejo instance.
# services.forgejo-runner (NixOS 26.11+) takes an already-registered runner's
# UUID and token, not a registration token: register once with
# `forgejo-runner register`, put the UUID in `uuid` and the token, alone on one
# line, in the host's `forgejo-runner-token` sops secret.
{
  flake.modules.nixos.forgejo-runner = {
    key = "modules/forgejo-runner";
    imports = [
      ({
        pkgs,
        lib,
        config,
        ...
      }: let
        cfg = config.constellation.forgejo-runner;
      in {
        options.constellation.forgejo-runner = {
          name = lib.mkOption {
            type = lib.types.str;
            default = config.networking.hostName;
            description = "Instance name; also the runner's state directory under /var/lib/forgejo-runner.";
          };

          uuid = lib.mkOption {
            type = lib.types.str;
            description = "UUID of the registered runner (the `uuid` field of its `.runner` file).";
          };

          url = lib.mkOption {
            type = lib.types.str;
            example = "https://forgejo.example.com";
            description = "Forgejo server URL the runner registers with.";
          };

          capacity = lib.mkOption {
            type = lib.types.int;
            default = 2;
            description = "Maximum concurrent jobs accepted by this runner.";
          };

          labels = lib.mkOption {
            type = lib.types.listOf lib.types.str;
            default = [
              "ubuntu-latest:docker://node:20-bookworm"
              "nix:docker://nixos/nix:latest"
              "native:host"
            ];
            description = "Runner labels advertised to Forgejo for job matching.";
          };
        };

        config = {
          sops.secrets.forgejo-runner-token = {};

          services.forgejo-runner.instances.${cfg.name} = {
            enable = true;
            settings = {
              runner = {
                inherit (cfg) labels capacity;
              };
              container.network = "host";
              server.connections.default = {inherit (cfg) url uuid;};
            };
            secrets.server.connections.default.token_url = config.sops.secrets.forgejo-runner-token.path;
          };
        };
      })
    ];
  };
}
