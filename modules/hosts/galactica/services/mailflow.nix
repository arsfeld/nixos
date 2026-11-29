# MailFlow: Gmail-like webmail with AI summaries at https://webmail.arsfeld.one.
# Design: docs/superpowers/specs/2026-11-28-mailflow-webmail-design.md
#
# Two containers. `webmail` is MailFlow's own Caddy, serving the app and proxying
# /api, /oauth, /auth/oidc, /ws and /carddav to `mailflow-api`, the Node
# backend, which has no gateway entry and is reached through its host port.
# The backend's database is the system PostgreSQL (in the nightly dump via
# ensureDatabases). Mail itself stays on Gmail/IMAP.
#
# MailFlow keeps its admin account, OIDC providers and AI provider in its
# database, not in env vars, so mailflow-setup (_mailflow/setup.py) puts them
# there through the API after every backend start. It runs before the public
# frontend starts: the first registration becomes admin, so it must be ours.
# Mail accounts are added by hand in the UI.
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    # Both images track :latest with watchImage, so each upstream release is
    # picked up without a commit. Frontend and backend are released together.
    version = "latest";
    apiPort = 9877;
    # podman's default bridge gateway (host.containers.internal inside the
    # frontend). The backend is published only here: on 0.0.0.0, tailnet and LAN
    # peers could reach it past the frontend and, with TRUST_PROXY_HOPS=2, pick
    # their own X-Forwarded-For to dodge the login rate limit.
    bridge = "10.88.0.1";
    url = "https://webmail.arsfeld.one";
    backend = config.virtualisation.oci-containers.backend;
    apiUnit = "${backend}-mailflow-api.service";
  in {
    sops.secrets.mailflow-env = {};
    # A copy of the `mailflow` client secret inside authelia-secrets.
    sops.secrets.mailflow-oidc-secret = {};
    # The local admin's password: the fallback login when Authelia is down.
    sops.secrets.mailflow-admin-password = {};

    systemd.services.mailflow-setup = {
      description = "Configure MailFlow's admin, Authelia sign-in and AI";
      after = [apiUnit];
      requires = [apiUnit];
      # Re-run whenever the backend (re)starts, e.g. after an image update.
      # Ordered before the frontend but only wanted by it: a Requires= would
      # stop the frontend with every backend restart and never start it again.
      wantedBy = ["multi-user.target" apiUnit "${backend}-webmail.service"];
      before = ["${backend}-webmail.service"];
      environment = {
        MAILFLOW_API = "http://${bridge}:${toString apiPort}";
        MAILFLOW_ADMIN = "alex@rosenfeld.one"; # alex's email in LLDAP
        MAILFLOW_OIDC_SLUG = "authelia";
        MAILFLOW_OIDC_ISSUER = "https://auth.arsfeld.one";
        MAILFLOW_OIDC_CLIENT_ID = "mailflow";
        MAILFLOW_AI_BASE_URL = "https://openrouter.ai/api/v1";
        MAILFLOW_AI_MODEL = "deepseek/deepseek-v4.1-flash";
      };
      serviceConfig = {
        Type = "oneshot";
        RemainAfterExit = true;
        DynamicUser = true;
        LoadCredential = [
          "admin-password:${config.sops.secrets.mailflow-admin-password.path}"
          "oidc-secret:${config.sops.secrets.mailflow-oidc-secret.path}"
          "openrouter-key:${config.sops.secrets.openrouter-api-key.path}"
        ];
        ExecStart = "${pkgs.python3}/bin/python3 -I ${./_mailflow/setup.py}";
      };
    };

    # The first account to register becomes admin, so the public frontend must
    # never start on a database without one (fresh install or restore where
    # mailflow-setup failed): it is only ordered after setup, not bound to it.
    systemd.services."${backend}-webmail".serviceConfig.ExecStartPre = lib.mkBefore [
      (pkgs.writeShellScript "mailflow-require-admin" ''
        n=$(${pkgs.util-linux}/bin/runuser -u postgres -- \
          ${config.services.postgresql.package}/bin/psql -d mailflow -tAc \
          'select count(*) from users where is_admin' 2>/dev/null)
        [ "''${n:-0}" -gt 0 ] || { echo "MailFlow has no admin yet; not exposing registration"; exit 1; }
      '')
    ];

    media.services.webmail = {
      image = "ghcr.io/maathimself/mailflow-frontend:${version}";
      watchImage = true;
      port = 80;
      # MailFlow signs in through Authelia itself (OIDC); a forward-auth redirect
      # in front would break the PWA, web push and CardDAV.
      bypassAuth = true;
      container = {
        configDir = null;
        # Without it: "listening on :80: listen tcp :80: bind: permission denied".
        hardening.caps = ["NET_BIND_SERVICE"];
        environment = {
          # galactica's Caddy holds TLS.
          TLS_MODE = "off";
          BACKEND_HOST = "host.containers.internal";
          BACKEND_PORT = toString apiPort;
        };
      };
    };

    media.services.mailflow-api = {
      image = "ghcr.io/maathimself/mailflow-backend:${version}";
      watchImage = true;
      database.postgres.name = "mailflow";
      container = {
        configDir = null;
        environment = {
          NODE_ENV = "production";
          PORT = "3000";
          APP_URL = url;
          FRONTEND_URL = url;
          # cloudflared, galactica's Caddy (which trusts loopback), then MailFlow's
          # frontend. Tailnet clients skip cloudflared; the extra hop then lands
          # on the leftmost address, which the gateway wrote itself.
          TRUST_PROXY_HOPS = "3";
        };
        environmentFiles = [config.sops.secrets.mailflow-env.path];
        # No gateway entry: the frontend reaches it via host.containers.internal.
        extraOptions = ["--publish=${bridge}:${toString apiPort}:3000"];
      };
    };
  };
}
