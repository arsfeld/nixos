{
  configurations.nixos.galactica.module = {
    config,
    pkgs,
    lib,
    ...
  }: let
    vars = config.media.config;

    # Syncthing device ID of the Pixel 3 XL that forwards staged photos to Google
    # Photos. This is a fresh Syncthing install (2026-07-26); an older, now-stale
    # "Pixel 3 XL" device (SZQ2JJJ…) still exists in the GUI config attached to the
    # legacy `photosync` folder, and is not this one.
    pixelDeviceId = "AHQ2BZC-LKGTOWG-PGKTKBV-6INI2Z6-O4RFQ5Q-ZN32AX3-R6KDSF6-WRHPNAT";

    # Filebrowser keeps its users and login method in its database, so set them there
    # before each start. It then signs in whoever Authelia's Remote-User header names.
    # Its one account was "admin"; renaming it to Alex's login keeps its settings.
    # An unknown name gets an account over every file, so auth.nix admits only alex.
    filebrowserAuth = pkgs.writeTextFile {
      name = "filebrowser-authelia";
      executable = true;
      text = ''
        #!/usr/bin/with-contenv bash
        fb() { s6-setuidgid abc filebrowser -c /config/settings.json "$@" >/dev/null; }
        fb users find alex 2>/dev/null || fb users update admin --username alex
        fb config set \
          --auth.method=proxy \
          --auth.header=Remote-User \
          --auth.logoutPage='https://auth.${vars.domain}/logout'
      '';
    };
  in {
    media.services.syncthing = {port = 8384;};

    media.services.filebrowser = {
      # Probe-verified.
      # CHOWN: s6 init chowns /app and /config (chown EPERM seen).
      # DAC_OVERRIDE: files owned by media.
      # FOWNER: precautionary alongside DAC_OVERRIDE (not individually shown necessary).
      # SETUID, SETGID: s6-applyuidgid drops to PUID/PGID ('unable to set supplementary group list' seen).
      # NET_BIND_SERVICE: the filebrowser binary carries file capabilities, so exec under no-new-privileges failed ('unable to exec filebrowser') without it.
      container.hardening.caps = ["CHOWN" "DAC_OVERRIDE" "FOWNER" "SETUID" "SETGID" "NET_BIND_SERVICE"];
      port = 8080;
      image = "filebrowser/filebrowser:s6";
      # Loopback only: it believes the Remote-User header, so nothing may reach it past Caddy.
      host = "127.0.0.1";
      # Not open: the vhost below asks Authelia itself, for everything but share links.
      bypassAuth = true;
      container = {
        exposePort = 38080;
        exposeAddress = "127.0.0.1";
        # Not in `volumes`, which would give the store path a tmpfiles rule.
        extraOptions = ["--volume=${filebrowserAuth}:/custom-cont-init.d/30-authelia:ro"];
        configDir = null;
        volumes = [
          "${vars.dataDir}/files:/srv"
          "${vars.configDir}/filebrowser/filebrowser.db:/database/filebrowser.db"
          "${vars.configDir}/filebrowser/settings.json:/config/settings.json"
        ];
      };
    };

    # Share links open without a login; everything else asks Authelia, whose rule admits
    # only alex. `route` keeps the order as written: a visitor's own Remote-User must be
    # gone before anything else, because Filebrowser signs in whoever it names.
    services.caddy.virtualHosts."filebrowser.${vars.domain}".extraConfig = ''
      route {
        request_header -Remote-*
        @private not path_regexp ^/(share/[A-Za-z0-9_=-]+(/.*)?|api/public/(dl|share)/.*|static/.*)$
        forward_auth @private 127.0.0.1:9091 {
          uri /api/authz/forward-auth?authelia_url=https://auth.${vars.domain}
          header_up X-Forwarded-Method {method}
          header_up X-Forwarded-Proto {scheme}
          header_up X-Forwarded-Host {host}
          header_up X-Forwarded-Uri {uri}
          header_up X-Original-URL {scheme}://{host}{uri}
          copy_headers Remote-User
        }
      }
    '';

    users.users.syncthing.extraGroups = ["media"];

    services.syncthing = {
      enable = true;
      guiAddress = "0.0.0.0:8384";
      group = "media";

      # Every other folder and device on this host was created through the GUI.
      # Both of these default to true, which would DELETE anything Nix does not
      # declare — five folders (default, photos, photosync, and two more) and six
      # devices. Keep the declarative config strictly additive.
      overrideFolders = false;
      overrideDevices = false;

      settings = {
        devices.pixel3xl = {
          id = pixelDeviceId;
          name = "Pixel 3 XL (photo stage)";
          # galactica and the Pixel sit behind different routers that both use
          # 192.168.18.0/24, so there is no route between the sites and relaying is
          # the only fallback. Tailscale gives a direct path; keep `dynamic` after
          # it so discovery still works if the tailnet is down.
          addresses = ["tcp://pixel-3-xl.bat-boa.ts.net:22000" "dynamic"];
        };

        # sendonly here plus receiveonly on the phone means no deletion can travel
        # backwards into the staging directory — and nothing can reach Immich from
        # there anyway, since staged files are only hardlinks and reflinks.
        folders.pixel-photo-stage = {
          id = "pixel-photo-stage";
          label = "Pixel Photo Stage";
          path = config.constellation.immichPixelSync.stagingDirectory;
          type = "sendonly";
          devices = ["pixel3xl"];
        };
      };
    };

    services.webdav-server-rs = {
      enable = true;
      settings = {
        server.listen = ["0.0.0.0:4918" "[::]:4918"];
        accounts = {
          auth-type = "htpasswd.default";
          acct-type = "unix";
        };
        htpasswd.default = {
          htpasswd = pkgs.writeText "htpasswd" "arosenfeld:$2y$10$vVSREtogLxRBBRcKKcwNq.0mJTMeoQlKUnzI7Lmf4N7I.o7JKI/4u";
        };
        location = [
          {
            route = ["/public/*path"];
            directory = "/mnt/data/files";
            handler = "filesystem";
            methods = ["webdav-ro"];
            autoindex = true;
            auth = "false";
          }
          {
            route = ["/photosync/*path"];
            directory = "/mnt/data/files/PhotoSync";
            handler = "filesystem";
            methods = ["webdav-rw"];
            autoindex = true;
            auth = "true";
            setuid = true;
          }
          # The media library, for Mydia player's WebDAV source (Add server ->
          # WebDAV, URL https://webdav.bat-boa.ts.net/media/). The player sends
          # Basic auth on every PROPFIND and on mpv's range GETs, so this sits
          # behind the same htpasswd as photosync. setuid runs each request as
          # the authenticated user, whose `media` group membership is what
          # grants read access.
          {
            route = ["/media/*path"];
            directory = vars.storageDir + "/media";
            handler = "filesystem";
            methods = ["webdav-ro"];
            autoindex = true;
            auth = "true";
            setuid = true;
          }
        ];
      };
    };

    services.tsnsrv.services.webdav = {
      toURL = "http://127.0.0.1:4918";
      funnel = false;
    };
  };
}
