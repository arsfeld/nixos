# Gradient CI's remote workers: host name -> worker ID (any fixed UUID). Read by the
# worker feature (modules/gradient-worker.nix), which gives each host its ID, and by the
# server on galactica (hosts/galactica/services/gradient.nix), which registers each one
# under team "server" with the token from `gradient-worker-token` in that host's sops
# file, also kept in galactica.yaml as `gradient-worker-<host>-token`. galactica is not
# listed: as the server host it runs Gradient's self-registering local worker.
{
  raider = "65ef5ccf-34aa-49f2-83b9-29869c99f0fa";
  basestar = "6082f91d-64c2-4713-a4ce-d2b52a41861b";
}
