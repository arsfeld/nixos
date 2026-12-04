{
  configurations.nixos.galactica.module = {config, ...}: let
    vars = config.media.config;
  in {
    constellation.forgejo-runner = {
      url = "https://forgejo.${vars.domain}";
      # Registered 2026-05-29 as runner id 4; migrated from gitea-actions-runner's
      # /var/lib/gitea-runner/galactica/.runner for NixOS 26.11.
      uuid = "ac6a89f8-9db4-4eeb-9b30-799e9660e42e";
      capacity = 3;
    };
  };
}
