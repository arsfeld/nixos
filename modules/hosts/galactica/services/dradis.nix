# https://galactica.bat-boa.ts.net: galactica's dashboard (packages/dradis). Problems first,
# then storage, system load, every service, activity, backups and jobs.
#
# Three units: `dradis` is the web daemon, unprivileged, with nothing but read access and
# two API keys. What needs root (podman, btrfs device usage and scrubs, backup-status, the
# VPN namespace's counters) is read by the oneshots `dradis-collect-fast` (every minute) and
# `dradis-collect-backups` (hourly, since it queries the remote repositories), which leave
# JSON in /run/dradis. What counts as a problem is packages/dradis/src/problems.rs.
#
# The service list is generated from media.services, so a new service appears by itself; its
# title, category and icon come from _service-catalog.nix, shared with Glance.
#
# Not a media.services entry: that would publish it on arsfeld.one, and this page is for the
# tailnet only. There is no login, so the vhost refuses every address outside the tailnet
# (the host firewall is off, and Caddy listens on the LAN too).
#
# See the page with sample data: cd packages/dradis/ui && VITE_MOCK=1 npm run dev
{
  configurations.nixos.galactica.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    vars = config.media.config;
    port = 8593;
    catalog = import ./_service-catalog.nix;
    gateway = lib.filterAttrs (_: s: s.enable) config.media.gateway.services;
    containers = lib.attrNames config.virtualisation.oci-containers.containers;

    # Units not named after their service.
    unitNames = {
      auth = "authelia-arsfeld.one";
      beszel = "beszel-hub";
      hass = "home-assistant";
      home = "glance";
      immich = "immich-server";
      ntfy = "ntfy-sh";
      ollama-api = "podman-ollama";
      qbittorrent = "qbittorrent-nox";
      search = "uwsgi";
      users = "lldap";
      vault = "vaultwarden";
    };
    unitOf = name:
      if unitNames ? ${name}
      then "${unitNames.${name}}.service"
      else if lib.elem name containers
      then "${config.virtualisation.oci-containers.backend}-${name}.service"
      else if config.systemd.services ? ${name}
      then "${name}.service"
      else null;

    entry = name: extra: let
      meta = catalog.meta.${name} or {};
    in
      {
        inherit name;
        title = meta.name or (lib.toUpper (lib.substring 0 1 name) + lib.substring 1 (-1) name);
        category = meta.category or "Other";
        icon = lib.removePrefix "di:" (meta.icon or name);
        url = null;
        probe = null;
        unit = null;
      }
      // extra;

    fromGateway = name: svc:
      entry name ({
          probe = "http${lib.optionalString svc.settings.insecureTls "s"}://${svc.host}:${toString svc.port}/";
          unit = unitOf name;
          # raider may be asleep.
          remote = lib.hasSuffix ".${vars.tsDomain}" svc.host;
        }
        // (
          if lib.elem name catalog.hidden
          then {category = "Background";}
          else {url = "https://${name}.${vars.domain}";}
        ));

    # Behind vhosts of their own rather than the gateway.
    ownVhosts = [
      (entry "backrest" {
        category = "System";
        url = "https://backrest.${vars.domain}";
        probe = "http://127.0.0.1:9898/";
        unit = "backrest.service";
      })
      (entry "gradient" {
        category = "Development";
        url = "https://gradient.${vars.domain}";
        unit = "gradient-server.service";
      })
    ];

    # Nothing to open, but worth knowing about: other containers, and the plumbing.
    background = name: unit:
      entry name {
        category = "Background";
        inherit unit;
      };
    backgroundContainers =
      map (n: background n (unitOf n))
      (lib.filter (n: !(gateway ? ${n}) && !(lib.elem (unitOf n) (map (g: unitOf g) (lib.attrNames gateway)))) containers);
    plumbing = lib.mapAttrsToList (n: u: background n "${u}.service") ({
        caddy = "caddy";
        garage = "garage";
        influxdb = "influxdb2";
        mysql = "mysql";
        nfs = "nfs-server";
        postgresql = "postgresql";
        restic = "restic-rest-server";
        samba = "samba-smbd";
      }
      // lib.mapAttrs' (id: _: lib.nameValuePair "cloudflared" "cloudflared-tunnel-${id}") config.services.cloudflared.tunnels);

    settings = (pkgs.formats.json {}).generate "dradis.json" {
      host = config.networking.hostName;
      pools = [
        {
          name = "Root";
          mount = "/";
        }
        {
          name = "Storage";
          mount = "/mnt/data";
        }
      ];
      services =
        # `www` is `home` again.
        lib.mapAttrsToList fromGateway (removeAttrs gateway ["www"])
        ++ ownVhosts
        ++ backgroundContainers
        ++ plumbing;
      netdata = "http://127.0.0.1:19999";
      net_interface = "br0";
      temp_chart = "sensors.temperature_coretemp-isa-0000_temp1_Package_id_0_input";
      scrutiny = "http://127.0.0.1:${toString config.services.scrutiny.settings.web.listen.port}";
      tautulli = "http://127.0.0.1:8181";
      jellyfin = "http://127.0.0.1:8096";
      transmission = "http://${config.constellation.pia.namespaceAddress}:9091/transmission/rpc";
      pia_exits = "http://127.0.0.1:8592/status";
      vpn_namespace = "wg"; # qbittorrent-vpn.nix
    };

    collector = what: {
      description = "dradis: ${what} readings that need root";
      environment = {
        DRADIS_CONFIG = settings;
        HOME = "/root"; # restic's and rustic's caches
      };
      path = [
        config.virtualisation.podman.package
        pkgs.btrfs-progs
        pkgs.iproute2
        "/run/current-system/sw" # backup-status
      ];
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${lib.getExe pkgs.dradis} collect ${what}";
        RuntimeDirectory = "dradis";
        RuntimeDirectoryPreserve = true;
        Nice = 10;
        IOSchedulingClass = "idle";
        TimeoutStartSec = "10min";
      };
    };
    every = interval: {
      wantedBy = ["timers.target"];
      timerConfig = {
        OnActiveSec = "5s";
        OnUnitInactiveSec = interval;
        AccuracySec = "5s";
      };
    };
  in {
    sops.secrets.dradis-jellyfin-key.restartUnits = ["dradis.service"];

    systemd.services.dradis = {
      description = "dradis: galactica's dashboard";
      wantedBy = ["multi-user.target"];
      after = ["network-online.target"];
      wants = ["network-online.target"];
      environment = {
        DRADIS_CONFIG = settings;
        DRADIS_BIND = "127.0.0.1:${toString port}";
        DRADIS_UI = pkgs.dradis.ui;
      };
      path = [config.systemd.package]; # systemctl
      serviceConfig = {
        ExecStart = "${lib.getExe pkgs.dradis} serve";
        DynamicUser = true;
        LoadCredential = [
          "jellyfin-key:${config.sops.secrets.dradis-jellyfin-key.path}"
          # Tautulli owns its key, so there is no second copy to drift.
          "tautulli-config:${config.services.tautulli.configFile}"
        ];
        Restart = "always";
        RestartSec = "5s";
        CapabilityBoundingSet = "";
        LockPersonality = true;
        MemoryMax = "256M";
        NoNewPrivileges = true;
        PrivateDevices = true;
        ProtectClock = true;
        ProtectControlGroups = true;
        ProtectHome = true;
        ProtectKernelModules = true;
        ProtectKernelTunables = true;
        RestrictAddressFamilies = ["AF_INET" "AF_INET6" "AF_UNIX"];
        RestrictNamespaces = true;
        SystemCallFilter = ["@system-service"];
      };
    };

    systemd.services.dradis-collect-fast = collector "fast";
    systemd.services.dradis-collect-backups = collector "backups";
    systemd.timers.dradis-collect-fast = every "1min";
    systemd.timers.dradis-collect-backups = every "1h";

    # Tailscale issues the certificate (services.tailscale.permitCertUid lets Caddy ask).
    services.caddy.virtualHosts."${config.networking.hostName}.${vars.tsDomain}".extraConfig = ''
      tls {
        get_certificate tailscale
      }
      @outside not remote_ip 100.64.0.0/10 fd7a:115c:a1e0::/48
      respond @outside 403
      reverse_proxy 127.0.0.1:${toString port} {
        flush_interval -1
      }
    '';
  };
}
