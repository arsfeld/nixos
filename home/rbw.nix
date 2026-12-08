{
  pkgs,
  lib,
  ...
}: let
  inherit (pkgs.stdenv.hostPlatform) isLinux;
in {
  # Bitwarden CLI against the self-hosted Vaultwarden on galactica.
  programs.rbw = {
    enable = true;
    settings = {
      email = "arsfeld@gmail.com";
      base_url = "https://vault.arsfeld.one";
      lock_timeout = 3600;
      sync_interval = 3600;
      # pinentry-gnome3 falls back to curses without a display, so the same
      # setting works on the desktop and over SSH.
      pinentry =
        if isLinux
        then pkgs.pinentry-gnome3
        else pkgs.pinentry_mac;
    };
  };

  # rbw starts its agent on demand; running it as a user service instead keeps
  # it up from login and gives one place to look: `systemctl --user status
  # rbw-agent`. Each rbw call sends its own DISPLAY/WAYLAND_DISPLAY/tty with the
  # request, so pinentry opens where the caller is regardless of the agent's
  # environment. --no-daemonize keeps it in the foreground; its pid-file lock
  # stops a second, on-demand copy from starting alongside it.
  systemd.user.services.rbw-agent = lib.mkIf isLinux {
    Unit.Description = "rbw (Bitwarden) agent";
    Service = {
      ExecStart = "${pkgs.rbw}/bin/rbw-agent --no-daemonize";
      Restart = "on-failure";
    };
    Install.WantedBy = ["default.target"];
  };
}
