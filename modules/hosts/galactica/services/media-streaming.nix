# Media streaming services: Jellyfin, Plex, Stash, Kavita
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    ...
  }: let
    vars = config.media.config;
  in {
    config = {
      media.services.jellyfin = {
        port = 8096;
        container = {
          exposePort = 8096;
          mediaVolumes = true;
          devices = ["/dev/dri:/dev/dri"];
          environment = {
            JELLYFIN_PublishedServerUrl = "https://jellyfin.arsfeld.one";
          };
        };
        bypassAuth = true;
        tailscaleExposed = true;
      };

      media.services.plex = {
        port = 32400;
        container = {
          exposePort = 32400;
          mediaVolumes = true;
          network = "host";
          devices = ["/dev/dri:/dev/dri"];
          environment.VERSION = "latest";
        };
        tailscaleExposed = true;
      };

      media.services.stash = {
        # Probe-verified: root process writes /root/.stash owned by media (5000) and failed with EACCES without caps.
        # DAC_OVERRIDE: write dirs/files owned by another uid.
        # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
        container.hardening.caps = ["DAC_OVERRIDE" "FOWNER"];
        port = 9999;
        image = "stashapp/stash:latest";
        container = {
          exposePort = 9999;
          configDir = "/root/.stash";
          mediaVolumes = true;
          network = "host";
          devices = ["/dev/dri:/dev/dri"];
          # HLS and DASH live transcodes write their segments here, and Stash refuses them
          # ("cache dir is unset") without it. STASH_<KEY> overrides config.yml.
          environment.STASH_CACHE = "/root/.stash/cache";
          # Stash has no password of its own: Authelia guards stash.arsfeld.one. Without one,
          # Stash answers any client with a public IP 403 ("cannot be accessed from public IPs
          # when authentication is not configured"), and it takes that IP from the
          # X-Forwarded-For Caddy sets. v0.32.1 dropped the `dangerous_allow_public_without_auth`
          # opt-out for a `public_whitelist` of CIDRs, which only config.yml can set (Stash
          # binds just a fixed list of STASH_* variables), so the live
          # /var/data/stash/config.yml carries `public_whitelist: [0.0.0.0/0, "::/0"]`.
          # Plain IPs in that list are rejected in v0.32.1; use CIDRs.
        };
        tailscaleExposed = true;
      };
      systemd.tmpfiles.rules = ["d ${vars.configDir}/stash/cache 0755 ${vars.user} ${vars.group} -"];

      media.services.kavita = {
        port = 5000;
        container = {
          volumes = [
            "${vars.storageDir}/media/Manga:/data"
          ];
        };
        bypassAuth = true;
      };
    };
  };
}
