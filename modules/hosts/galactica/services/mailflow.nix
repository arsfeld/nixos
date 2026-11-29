# MailFlow: Gmail-like webmail with AI summaries at https://webmail.arsfeld.one.
# Design: docs/superpowers/specs/2026-11-28-mailflow-webmail-design.md
#
# Two containers. `webmail` is MailFlow's own Caddy, serving the app and proxying
# /api, /oauth, /auth/oidc, /ws and /carddav to `mailflow-api`, the Node
# backend, which has no gateway entry and is reached through its host port.
# The backend's database is the system PostgreSQL (in the nightly dump via
# ensureDatabases). Mail itself stays on Gmail/IMAP; OIDC providers and the AI
# provider live in MailFlow's database and are set in its admin UI.
{
  configurations.nixos.galactica.module = {config, ...}: let
    # Both images track :latest with watchImage, so each upstream release is
    # picked up without a commit. Frontend and backend are released together.
    version = "latest";
    apiPort = 9877;
    url = "https://webmail.arsfeld.one";
  in {
    sops.secrets.mailflow-env = {};

    media.services.webmail = {
      image = "ghcr.io/maathimself/mailflow-frontend:${version}";
      watchImage = true;
      port = 80;
      # Authelia stays in front until the local admin is registered: until then
      # whoever registers first becomes MailFlow's admin.
      bypassAuth = false;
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
          # galactica's Caddy, then MailFlow's frontend.
          TRUST_PROXY_HOPS = "2";
        };
        environmentFiles = [config.sops.secrets.mailflow-env.path];
        # No gateway entry: the frontend reaches it via host.containers.internal.
        extraOptions = ["--publish=${toString apiPort}:3000"];
      };
    };
  };
}
