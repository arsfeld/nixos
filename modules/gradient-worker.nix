# Gradient CI worker (github.com/wavelens/gradient): evaluates and builds for the
# Gradient server on galactica, https://gradient.arsfeld.one. On galactica the
# server's own module turns this into its self-registering local worker; every
# other host is a remote worker listed in ./_gradient-workers.nix and connects
# over the tailnet. The server side: hosts/galactica/services/gradient.nix.
{inputs, ...}: {
  flake.modules.nixos.gradient-worker = {
    config,
    lib,
    ...
  }: let
    remote = !config.services.gradient.enable;
    hostName = config.networking.hostName;
    workers = import ./_gradient-workers.nix;
  in {
    key = "modules/gradient-worker";
    imports = [inputs.gradient.nixosModules.default];

    config = lib.mkMerge [
      {
        # Evaluation runs in gradient-worker, builds in nix-daemon. Neither stays
        # in system.slice: a CPUWeight there only orders a unit against other
        # system services, never against user.slice (the desktop), see
        # gaming.nix. As a top-level slice at weight 20 they take all idle
        # capacity but yield to the desktop and to services under contention.
        # The daemon also runs your own builds and deploys, so those yield too.
        # Weights only, no quota or memory cap: the scheduler places builds by
        # each worker's free memory.
        #
        # build.metrics stays off. It would make Gradient's Nix fork the daemon
        # (its mkDefault loses to Determinate Nix's nix.package today, which is
        # what keeps the daemon Determinate's) and need build cgroups under
        # system.slice/nix-daemon.service. The eval patches are in the worker
        # binary itself, so the stock daemon is enough.
        services.gradient.worker.enable = true;
        systemd.slices.builds.sliceConfig = {
          CPUWeight = 20;
          IOWeight = 20;
        };
        systemd.services.nix-daemon.serviceConfig.Slice = "builds.slice";
        systemd.services.gradient-worker.serviceConfig.Slice = "builds.slice";
      }

      (lib.mkIf remote {
        assertions = [
          {
            assertion = workers ? ${hostName};
            message = "gradient-worker: ${hostName} has no worker ID in modules/_gradient-workers.nix.";
          }
        ];

        # `gradient-worker-token` is the same value as gradient-worker-<host>-token
        # in galactica.yaml. `*` answers the server's challenge for any peer ID,
        # which is right for a team worker owned by one person.
        sops.secrets.gradient-worker-token = {};
        sops.templates.gradient-worker-peers = {
          content = "*:${config.sops.placeholder.gradient-worker-token}\n";
          restartUnits = ["gradient-worker.service"];
        };

        services.gradient.worker = {
          id = workers.${hostName} or "";
          # Over the tailnet, straight to the server's port: tailscale0 is
          # trusted on galactica, and /proto is not published through Caddy.
          serverUrl = "ws://galactica.bat-boa.ts.net:3000/proto";
          peersFile = config.sops.templates.gradient-worker-peers.path;
        };
      })
    ];
  };
}
