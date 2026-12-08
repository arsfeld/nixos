{
  configurations.nixos.raider.module = {config, ...}: {
    sops.secrets."tailscale-key".sopsFile = config.constellation.sops.commonSopsFile;

    # tsnsrv configuration for Tailscale node creation
    services.tsnsrv = {
      enable = true;
      separateProcesses = true; # Create individual systemd service per tsnsrv service
      prometheusAddr = "127.0.0.1:9099";
      defaults = {
        tags = ["tag:service"];
        authKeyPath = config.sops.secrets."tailscale-key".path;
        ephemeral = true;
      };
    };
  };
}
