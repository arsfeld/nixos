# T3 Code server on galactica: start and resume agent sessions in any folder
# of this machine from a browser or phone, without SSH, at
# https://galactica.bat-boa.ts.net:3773 (tailnet only). t3code.nix beside
# this file is something else: the public vhost for raider's server.
#
# Deliberately not given a public hostname: a session is a shell as
# arosenfeld, who has passwordless sudo on the machine holding the media,
# databases and backups. T3's own pairing is the only gate besides tailnet
# membership. Pair a device with a link from
#
#   t3code-pair --label phone
#
# good for 5 minutes, for a 30-day session. Agents use the login in
# ~/.claude, so run `claude` and `/login` here once by hand first.
#
# Unlike raider's (hosts/raider/t3code.nix, which explains T3's data
# directory, versions and auth), this is a system unit running as arosenfeld,
# not a user unit: its weights then count against the media services in
# system.slice, it starts at boot without lingering, and it can wait for
# /home, which is a nofail mount here.
{inputs, ...}: {
  configurations.nixos.galactica.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    port = 3773;
    home = config.users.users.arosenfeld.home;
    dataDir = "${home}/.t3-server";
    tailscale = lib.getExe config.services.tailscale.package;
    t3 = lib.getExe' inputs.llm-agents.packages.${pkgs.stdenv.hostPlatform.system}.t3code "t3";
  in {
    # The pinned CLI: the `t3` on PATH is the latest llm-agents build, and one
    # newer than the server refuses to touch its database.
    users.users.arosenfeld.packages = [
      (pkgs.writeShellScriptBin "t3code-pair" ''
        exec ${t3} auth pairing create --base-dir ${dataDir} \
          --base-url https://${config.networking.hostName}.${config.media.config.tsDomain}:${toString port} "$@"
      '')
    ];

    systemd.services.t3code = {
      description = "T3 Code server";
      after = ["network-online.target"];
      wants = ["network-online.target"];
      wantedBy = ["multi-user.target"];
      unitConfig.RequiresMountsFor = home;
      environment = {
        T3CODE_HOME = dataDir;
        # claude, codex, agy and friends as a terminal gets them:
        # home-manager installs into the user's nix profile.
        PATH = lib.mkForce "${home}/.nix-profile/bin:/run/wrappers/bin:/run/current-system/sw/bin";
      };
      serviceConfig = {
        User = "arosenfeld";
        # Loopback only: the host firewall is off, so any other bind is on
        # the LAN as well.
        ExecStart = "${t3} serve --host 127.0.0.1 --port ${toString port} --no-browser";
        WorkingDirectory = home;
        Restart = "always";
        RestartSec = 5;
        # Agents go down with the server.
        KillMode = "mixed";
        # The media stack and databases come first. Past MemoryMax, which the
        # server and all its agents share, the kernel kills one process and
        # the rest keep running.
        CPUWeight = 20;
        IOWeight = 20;
        MemoryMax = "8G";
        OOMPolicy = "continue";
        OOMScoreAdjust = 500;
      };
    };

    # HTTPS on the tailnet, on the same port number.
    systemd.services.t3code-serve = {
      description = "Expose T3 Code on the tailnet via tailscale serve";
      after = ["tailscaled.service" "network-online.target"];
      wants = ["tailscaled.service" "network-online.target"];
      wantedBy = ["multi-user.target"];
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
        ExecStart = "${tailscale} serve --bg --https=${toString port} http://127.0.0.1:${toString port}";
        # tailscaled keeps serve config in its own state; without this,
        # deleting the module would leave the port forwarding to nothing.
        ExecStop = "${tailscale} serve --https=${toString port} off";
        Restart = "on-failure";
        RestartSec = 10;
      };
    };
  };
}
