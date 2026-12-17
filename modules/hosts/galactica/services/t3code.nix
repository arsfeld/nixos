# https://t3code.arsfeld.one: T3 Code's web UI, which runs on raider.
# Gateway-only, behind Authelia; raider's tailscale serve forwards :8444
# raw TCP to T3 Code on loopback. Why it is built this way and how to pair:
# modules/hosts/raider/t3code.nix.
{
  configurations.nixos.galactica.module = {config, ...}: {
    media.services.t3code = {
      host = "raider.bat-boa.ts.net";
      port = 8444;
    };
  };
}
