# Media gateway utility functions
#
# This module provides shared utility functions and types for the media gateway
# system. It includes helpers for generating Caddy configurations, tsnsrv service
# definitions, and common configuration patterns.
#
# Key components:
# - Gateway configuration type with auth, CORS, and TLS options
# - Caddy virtual host generation with authentication integration
# - tsnsrv service configuration for Tailscale access
# - CORS and error page handling snippets
# - Domain wildcard and redirect configurations
#
# These utilities ensure consistent configuration across all media services
# with proper authentication, security headers, and error handling.
{
  lib,
  config,
  pkgs,
}: let
  authHost = config.media.gateway.authHost;
  authPort = config.media.gateway.authPort;

  # Minimal error pages without JavaScript
  errorPages = pkgs.runCommand "error-pages" {} ''
    mkdir -p $out
    cp ${./error-pages}/*.html $out/
  '';
in rec {
  gatewayConfig = lib.types.submodule {
    options = {
      cors = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Enable Cross-Origin Resource Sharing (CORS) headers for this service.
          Required for web applications that need to access the service from different domains.
        '';
      };
      insecureTls = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Skip TLS certificate verification when proxying to this service.
          Only use for services with self-signed certificates in development.
        '';
      };
      bypassAuth = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Bypass authentication checks for this service.
          WARNING: This makes the service publicly accessible without authentication.
        '';
      };
      funnel = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = ''
          Enable Tailscale Funnel for this service, making it accessible
          from the public internet through Tailscale's edge servers.
        '';
      };
    };
  };

  # generateTailscaleNodes: Creates named Tailscale node configurations for each service
  # Only creates nodes for services with exposeViaTailscale = true AND host = current hostname
  generateTailscaleNodes = services: let
    currentHost = config.networking.hostName;
    # Filter to only enabled services that should be exposed via Tailscale on THIS host
    exposedServices = builtins.filter (cfg: cfg.enable && cfg.exposeViaTailscale && cfg.host == currentHost) (builtins.attrValues services);
    generateNode = cfg: ''
      ${cfg.name} {
        hostname ${cfg.name}
        state_dir /var/lib/caddy/tailscale/${cfg.name}
      }
    '';
  in
    lib.concatMapStringsSep "\n" generateNode exposedServices;

  # generateHost: Creates a Caddy virtual host configuration
  # Input: generateHost { domain = "example.com"; cfg = { name = "app"; host = "server1"; port = 8080; exposeViaTailscale = true; settings = {}; }; }
  # Output: { "app.example.com" = { useACMEHost = "example.com"; extraConfig = "..."; }; } (or without useACMEHost if using Tailscale)
  generateHost = {
    domain,
    cfg,
  }: let
    currentHost = config.networking.hostName;
    # Check if this service is bound to Tailscale on THIS host
    # When bound to Tailscale, we let Tailscale handle TLS certificate provisioning
    # DISABLED: Caddy Tailscale integration disabled (task-48, task-49), using tsnsrv instead
    caddyTailscaleEnabled = config.media.gateway.tailscale.enable or false;
    isBoundToTailscale = caddyTailscaleEnabled && cfg.exposeViaTailscale && cfg.host == currentHost;
  in {
    "${cfg.name}.${domain}" =
      {
        # Only use ACME certificates when NOT bound to Tailscale
        # Tailscale nodes automatically get TLS certificates for *.bat-boa.ts.net
      }
      // (lib.optionalAttrs (!isBoundToTailscale) {
        useACMEHost = domain;
      })
      // {
        extraConfig = let
          # Bind this virtual host to its own Tailscale node only if:
          # 1. exposeViaTailscale is enabled
          # 2. The service runs on THIS host (otherwise the node won't exist)
          # This creates one Tailscale node per service, enabling individual *.bat-boa.ts.net hostnames
          # See: https://github.com/tailscale/caddy-tailscale#multiple-nodes
          bindConfig = lib.optionalString isBoundToTailscale ''
            bind tailscale/${cfg.name}
          '';
          # When binding to Tailscale, use Tailscale's certificate manager for HTTPS
          # This tells Caddy to request certificates from Tailscale for the *.bat-boa.ts.net hostname
          # See: https://github.com/tailscale/caddy-tailscale#https-support
          tlsConfig = lib.optionalString isBoundToTailscale ''
            tls {
              get_certificate tailscale
            }
          '';
          authScheme =
            if authHost == "127.0.0.1"
            then ""
            else "https://";
          authConfig = lib.optionalString (!cfg.settings.bypassAuth) ''
            forward_auth ${authScheme}${authHost}:${toString authPort} {
              uri /api/authz/forward-auth?authelia_url=https://auth.${domain}
              header_up X-Forwarded-Method {method}
              header_up X-Forwarded-Proto {scheme}
              header_up X-Forwarded-Host {host}
              header_up X-Forwarded-Uri {uri}
              header_up X-Original-URL {scheme}://{host}{uri}
              copy_headers Remote-User Remote-Groups Remote-Name Remote-Email
            }
          '';
          protocol =
            if cfg.settings.insecureTls
            then "https"
            else "http";
          insecureTlsConfig = lib.optionalString (cfg.settings.insecureTls) ''
            transport http {
                tls
                tls_insecure_skip_verify
            }
          '';
          corsConfig = lib.optionalString (cfg.settings.cors) ''
            import cors {header.origin}
          '';
          proxyConfig = ''
            import errors
            import strip_nextjs_exploit
            import no_brotli_requests
            reverse_proxy ${protocol}://${cfg.host}:${toString cfg.port} {
              ${insecureTlsConfig}
              # Only convert 500/503 to errors for fancy error pages
              # Let 404s pass through unchanged (fixes task-83)
              @error status 500 503
              handle_response @error {
                error {rp.status_code}
              }
            }
          '';
        in ''
          ${bindConfig}
          ${tlsConfig}
          ${authConfig}
          ${corsConfig}
          ${proxyConfig}
        '';
      };
  };

  # generateTsnsrvService: Creates a tsnsrv service configuration if the service is on the current host and exposed via Tailscale
  # Input: generateTsnsrvService { funnels = ["api"]; cfg = { name = "api"; host = "localhost"; port = 3000; exposeViaTailscale = true; }; }
  # Output: { "api" = { toURL = "http://127.0.0.1:3000"; funnel = true; }; }
  # Only creates config for services with exposeViaTailscale = true to reduce CPU overhead
  #
  # The attr name becomes the tailnet hostname (modules/tsnsrv.nix passes it as
  # -name=), so media.gateway.tailscaleNodeSuffix is applied here and nowhere
  # else — cfg.name still drives the Caddy vhost in generateHost above.
  generateTsnsrvService = {cfg}:
    lib.optionalAttrs (config.networking.hostName == cfg.host && cfg.exposeViaTailscale) {
      "${cfg.name}${config.media.gateway.tailscaleNodeSuffix}" = {
        toURL = "http://127.0.0.1:${toString cfg.port}";
        funnel = cfg.settings.funnel;
        # No Authelia for bat-boa.ts.net - Tailscale provides network-level authentication
      };
    };

  # generateTsnsrvConfigs: Creates tsnsrv service configurations from a list of configs
  # Input: generateTsnsrvConfigs { configs = {"api": { name = "api"; host = "localhost"; port = 3000; }}; funnels = ["api"]; }
  # Output: { "api" = { toURL = "http://127.0.0.1:3000"; funnel = true; }; }
  generateTsnsrvConfigs = {services}:
    builtins.foldl' (acc: cfg:
      acc
      // (generateTsnsrvService {
        cfg = cfg;
      })) {} (builtins.attrValues services);

  # generateHosts: Creates Caddy virtual host configurations from a list of configs
  # Input: generateHosts { services = {"app": { name = "app"; host = "server1"; port = 8080; }}; domain = "example.com"; bypassAuth = []; insecureTls = []; cors = []; }
  # Output: { "app.example.com" = { useACMEHost = "example.com"; extraConfig = "..."; }; }
  generateHosts = {
    services,
    domain,
  }:
    builtins.foldl' (acc: cfg:
      acc
      // (generateHost {
        domain = domain;
        cfg = cfg;
      })) {} (builtins.attrValues services);

  # generateCaddyGlobalConfig: Returns Caddy global server settings
  # Input: generateCaddyGlobalConfig
  # Output: "servers { max_header_size 5MB }"
  #
  # trusted_proxies: on galactica every internet request arrives from cloudflared
  # over loopback. Without trusting it, Caddy replaces cloudflared's
  # X-Forwarded-For with its own peer, so every backend (and Authelia's
  # forward_auth) saw all internet clients as ::1 and shared one rate-limit
  # bucket. Only loopback is trusted, so tailnet and LAN clients, which connect
  # directly, still cannot forge the header.
  generateCaddyGlobalConfig = ''
    servers {
      max_header_size 5MB
      trusted_proxies static 127.0.0.1/8 ::1
    }
  '';

  # generateCaddyExtraConfig: Creates Caddy configuration snippets for CORS, errors, and domain redirects
  # Input: generateCaddyExtraConfig "example.com"
  # Output: "(cors) { ... } (errors) { ... } *.example.com { ... } example.com { ... }"
  generateCaddyExtraConfig = domain: ''
    # CVE-2025-29927: Strip x-middleware-subrequest header to prevent Next.js middleware bypass
    # This header is used internally by Next.js and should never come from external requests
    # Affected apps: Immich, Planka, Actual Budget, and other Next.js-based services
    (strip_nextjs_exploit) {
      request_header -x-middleware-subrequest
    }

    (cors) {
      @cors_preflight method OPTIONS

      header {
        Access-Control-Allow-Origin "{header.origin}"
        Vary Origin
        Access-Control-Expose-Headers "Authorization"
        Access-Control-Allow-Credentials "true"
      }

      handle @cors_preflight {
        header {
          Access-Control-Allow-Methods "GET, POST, PUT, PATCH, DELETE"
          Access-Control-Max-Age "3600"
        }
        respond "" 204
      }
    }

    (errors) {
      handle_errors {
        root * ${errorPages}
        rewrite * /{err.status_code}.html
        file_server
      }
    }

    *.${domain} {
      import errors
      error 404
    }

    ${domain} {
      redir https://www.${domain}{uri}
    }
  '';
}
