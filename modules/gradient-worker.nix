# Gradient CI worker (nixpkgs' services.gradient.worker): evaluates and builds
# for the Gradient server on galactica, https://gradient.arsfeld.one. On
# galactica the server module turns this into its self-registering local
# worker; every other host is a remote worker listed in ./_gradient.nix
# and connects over the tailnet. The server side:
# hosts/galactica/services/gradient.nix.
#
# Gradient comes from nixpkgs, prebuilt on cache.nixos.org. Upstream's flake
# (github:wavelens/gradient) is newer, but it overlays its own build onto each
# host's package set, so every host compiled a patched Nix (with its test suite)
# and ~900 crates, again on every nixpkgs bump.
{
  flake.modules.nixos.gradient-worker = {
    config,
    lib,
    ...
  }: let
    remote = !config.services.gradient.enable;
    hostName = config.networking.hostName;
    gradient = import ./_gradient.nix;
    workers = gradient.remoteWorkers;
  in {
    key = "modules/gradient-worker";

    config = lib.mkMerge [
      {
        # Evaluation runs in gradient-worker, builds in nix-daemon. Neither stays
        # in system.slice: a CPUWeight there only orders a unit against other
        # system services, never against user.slice (the desktop), see
        # gaming.nix. As a top-level slice at weight 20 they take all idle
        # capacity but yield to the desktop and to services under contention.
        # The daemon also runs your own builds and deploys, so those yield too.
        # Weights only, no quota or memory cap.
        #
        # The daemon stays Determinate Nix. The worker's evaluator is embedded
        # in its binary, and the module's Nix fork is only on its PATH, for
        # system feature detection.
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
            message = "gradient-worker: ${hostName} has no worker ID in modules/_gradient.nix.";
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
          id = workers.${hostName} or null;
          # Over the tailnet, straight to the server's port: tailscale0 is
          # trusted on galactica, and /proto is not published through Caddy.
          serverUrl = "ws://galactica.bat-boa.ts.net:${toString gradient.serverPort}/proto";
          peersFile = config.sops.templates.gradient-worker-peers.path;
        };
      })
    ];
  };
}
