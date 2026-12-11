# iroh relay for mydia (cae1-1.relay.mydia.dev)
#
# Mydia's clients are compiled with this hostname as their default relay
# (lib/mydia/p2p/server.ex and player/lib/core/p2p/p2p_service.dart), so the
# name is load-bearing for every install in the field. It previously ran on the
# can-1 k3s cluster; see iroh-relay-README.md for the move and the version pin.
{
  configurations.nixos.basestar.module = {
    config,
    lib,
    pkgs,
    ...
  }: let
    cfg = config.services.mydia-iroh-relay;
    backend = config.virtualisation.oci-containers.backend;

    # Pinned by digest as well as tag: a re-published tag cannot swap the binary
    # underneath us. v1.7.0 matches the iroh mydia's server and player link. It
    # prefers the post-quantum hybrid key exchange X25519MLKEM768 on every TLS
    # connection it makes or accepts. Caddy terminates the public TLS here and
    # already negotiates that group, so on this host the change is the relay's
    # outbound calls and the noq fix that answers a rejected two-packet
    # handshake instead of leaving the client to its idle timeout. v1.6.0 added
    # relay protocol v3, which binds a client's handshake signature to the relay
    # URL it dialed so a malicious relay cannot replay it here
    # (GHSA-6c8f-xpqm-ff3v), and noq's fix for a crash from two forged
    # Initial packets (GHSA-58v7-prvq-5462). It carries v1.5.0's handshake leak
    # fix, v1.4.2, iroh's relay security release (one client could disconnect
    # another with an empty or one-byte-oversized frame, a WebSocket ping flood,
    # stuck writes blocking shutdown), and v1.4.0's rustls fixes; v1.1.0 to
    # v1.3.0 shipped a vulnerable rustls. The v1.0.3 image
    # panics on the FIRST received datagram (n0-computer/noq#774), so run
    # iroh-relay-verify-image.sh before changing this; a plain boot test cannot
    # catch that class of bug.
    #
    # The digest pin also neutralises modules/podman.nix's daily
    # podman-image-pull timer, which restarts any oci-container whose freshly
    # pulled image differs from the running one and has no opt-out for this
    # container. Pulling a digest can only ever yield the same image, so that
    # timer is a permanent no-op here. Relaxing the pin back to a floating tag
    # re-arms daily auto-upgrade on a service with the v1.0.3 crash history.
    image = "n0computer/iroh-relay:v1.7.0@sha256:078355bb51c14833cdf023563767df6e76d72d08f19c47e983c27608b4f229c0";

    # https_bind_addr and quic_bind_addr belong inside [tls]; metrics is
    # metrics_bind_addr, not metrics_addr. The k8s ConfigMap this replaces had all
    # three wrong, and serde ignores unknown fields silently, so the defaults it
    # fell back to happened to match. They do not match here: a top-level
    # quic_bind_addr would leave QUIC on 127.0.0.1 and address discovery dead with
    # nothing in the log.
    configToml = pkgs.writeText "iroh-relay-config.toml" ''
      enable_relay = true
      enable_quic_addr_discovery = true
      http_bind_addr = "127.0.0.1:${toString cfg.httpPort}"
      metrics_bind_addr = "127.0.0.1:${toString cfg.metricsPort}"

      # The URLs clients dial, against which relay protocol v3 (iroh 1.6) checks
      # each handshake signature. Must be set here: left unset, the relay derives
      # it from tls.hostname and https_bind_addr, giving
      # https://cae1-1.relay.mydia.dev:8443/, which is the loopback port behind
      # Caddy and the wrong name for the clients that reach this host as cae1-2.
      # Caddy terminates TLS, so every client here authenticates by signature,
      # and a 1.6 client signing for a URL missing from this list is refused.
      # min_protocol_version stays at its default so pre-1.6 clients still
      # connect over v1 and v2.
      relay_urls = ["https://${cfg.stagingDomain}/", "https://${cfg.domain}/"]

      [tls]
      cert_mode = "Manual"
      manual_cert_path = "/certs/fullchain.pem"
      manual_key_path = "/certs/key.pem"
      # Documented as the certificate hostname for LetsEncrypt mode, and inert
      # under Manual, where the certificate files decide which names are served.
      # Kept for accuracy; it gates nothing.
      hostname = "${cfg.domain}"
      https_bind_addr = "127.0.0.1:${toString cfg.httpsPort}"
      quic_bind_addr = "0.0.0.0:${toString cfg.quicPort}"
    '';
  in {
    options.services.mydia-iroh-relay = {
      enable = lib.mkEnableOption "iroh relay for mydia";

      domain = lib.mkOption {
        type = lib.types.str;
        default = "cae1-1.relay.mydia.dev";
        description = "Public hostname. Compiled into mydia clients; do not change.";
      };

      stagingDomain = lib.mkOption {
        type = lib.types.str;
        default = "cae1-2.relay.mydia.dev";
        description = ''
          Second name carried on the same certificate, used to verify the relay
          before cae1-1 is pointed here. Safe to keep afterwards.
        '';
      };

      httpsPort = lib.mkOption {
        type = lib.types.port;
        default = 8443;
        description = "Loopback port for the relay's HTTPS socket, behind Caddy.";
      };

      httpPort = lib.mkOption {
        type = lib.types.port;
        default = 8480;
        description = ''
          Loopback port for the relay's HTTP socket. With [tls] set this serves
          only the captive portal, and it has never been publicly reachable.
        '';
      };

      quicPort = lib.mkOption {
        type = lib.types.port;
        default = 7842;
        description = "Public UDP port for QUIC address discovery.";
      };

      metricsPort = lib.mkOption {
        type = lib.types.port;
        default = 9090;
        description = "Loopback port for the relay's Prometheus metrics.";
      };
    };

    config = lib.mkIf cfg.enable {
      # DNS-01, so this certificate can be issued while can-1 still serves
      # cae1-1: no HTTP challenge has to reach this host for a name it does not
      # yet own. cert_mode = "Manual" reads the files once at startup, which is
      # what makes reloadServices load-bearing rather than a nicety.
      security.acme.certs.${cfg.domain} = {
        extraDomainNames = [cfg.stagingDomain];
        reloadServices = ["${backend}-iroh-relay.service"];
      };

      virtualisation.oci-containers.containers.iroh-relay = {
        inherit image;
        cmd = ["--config-path" "/config/config.toml"];
        volumes = [
          "${configToml}:/config/config.toml:ro"
          "/var/lib/acme/${cfg.domain}:/certs:ro"
        ];
        # Host networking so the QUIC address-discovery server observes real
        # client addresses. Reporting the address it sees is the entire point of
        # that service, and a DNAT'd source would make it report the wrong one.
        extraOptions = ["--network=host"];
      };

      # acme-<cert>.service, not the acme-finished-<cert>.target that older
      # guides use: NixOS 25.11 removed that target, and systemd treats After=
      # and Wants= on a unit that does not exist as silently satisfied, so the
      # stale name looks like an ordering guard while enforcing nothing. This
      # mirrors what nixpkgs' own Caddy module does for its vhost certificates.
      systemd.services."${backend}-iroh-relay" = {
        after = ["acme-${cfg.domain}.service"];
        wants = ["acme-${cfg.domain}.service"];
      };

      services.caddy.virtualHosts."${cfg.domain}, ${cfg.stagingDomain}" = {
        useACMEHost = cfg.domain;
        extraConfig = ''
          # [tls] splits the relay across two listeners: /generate_204 (the
          # captive-portal probe Gatus's health check depends on) stays on the
          # plain HTTP socket, while /relay and everything else move to the
          # HTTPS socket. A single reverse_proxy to one socket 404s the other
          # path, so this has to stay split; collapsing it back to one
          # reverse_proxy silently breaks the health check again.
          handle /generate_204 {
            reverse_proxy 127.0.0.1:${toString cfg.httpPort}
          }
          # Upstream is https:// because the relay serves its services on the
          # HTTPS socket whenever [tls] is set, and [tls] is mandatory for QUIC
          # address discovery. The relay holds a real certificate for this name,
          # so this verifies against the system roots rather than skipping.
          handle {
            reverse_proxy https://127.0.0.1:${toString cfg.httpsPort} {
              transport http {
                tls_server_name ${cfg.domain}
              }
            }
          }
        '';
      };

      # The OCI VCN security list needs a matching UDP 7842 ingress rule. Both are
      # required, and the OCI one is invisible from inside this instance.
      networking.firewall.allowedUDPPorts = [cfg.quicPort];
    };
  };
}
