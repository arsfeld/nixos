# Media applications: Ohdio, Qui, Mydia
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    vars = config.media.config;
    pia = config.constellation.pia;
    mydiaVpnEnv = "/run/mydia/vpn.env";
  in {
    config = lib.mkMerge [
      {
        sops.secrets.ohdio-env.mode = "0444";
        sops.secrets.qui-oidc-env.mode = "0444";
        sops.secrets.mydia-env.mode = "0444";

        # Settings for the sideloaded Assistant plugin. Mydia applies them at
        # startup (and saves them to its database); the key is the same
        # OpenRouter key plab uses. Users can switch models on the page.
        sops.templates.mydia-assistant-env.content = ''
          PLUGIN_0_SLUG=assistant-openai
          PLUGIN_0_SETTINGS=${builtins.toJSON {
            provider = "OpenRouter";
            api_key = config.sops.placeholder.openrouter-api-key;
            model = "deepseek/deepseek-v4.1-flash";
            model_choice = "Users can choose";
          }}
        '';
        # The env file path never changes, so a new model or key would not
        # restart the container on its own.
        sops.templates.mydia-assistant-env.restartUnits = ["${config.virtualisation.oci-containers.backend}-mydia.service"];

        # Credentials for the garage storage backend (garage.nix).
        sops.templates.mydia-s3-env.content = ''
          STORAGE_BACKEND_1_ACCESS_KEY_ID=${config.sops.placeholder.garage-mydia-access-key-id}
          STORAGE_BACKEND_1_SECRET_ACCESS_KEY=${config.sops.placeholder.garage-mydia-secret-access-key}
        '';
        sops.templates.mydia-s3-env.restartUnits = ["${config.virtualisation.oci-containers.backend}-mydia.service"];
      }

      {
        media.services.ohdio = {
          # Hardened run matched control behaviour; entrypoint lines read.
          # CHOWN: 'chown -R ohdio:ohdio /config /app'.
          # DAC_OVERRIDE: useradd/usermod/groupmod edit /etc files, writes /config owned by media.
          # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
          # SETUID, SETGID: 'exec gosu ohdio "$@"' (hardened exit 10 without them).
          container.hardening.caps = ["CHOWN" "DAC_OVERRIDE" "FOWNER" "SETUID" "SETGID"];
          port = 4000;
          image = "ghcr.io/arsfeld/ohdio:latest";
          container = {
            environment = {
              PHX_HOST = "ohdio.arsfeld.one";
              PORT = "4000";
              MIX_ENV = "prod";
              DATABASE_PATH = "/config/db/ohdio_prod.db";
              STORAGE_PATH = "/config/downloads";
              MAX_CONCURRENT_DOWNLOADS = "3";
              CHECK_ORIGIN = "https://ohdio.arsfeld.one,https://ohdio.bat-boa.ts.net";
            };
            environmentFiles = [
              config.sops.secrets.ohdio-env.path
            ];
          };
          # No bypassAuth: ohdio has no login of its own.
        };
      }

      {
        media.services.qui = {
          # Hardened run matched control behaviour; entrypoint lines read.
          # CHOWN: entrypoint chowns anything in /config not owned by PUID:PGID.
          # DAC_OVERRIDE: adduser edits /etc, /config owned by media.
          # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
          # SETUID, SETGID: su-exec to PUID/PGID ('su-exec: setgroups(): Operation not permitted' seen).
          container.hardening.caps = ["CHOWN" "DAC_OVERRIDE" "FOWNER" "SETUID" "SETGID"];
          port = 7476;
          image = "ghcr.io/autobrr/qui";
          container = {
            environment = {
              QUI__HOST = "0.0.0.0";
              QUI__PORT = "7476";
              QUI__OIDC_ENABLED = "true";
              QUI__OIDC_ISSUER = "https://auth.arsfeld.one";
              QUI__OIDC_CLIENT_ID = "qui";
              QUI__OIDC_REDIRECT_URL = "https://qui.arsfeld.one/api/auth/oidc/callback";
              QUI__OIDC_DISABLE_BUILT_IN_LOGIN = "false";
            };
            environmentFiles = [
              config.sops.secrets.qui-oidc-env.path
            ];
            extraOptions = [
              "--no-healthcheck"
            ];
          };
          bypassAuth = true;
        };
      }

      {
        media.services.mydia = {
          # Not probe-verified (the probe could not run it without secrets/DB); caps come from the image's entrypoint. Entrypoint saw: groupmod/usermod/adduser to set PUID/PGID, and a chown of app dirs (never /media).
          # CHOWN: entrypoint chowns application directories.
          # DAC_OVERRIDE: usermod/groupmod edit /etc files and dirs owned by media.
          # FOWNER: precautionary alongside DAC_OVERRIDE.
          # SETUID, SETGID: precautionary (the entrypoint changes the mydia user to PUID/PGID, then ends with `exec su-exec mydia`).
          # NET_ADMIN, NET_RAW: the built-in VPN's gluetun builds the tunnel and its firewall inside the VPN namespace.
          # SYS_ADMIN: the entrypoint's root loop creates the VPN's network namespace, and vpn-exec (file cap cap_sys_admin) enters it.
          # SETFCAP: PUID/PGID differ from the image's 1000, so the entrypoint re-applies vpn-exec's file capability after its chgrp.
          # NET_BIND_SERVICE: gluetun's DNS server listens on 127.0.0.1:53 inside the VPN namespace.
          # KILL: the entrypoint's root loop stops and restarts gluetun.
          #
          # Hardening is applied by hand below because the module's version adds
          # no-new-privileges, which would void vpn-exec's file capability.
          container.hardening.enable = false;
          port = 4000;
          # The Rust server, published from getmydia/mydia's `master` branch
          # once its checks pass. Going back to an Elixir image (0.21.x) means
          # restoring the pre-switch copy of mydia.db first
          # (/var/data/mydia-pre-next).
          image = "ghcr.io/getmydia/mydia:master";
          watchImage = true;
          container = {
            exposePort = 4000;
            mediaVolumes = true;
            # Host networking, the documented exception to "no host networking
            # for containers": remote access (iroh) needs the host's IPv6
            # addresses, UPnP/PCP on the router and a single NAT to make direct
            # connections, and on podman's bridge it was relay-only. The
            # built-in VPN no longer touches the host namespace: since
            # getmydia/mydia#1557 gluetun and the tunneled rqbit run in their
            # own network namespace inside the container (linked out by pasta,
            # with its kill switch inside that namespace), so host routes,
            # rules and firewall stay untouched. Host services are reached on
            # loopback, garage included.
            network = "host";
            devices = ["/dev/dri:/dev/dri" "/dev/net/tun:/dev/net/tun"];
            extraOptions = [
              "--cap-drop=ALL"
              "--cap-add=CHOWN"
              "--cap-add=DAC_OVERRIDE"
              "--cap-add=FOWNER"
              "--cap-add=SETUID"
              "--cap-add=SETGID"
              "--cap-add=SETFCAP"
              "--cap-add=KILL"
              "--cap-add=NET_ADMIN"
              "--cap-add=NET_RAW"
              "--cap-add=NET_BIND_SERVICE"
              "--cap-add=SYS_ADMIN"
              # Reaps an OpenVPN child left behind when gluetun restarts.
              "--init"
            ];
            environment = {
              PHX_HOST = "mydia.arsfeld.one";
              PORT = "4000";
              TV_PATH = "/media/Series";
              MOVIES_PATH = "/media/Movies";
              OIDC_REDIRECT_URI = "https://mydia.arsfeld.one/auth/oidc/callback";
              FLARESOLVERR_ENABLED = "true";
              FLARESOLVERR_URL = "http://127.0.0.1:8191";
              # The indexers are set in the mydia-env secret with localhost
              # URLs; these pin IPv4 loopback, where Prowlarr and the
              # Cardigann bridge listen, since localhost can resolve to ::1.
              INDEXER_1_BASE_URL = "http://127.0.0.1:9696";
              INDEXER_2_BASE_URL = "http://127.0.0.1:3333/torznab/";
              ENABLE_REMOTE_ACCESS = "true";
              MYDIA_TAILSCALE_ENABLED = "true";
              # Built-in torrent client (rqbit), tunneled through PIA by the
              # image's gluetun. OpenVPN, since gluetun has no PIA WireGuard.
              # The credentials come from the env file written in preStart.
              MYDIA_TORRENT_ENABLED = "true";
              MYDIA_TORRENT_DOWNLOAD_PATH = "${vars.storageDir}/media/Downloads/mydia";
              MYDIA_VPN_SERVICE_PROVIDER = "pia";
              MYDIA_VPN_VPN_TYPE = "openvpn";
              # A port-forwarding region, near constellation.pia's "ca". The
              # region alone keeps it in Quebec: PIA renames its servers
              # (montreal428 became Server-12997-0a), so a SERVER_NAMES pin
              # breaks gluetun's startup. Mydia refreshes the server list
              # before starting gluetun, so retired servers drop out.
              MYDIA_VPN_SERVER_REGIONS = "CA Montreal";
              MYDIA_VPN_VPN_PORT_FORWARDING = "on";
              # The PIA-confined Transmission (galactica's transmission-vpn.nix),
              # kept behind the built-in client (priority 10) so grabs already
              # in it finish there. Reached from the host namespace, where the
              # PIA namespace's DNAT rules apply.
              DOWNLOAD_CLIENT_1_NAME = "transmission";
              DOWNLOAD_CLIENT_1_TYPE = "transmission";
              DOWNLOAD_CLIENT_1_ENABLED = "true";
              DOWNLOAD_CLIENT_1_PRIORITY = "20";
              DOWNLOAD_CLIENT_1_HOST = pia.namespaceAddress;
              DOWNLOAD_CLIENT_1_PORT = "9091";
              DOWNLOAD_CLIENT_1_USE_SSL = "false";
              DOWNLOAD_CLIENT_1_AUTO_REMOVE = "true";
              DOWNLOAD_CLIENT_1_REMOVE_COMPLETED = "true";
              DOWNLOAD_CLIENT_1_DOWNLOAD_DIRECTORY = "${vars.storageDir}/media/Downloads";
              # An extra movies library in S3, served by the local Garage
              # (garage.nix), to test mydia's S3 storage end to end.
              STORAGE_BACKEND_1_NAME = "garage";
              STORAGE_BACKEND_1_ENDPOINT = "http://127.0.0.1:3900";
              STORAGE_BACKEND_1_REGION = "garage";
              STORAGE_BACKEND_1_BUCKET = "mydia";
              STORAGE_BACKEND_1_PATH_STYLE = "true";
              LIBRARY_PATH_1_PATH = "s3://garage/movies";
              LIBRARY_PATH_1_NAME = "S3 Movies (test)";
              LIBRARY_PATH_1_TYPE = "movies";
            };
            environmentFiles = [
              config.sops.secrets.mydia-env.path
              config.sops.templates.mydia-assistant-env.path
              config.sops.templates.mydia-s3-env.path
              mydiaVpnEnv
            ];
          };
          bypassAuth = true;
        };

        # The PIA login, renamed to the variables mydia's VPN reads. The
        # shared pia-credentials secret uses PIA_USER/PIA_PASS.
        systemd.services."${config.virtualisation.oci-containers.backend}-mydia".preStart = lib.mkBefore ''
          install -d -m 0700 /run/mydia
          umask 077
          ${pkgs.gnused}/bin/sed -n \
            -e 's/^PIA_USER=/MYDIA_VPN_OPENVPN_USER=/p' \
            -e 's/^PIA_PASS=/MYDIA_VPN_OPENVPN_PASSWORD=/p' \
            ${pia.credentialsFile} > ${mydiaVpnEnv}
        '';
        systemd.tmpfiles.rules = [
          "d ${vars.storageDir}/media/Downloads/mydia 0775 ${vars.user} ${vars.group} -"
        ];
      }
    ];
  };
}
