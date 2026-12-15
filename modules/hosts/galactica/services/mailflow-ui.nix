# mailflow-ui (packages/mailflow-ui): our own reading-and-triage UI over MailFlow's API, at
# https://webmail.arsfeld.one/next/. MailFlow itself (mailflow.nix) is untouched and keeps
# serving everything else on the host.
# Spec: docs/superpowers/specs/2026-12-15-mailflow-ui-design.md
#
# Why a path on MailFlow's host and not a hostname of its own: MailFlow's session cookie is
# scoped to this host, its websocket refuses any origin but APP_URL, and its OIDC callback
# returns to APP_URL. On the same origin the UI shares the existing session and needs no
# login of its own.
#
# The block is appended to the vhost the media gateway generates for `webmail`. Caddy sorts
# handle_path ahead of the gateway's reverse_proxy, and file_server answers the request, so
# /next/ never reaches MailFlow.
{
  configurations.nixos.galactica.module = {
    config,
    pkgs,
    ...
  }: {
    services.caddy.virtualHosts."webmail.${config.media.config.domain}".extraConfig = ''
      redir /next /next/ 308
      handle_path /next/* {
        root * ${pkgs.mailflow-ui}
        # Hashed assets never change; index.html must be re-read to pick up a new build.
        header /assets/* Cache-Control "public, max-age=31536000, immutable"
        header /index.html Cache-Control "no-cache"
        try_files {path} /index.html
        file_server
      }
    '';
  };
}
