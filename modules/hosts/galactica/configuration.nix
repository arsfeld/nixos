{
  configurations.nixos.galactica.module = {
    config,
    lib,
    pkgs,
    ...
  }: {
    # Gateway configuration (auth handled by Authelia on galactica)
    media.gateway = {
      enable = true;
      authHost = "127.0.0.1";
      authPort = 9091;
    };

    # Development environment with packages but using podman (not docker)
    constellation.development = {
      docker = false; # Keep using podman as the container runtime
    };
    services.isponsorblock.enable = false;

    # Stage the last 30 days of Immich photos for the Pixel, which forwards them to
    # Google Photos. Replaces the old iPhone → Resilio → Pixel chain.
    constellation.immichPixelSync = {
      # alex@rosenfeld.one. The on-disk directory is library/admin/ — that is the
      # storage label, not this UUID, and it can change; paths come from the database.
      ownerId = "c85fe467-a36a-457a-a260-a67dfe2199da";
      database.package = config.services.postgresql.package;
      # Cutover. Google Photos already holds everything older than this from the
      # previous sync path, and muxing changes a Live Photo's bytes, so staging any
      # of it again produces a duplicate rather than a match. Only photos taken from
      # here on go through this module.
      notBefore = "2026-07-26T00:00:00-04:00";
    };

    # Enable sops-nix for secrets management

    # Tailscale VPN exit nodes via AirVPN
    sops.secrets.airvpn-env = {};
    sops.secrets.tailscale-exit-key = {};

    constellation.vpnExitNodes = {
      enable = false;
      tailscaleAuthKeyFile = config.sops.secrets.tailscale-exit-key.path;
      nodes.brazil = {
        country = "Brazil";
        tailscaleHostname = "brazil-exit";
        credentialsFile = config.sops.secrets.airvpn-env.path;
      };
    };

    # Enable qBittorrent with WireGuard VPN in network namespace
    services.qbittorrent-vpn.enable = true;

    # Enable Transmission confined to the PIA VPN namespace (constellation.pia)
    services.transmission-vpn.enable = true;
    # Montreal. "auto" takes the first port-forward region in PIA's list, which
    # is an arbitrary European one that changes from run to run.
    constellation.pia.region = "ca";
    # Tailscale exit nodes whose PIA country is chosen in Home Assistant.
    constellation.piaExits.slots = 2;

    media.config.enable = true;

    networking.hostName = "galactica";
    networking.firewall.enable = false;
    # Enable IP forwarding for container networking and VPN exit nodes
    services.tailscale.useRoutingFeatures = "server";
    # Ensure bridge MAC matches router reservation (see modules/hosts/router/services/kea-dhcp.nix)
    networking.interfaces.br0.macAddress = "00:e0:4c:bb:00:e3";
    nixpkgs.hostPlatform = "x86_64-linux";

    systemd.oomd.enableRootSlice = true;
    systemd.oomd.enableUserSlices = true;

    boot.loader.systemd-boot.enable = true;
    boot.loader.efi.canTouchEfiVariables = true;
    # Mirror systemd-boot to the second SSD's ESP so either disk can boot the
    # system on its own. We sync the loader entries and kernels after the main
    # bootctl install, and ensure a UEFI Boot#### entry exists per ESP so the
    # firmware falls through if one disk is missing.
    boot.loader.systemd-boot.extraInstallCommands = ''
      set -eu
      if mountpoint -q /boot-fallback; then
        # --no-variables: without it this install repoints "Linux Boot Manager" at
        # the fallback ESP and moves it first in BootOrder, so the firmware boots
        # the copy and systemd-bless-boot (which only looks at /boot) can never
        # mark a boot good, and boot counting would retire every new generation.
        ${pkgs.systemd}/bin/bootctl --esp-path=/boot-fallback --no-variables install \
          || ${pkgs.systemd}/bin/bootctl --esp-path=/boot-fallback --no-variables update
        ${pkgs.rsync}/bin/rsync -aH --delete /boot/loader/ /boot-fallback/loader/
        ${pkgs.rsync}/bin/rsync -aH --delete /boot/EFI/nixos/ /boot-fallback/EFI/nixos/
      fi
    '';

    virtualisation.incus = {
      enable = true;
    };

    boot = {
      binfmt.emulatedSystems = ["aarch64-linux"];
      # Kernel modules for containers with iptables (qbittorrent VPN)
      # Containers cannot load kernel modules themselves, so these must be loaded on host
      kernelModules = [
        "kvm-intel"
      ];
    };

    services.earlyoom.enable = true;

    systemd.services.NetworkManager-wait-online.enable = false;
    # Online means br0 has its IPv4 address. By default an IPv6 address was
    # enough, so network-online.target was reached half a second before DHCP
    # finished and the VPN units failed with "Network is unreachable" (2026-12-28).
    systemd.network.wait-online.extraArgs = ["--interface=br0:routable" "--ipv4"];

    #boot.kernelParams = ["i915.enable_guc=3"];

    # systemd.email-notify.mailFrom = "admin@arsfeld.one";
    # systemd.email-notify.mailTo = "arsfeld@gmail.com";

    users.users.caddy.extraGroups = ["acme"];

    security.acme = {
      acceptTerms = true;
    };

    services.caddy = {
      enable = true;
    };

    services.tailscale.permitCertUid = "caddy";

    systemd.enableEmergencyMode = false;

    services.smartd = {
      enable = true;
      notifications.mail.enable = true;
      notifications.test = true;
    };

    services.avahi = {
      enable = true;
      settings.publish.disable-user-service-publishing = false;
    };

    programs.gnupg.agent = {
      enable = true;
      enableSSHSupport = false;
      pinentryPackage = pkgs.pinentry-tty;
    };

    nixpkgs.config.packageOverrides = pkgs: {
      intel-vaapi-driver = pkgs.intel-vaapi-driver.override {enableHybridCodec = true;};
    };

    hardware.graphics = {
      enable = true;
      extraPackages = with pkgs; [
        intel-media-driver
        intel-vaapi-driver
        libvdpau-va-gl
        intel-compute-runtime # OpenCL filter support (hardware tonemapping and subtitle burn-in)
        vpl-gpu-rt
      ];
    };
    nixpkgs.config.permittedInsecurePackages = [
      # pnpm 9.15.9 is only used at build time by the opencloud package
      "pnpm-9.15.9"
      "aspnetcore-runtime-6.0.36"
      "aspnetcore-runtime-wrapped-6.0.36"
      "dotnet-sdk-6.0.428"
      "dotnet-sdk-wrapped-6.0.428"
    ];

    services.check-stock = {
      enable = true;
      urls.mystery-box-hr1 = {
        url = "https://frame.work/ca/en/products/framework-mystery-boxes?v=FRANHR0001";
        timerConfig = {
          OnCalendar = "hourly";
        };
      };
    };

    system.stateVersion = "24.05";
  };
}
