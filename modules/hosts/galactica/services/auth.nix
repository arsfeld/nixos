{self, ...}: {
  configurations.nixos.galactica.module = {
    config,
    pkgs,
    lib,
    ...
  }: let
    domains = import "${self}/common/domains.nix";
    services = config.media.gateway.services;
    autheliaConfig = domains.mediaDomain;
    inherit (domains) mediaDomain authDomain;

    # Helper function to generate Authelia instance configuration
    mkAutheliaInstance = {
      domain,
      port,
    }: {
      enable = true;
      settings = {
        theme = "auto";
        server = {
          address = "tcp://0.0.0.0:${toString port}";
          endpoints.authz.forward-auth.implementation = lib.mkForce "ForwardAuth";
          # The 4 KiB default answers 431 once the forwarded Cookie header grows
          # past it — Cloudflare's cf_clearance + CF_Authorization alone are ~2.5 KiB.
          buffers = {
            read = 16384;
            write = 16384;
          };
        };
        log = {
          level = "debug";
        };
        authentication_backend = {
          ldap = {
            implementation = "custom";
            url = "ldap://127.0.0.1:3890";
            timeout = "5s";
            start_tls = "false";
            base_dn = "DC=rosenfeld,DC=one";
            username_attribute = "uid";
            additional_users_dn = "ou=people";
            users_filter = "(&({username_attribute}={input})(objectClass=person))";
            additional_groups_dn = "ou=groups";
            groups_filter = "(member={dn})";
            group_name_attribute = "cn";
            mail_attribute = "mail";
            display_name_attribute = "displayName";
            user = "uid=admin,ou=people,dc=rosenfeld,dc=one";
          };
        };
        access_control = {
          default_policy = "one_factor";
          rules = [
            {
              domain = [
                "radarr.${domain}"
                "sonarr.${domain}"
                "prowlarr.${domain}"
                "lidarr.${domain}"
                "jackett.${domain}"
              ];
              policy = "bypass";
              resources = ["^/api/.*$" "^/api$"];
            }
            {
              domain = ["prowlarr.${domain}"];
              policy = "bypass";
              resources = ["^(/[0-9]+)?/api" "^(/[0-9]+)?/download"];
            }
            {
              domain = ["stash.${domain}"];
              policy = "bypass";
              resources = ["^/scene/([0-9]+)?/stream"];
            }
            {
              # Feed reader APIs: Fever, and the arsfeld fork's Google Reader API
              # (NetNewsWire). yarr authenticates both itself via YARR_AUTH;
              # without this bypass Authelia answers them with its login page.
              domain = ["yarr.${domain}"];
              policy = "bypass";
              resources = ["^/fever/.*$" "^/accounts/ClientLogin(\\?.*)?$" "^/reader/api/0/.*$"];
            }
            {
              # Anyone may play; /login is where signing in happens (games.nix).
              domain = ["games.${domain}"];
              policy = "one_factor";
              resources = ["^/login(\\?.*)?$"];
            }
            {
              domain = ["games.${domain}"];
              policy = "bypass";
            }
            {
              # Filebrowser trusts this login and gives any new name every file (files.nix).
              domain = ["filebrowser.${domain}"];
              policy = "one_factor";
              subject = ["user:alex"];
            }
            {
              domain = ["filebrowser.${domain}"];
              policy = "deny";
            }
          ];
        };
        notifier = {
          disable_startup_check = false;
          filesystem = {
            filename = "/var/lib/authelia-${domain}/notification.txt";
          };
        };
        session = {
          name = "authelia_session";
          expiration = "7d";
          inactivity = "45m";
          remember_me_duration = "1M";
          cookies = [
            {
              domain = domain;
              authelia_url = "https://auth.${domain}";
              default_redirection_url = "https://${domain}";
            }
          ];
          redis.host = "/run/redis-authelia-${domain}/redis.sock";
        };
        storage = {
          local = {
            path = "/var/lib/authelia-${domain}/db.sqlite3";
          };
        };
        identity_providers.oidc = {
          enforce_pkce = "public_clients_only";
          minimum_parameter_entropy = 8;
          # Authelia puts email/profile claims only in userinfo by default.
          # MailFlow reads the ID token alone and refuses a login without
          # email_verified there; the mailflow client (authelia-secrets) names
          # this policy.
          claims_policies.id_token_claims.id_token = ["email" "email_verified" "preferred_username" "name" "groups"];
        };
      };
      settingsFiles = [config.sops.secrets.authelia-secrets.path];
      secrets.manual = true;
    };
  in {
    media.services.auth = {
      port = 9091;
      bypassAuth = true;
      tailscaleExposed = true;
    };
    media.services.dex = {};
    media.services.users = {};

    sops.secrets.dex-clients-tailscale-secret = {};
    sops.secrets.dex-clients-qui-secret = {};
    sops.secrets.lldap-env.mode = "0444";
    sops.secrets.lldap-password.mode = "0400";
    sops.secrets.authelia-secrets.mode = "0444";

    services.dex = {
      enable = true;
      environmentFile = config.sops.secrets.lldap-env.path;
      settings = {
        issuer = "https://${authDomain}";
        storage = {
          type = "sqlite3";
          config.host = "/var/lib/dex/dex.db";
        };
        web = {
          http = "0.0.0.0:${toString services.dex.port}";
        };
        enablePasswordDB = true;
        staticClients = [
          {
            id = "tailscale";
            name = "Tailscale";
            redirectURIs = ["https://login.tailscale.com/a/oauth_response"];
            secretFile = config.sops.secrets.dex-clients-tailscale-secret.path;
          }
          {
            id = "qui";
            name = "Qui";
            redirectURIs = ["https://qui.arsfeld.one/api/auth/oidc/callback"];
            secretFile = config.sops.secrets.dex-clients-qui-secret.path;
          }
        ];
        staticPasswords = [
          {
            email = "alex@${authDomain}";
            hash = "$2y$10$vTnuL0D2crbZIBOgE3TpK.vD9dzwDDt3c8YxGvTNSaYbvfJf7hWSi";
            username = "admin";
            userID = "1847de6f-4be1-4dac-8de0-acdf57b01952";
          }
        ];
        connectors = [
          {
            type = "ldap";
            id = "ldap";
            name = "LDAP";
            config = {
              host = "127.0.0.1:3890";
              insecureNoSSL = true;
              insecureSkipVerify = true;
              bindDN = "uid=admin,ou=people,dc=rosenfeld,dc=one";
              bindPW = "$LLDAP_LDAP_USER_PASS";
              userSearch = {
                baseDN = "ou=people,dc=rosenfeld,dc=one";
                username = "uid";
                idAttr = "uid";
                emailAttr = "mail";
                nameAttr = "displayName";
                preferredUsernameAttr = "uid";
              };
              groupSearch = {
                baseDN = "ou=groups,dc=rosenfeld,dc=one";
                filter = "(objectClass=groupOfUniqueNames)";
                userMatchers = [
                  {
                    userAttr = "DN";
                    groupAttr = "member";
                  }
                ];
                nameAttr = "cn";
              };
            };
          }
        ];
      };
    };

    services.lldap = {
      enable = true;
      silenceForceUserPassResetWarning = true;
      settings = {
        http_url = "https://users.${mediaDomain}";
        ldap_user_email = "admin@${authDomain}";
        ldap_user_dn = "admin";
        ldap_base_dn = "dc=rosenfeld,dc=one";
        http_port = services.users.port;
      };
      environmentFile = config.sops.secrets.lldap-env.path;
      environment.LLDAP_LDAP_USER_PASS_FILE = config.sops.secrets.lldap-password.path;
    };

    # Authelia instance for arsfeld.one domain
    services.authelia.instances."${autheliaConfig}" = mkAutheliaInstance {
      domain = mediaDomain;
      port = 9091;
    };

    services.redis.servers."authelia-${autheliaConfig}" = {
      enable = true;
      user = "authelia-${autheliaConfig}";
      port = 0;
      unixSocketPerm = 600;
    };
  };
}
