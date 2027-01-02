# Media automation services: *arr stack, Autobrr, Flaresolverr, Pinchflat
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    ...
  }: let
    vars = config.media.config;
  in {
    config = {
      sops.secrets.autobrr-oidc-env.restartUnits = ["${config.virtualisation.oci-containers.backend}-autobrr.service"];

      media.services.radarr = {
        port = 7878;
        container = {
          # Disabled 2026-10-25 for CVE-2026-111497 (Brotli OOB write): .NET bundles an
          # unpatched Brotli. Re-enable once the image ships a fixed .NET runtime.
          enable = false;
          mediaVolumes = true;
        };
      };

      media.services.sonarr = {
        port = 8989;
        container = {
          # Disabled 2026-10-25 for CVE-2026-111497 (Brotli OOB write): see radarr.
          enable = false;
          mediaVolumes = true;
        };
      };

      # No login of their own: Authelia is all that guards bazarr and prowlarr, and their
      # pages hand out an admin API key. Keep both off bypassAuth.
      media.services.bazarr = {
        port = 6767;
        container = {
          mediaVolumes = true;
        };
      };

      media.services.prowlarr = {
        port = 9696;
        container = {
          exposePort = 9696;
        };
      };

      media.services.jackett = {
        port = 9117;
        container = {
          # Disabled 2026-10-25 for CVE-2026-111497 (Brotli OOB write): see radarr.
          enable = false;
        };
        bypassAuth = true;
      };

      media.services.autobrr = {
        # Probe-verified: root process writes /config owned by media (5000) and failed with EACCES without caps.
        # DAC_OVERRIDE: write dirs/files owned by another uid.
        # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
        container.hardening.caps = ["DAC_OVERRIDE" "FOWNER"];
        port = 7474;
        image = "ghcr.io/autobrr/autobrr:latest";
        container = {
          # Sign in with Authelia. The secret holds AUTOBRR__OIDC_CLIENT_SECRET and
          # AUTOBRR__OIDC_ALLOWED_EMAIL: autobrr has a single admin user, so without the
          # second every Authelia account would be one.
          environment = {
            AUTOBRR__OIDC_ENABLED = "true";
            AUTOBRR__OIDC_ISSUER = "https://auth.arsfeld.one";
            AUTOBRR__OIDC_CLIENT_ID = "autobrr";
            AUTOBRR__OIDC_REDIRECT_URL = "https://autobrr.arsfeld.one/api/auth/oidc/callback";
            AUTOBRR__OIDC_DISABLE_BUILT_IN_LOGIN = "false";
          };
          environmentFiles = [config.sops.secrets.autobrr-oidc-env.path];
        };
        bypassAuth = true;
      };

      # FlareSolverr — solves Cloudflare challenges for indexers. Internal only
      # (no gateway entry): an unauthenticated FlareSolverr is an abusable proxy
      # — /v1 fetches any URL through this host's IP — so it is not exposed
      # publicly. Mirrors the same decision on pegasus
      # (modules/hosts/pegasus/services/media.nix).
      #
      # Every client reaches it internally, never through a vhost: mydia is
      # host-networked on http://localhost:8191 (media-apps.nix), and prowlarr's
      # FlareSolverr indexer proxy points at http://host.containers.internal:8191/.
      # jackett has FlareSolverrUrl = null. Prowlarr's is the one to remember:
      # it lives in prowlarr.db, not in this repo, so grepping here shows no
      # reference and dropping the vhost (2026-08-27) looked safe. It was not —
      # the proxy still pointed at https://flaresolverr.arsfeld.one/, every
      # Cloudflare-gated indexer started failing on a 404, and it was repointed
      # to the internal endpoint on 2026-09-01. Same caveat as transmission: a
      # restore from a backup predating that reintroduces the dead URL.
      #
      # port = null drops the gateway entry, so the host port has to be published
      # explicitly (the media.services contract for gateway-less containers).
      # Published on 0.0.0.0, not 127.0.0.1, so bridge containers like prowlarr
      # can reach it at host.containers.internal:8191; the host firewall's
      # 22/80/443 allowlist keeps it off the public internet.
      media.services.flaresolverr = {
        port = null;
        image = "ghcr.io/flaresolverr/flaresolverr:latest";
        container = {
          configDir = null;
          extraOptions = ["--publish=8191:8191"];
        };
      };

      media.services.pinchflat = {
        # Probe-verified: root process writes /config owned by media (5000) and failed with EACCES without caps.
        # DAC_OVERRIDE: write dirs/files owned by another uid.
        # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
        container.hardening.caps = ["DAC_OVERRIDE" "FOWNER"];
        port = 8945;
        image = "ghcr.io/kieraneglin/pinchflat:latest";
        container = {
          volumes = [
            "${vars.storageDir}/media/Pinchflat:/downloads"
          ];
        };
      };
    };
  };
}
