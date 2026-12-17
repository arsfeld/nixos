# T3 Code (github.com/pingdotgg/t3code): a GUI for coding agents (claude,
# codex, agy, ...) on raider. Two ways in:
#
#   - The desktop app, `t3code-desktop`. home-manager already puts it and
#     `t3` on every host, as `nix run github:numtide/llm-agents.nix#t3code`
#     wrappers (llmAgentScripts in home/home.nix), so nothing here installs
#     it. It starts its own server on ~/.t3.
#   - An always-on server (this user unit) on ~/.t3-server, reachable from
#     other devices at https://raider.bat-boa.ts.net:3773 and publicly at
#     https://t3code.arsfeld.one behind Authelia (galactica's gateway).
#
# They use separate data directories on purpose. The desktop app refuses to
# open a T3 home that another server holds unless that server is a
# background service it installed itself (`t3 service install`), and this
# unit is not one. So threads started in one do not show up in the other.
# The desktop app can still add the server as a second environment by
# pairing with it.
#
# Auth is T3's own. Even from loopback, every API call without a session is
# rejected (401), so tailscale serve proxying everyone in from 127.0.0.1 does
# not let them in. A device gets in only with a pairing token, which the
# server prints when it starts and `t3code-pair` mints:
#
#   t3code-pair --label phone
#
# For the public vhost, mint a pairing link pointed at it (the helper uses the
# pinned CLI, so the server and CLI versions match):
#
#   t3code-pair-public --label phone
#
# Use that, not `t3 pair --base-dir ~/.t3-server`: the `t3` on PATH runs the
# latest llm-agents.nix, this unit the one in flake.lock, and a CLI newer
# than the server refuses to touch its database (ServerOwnsDatabaseError).
#
# The token is good for 5 minutes and grants the device a 30-day session.
# Treat it as a password: whoever holds a session runs agents as arosenfeld.
#
# T3 Connect is an alternative route through T3's relay/account instead of
# tailscale or the public vhost. Link/enable it against the same data dir:
#
#   t3code-connect link
#
# The relay client is nixpkgs' cloudflared, not a runtime download
# (T3CODE_CLOUDFLARED_PATH in the unit and the wrapper). Restart t3code
# afterwards to provision the tunnel. T3 Connect auth state lives in the
# userdata secret store under dataDir, so it persists across reboots.
{inputs, ...}: {
  configurations.nixos.raider.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    port = 3773;
    tailnetPort = 8444;
    publicUrl = "https://t3code.arsfeld.one";
    home = config.users.users.arosenfeld.home;
    dataDir = "${home}/.t3-server";
    # The same build as the wrappers, from flake.lock: nixpkgs' lags months.
    t3code = inputs.llm-agents.packages.${pkgs.stdenv.hostPlatform.system}.t3code;
    t3 = lib.getExe' t3code "t3";
    cloudflared = lib.getExe pkgs.cloudflared;
  in {
    users.users.arosenfeld.packages = [
      (pkgs.writeShellScriptBin "t3code-connect" ''
        exec env T3CODE_CLOUDFLARED_PATH=${cloudflared} ${t3} connect --base-dir ${dataDir} "$@"
      '')
      (pkgs.writeShellScriptBin "t3code-pair" ''
        exec ${t3} pair --base-dir ${dataDir} "$@"
      '')
      (pkgs.writeShellScriptBin "t3code-pair-public" ''
        exec ${t3} auth pairing create --base-dir ${dataDir} --base-url ${publicUrl} "$@"
      '')
    ];

    # Based on the unit `t3 service install` writes, which runs a launcher
    # from its own downloaded runtime rather than `t3 serve`.
    systemd.user.services.t3code = {
      description = "T3 Code server";
      unitConfig = {
        ConditionUser = "arosenfeld";
        StartLimitIntervalSec = 300;
        StartLimitBurst = 5;
      };
      wantedBy = ["default.target"];
      environment = {
        T3CODE_HOME = dataDir;
        # Use nixpkgs' cloudflared for T3 Connect instead of its managed download.
        T3CODE_CLOUDFLARED_PATH = cloudflared;
        # claude, codex, agy and friends as a terminal gets them:
        # home-manager installs into the user's nix profile.
        PATH = lib.mkForce "${home}/.nix-profile/bin:/run/wrappers/bin:/run/current-system/sw/bin";
      };
      serviceConfig = {
        # Loopback only: raider's firewall is off, so any other bind is on
        # the LAN as well. Its own `--tailscale-serve` is left off because
        # the serve config below is declared here instead.
        ExecStart = "${t3} serve --host 127.0.0.1 --port ${toString port} --no-browser";
        WorkingDirectory = home;
        Restart = "always";
        RestartSec = 5;
        # Upstream's choices: the agents it spawns go down with it, and the
        # kernel's OOM killer picks an agent before the server.
        KillMode = "mixed";
        OOMPolicy = "continue";
        OOMScoreAdjust = 100;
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
        ExecStart = "${config.services.tailscale.package}/bin/tailscale serve --bg --https=${toString port} http://127.0.0.1:${toString port}";
        # tailscaled keeps serve config in its own state; without this,
        # deleting the module would leave the port forwarding to nothing.
        ExecStop = "${config.services.tailscale.package}/bin/tailscale serve --https=${toString port} off";
        Restart = "on-failure";
        RestartSec = 10;
      };
    };

    # Raw TCP for galactica's gateway (galactica/services/t3code.nix). Not an
    # HTTP serve handler: those route on Host and answer 404 for
    # t3code.arsfeld.one, and the gateway cannot rewrite Host.
    systemd.services.t3code-serve-tcp = {
      description = "Expose T3 Code to galactica's gateway via tailscale serve";
      after = ["tailscaled.service" "network-online.target"];
      wants = ["tailscaled.service" "network-online.target"];
      wantedBy = ["multi-user.target"];
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
        ExecStart = "${config.services.tailscale.package}/bin/tailscale serve --bg --tcp=${toString tailnetPort} tcp://127.0.0.1:${toString port}";
        ExecStop = "${config.services.tailscale.package}/bin/tailscale serve --tcp=${toString tailnetPort} off";
        Restart = "on-failure";
        RestartSec = 10;
      };
    };
  };
}
