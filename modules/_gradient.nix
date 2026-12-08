# Gradient CI, shared by the worker feature (modules/gradient-worker.nix) and the
# server on galactica (hosts/galactica/services/gradient.nix).
{
  # The server's port on galactica. Remote workers dial it over the tailnet.
  # Not 3000: eufy-sdk-bridge publishes 127.0.0.1:3000.
  serverPort = 8597;

  # Remote workers: host name -> worker ID (any fixed UUID). The server registers
  # each one under team "server" with the token from `gradient-worker-token` in
  # that host's sops file, also kept in galactica.yaml as
  # `gradient-worker-<host>-token`. galactica is not listed: as the server host it
  # runs Gradient's self-registering local worker.
  remoteWorkers = {
    raider = "65ef5ccf-34aa-49f2-83b9-29869c99f0fa";
    basestar = "6082f91d-64c2-4713-a4ce-d2b52a41861b";
  };
}
