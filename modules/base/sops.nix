# Constellation sops module
#
# This module provides sops-nix infrastructure setup for hosts.
# It configures age decryption with a per-host post-quantum key and sets the
# default secrets file path.
#
# The module is a thin wrapper around sops-nix that handles infrastructure setup.
# Use the standard sops.secrets options for defining secrets.
#
# Key features:
# - A post-quantum age key per host, generated on first activation
# - Sets defaultSopsFile to secrets/sops/<hostname>.yaml
#
# Usage:
#   # Use standard sops-nix configuration for secrets
#   sops.secrets = {
#     # Host-specific secrets (uses defaultSopsFile)
#     ntfy-env = { mode = "0444"; };
#
#     # Common secrets (use exposed commonSopsFile)
#     shared-api-key = {
#       sopsFile = config.constellation.sops.commonSopsFile;
#       mode = "0400";
#     };
#   };
{self, ...}: {
  flake.modules.nixos.base = {
    key = "modules/base/sops";
    imports = [
      ({
        lib,
        config,
        pkgs,
        ...
      }: let
        cfg = config.constellation.sops;
        pqKeyFile = "/var/lib/sops-nix/key-pq.txt";
        hostname =
          if cfg.hostname != null
          then cfg.hostname
          else config.networking.hostName;
      in {
        options.constellation.sops = {
          hostname = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            description = ''
              Hostname to use for determining the default secrets file path.
              Defaults to config.networking.hostName if not set.
            '';
            default = null;
          };

          commonSopsFile = lib.mkOption {
            type = lib.types.path;
            description = ''
              Path to the common secrets file shared across all hosts.
              Use this in sops.secrets.<name>.sopsFile for cross-host secrets.
            '';
            default = "${self}/secrets/sops/common.yaml";
            readOnly = true;
          };
        };

        config = {
          # Configure sops-nix infrastructure
          sops = {
            # Set default secrets file to host-specific file
            defaultSopsFile = "${self}/secrets/sops/${hostname}.yaml";

            age = {
              # The recipients in .sops.yaml are post-quantum hybrid keys
              # (ML-KEM-768 + X25519, `age1pq1…`), because this repo is public
              # and its ciphertext can be harvested now and decrypted once
              # X25519 falls. A hybrid key cannot be derived from the ed25519
              # host key, so each host keeps its own, minted on first
              # activation below. sops-nix's own `generateKey` only makes
              # classic X25519 keys, hence the activation script.
              keyFile = pqKeyFile;
              generateKey = false;
              # The ssh-derived X25519 identity is still loaded so a host
              # with no PQ recipient yet (one that was offline during the
              # migration) can decrypt whatever is still wrapped to it.
              # Decrypting with it weakens nothing: what matters is which
              # recipients a file is wrapped to, and .sops.yaml lists only PQ.
              sshKeyPaths = ["/etc/ssh/ssh_host_ed25519_key"];
            };

            # Secrets are defined directly via sops.secrets in host configuration
          };

          # Print the recipient for .sops.yaml with:
          #   sudo age-keygen -y /var/lib/sops-nix/key-pq.txt
          # A host reflashed or reinstalled gets a new key: put its recipient
          # in .sops.yaml, `sops updatekeys` the files it reads, and deploy
          # again (the first deploy only mints the key; its secrets fail to
          # decrypt until the second).
          system.activationScripts = lib.mkIf (config.sops.secrets != {}) {
            sops-pq-age-key = lib.stringAfter [] ''
              if [[ ! -s ${pqKeyFile} ]]; then
                echo generating post-quantum sops age key...
                mkdir -p "$(dirname ${pqKeyFile})"
                rm -f ${pqKeyFile}.tmp
                (umask 077; ${pkgs.age}/bin/age-keygen -pq -o ${pqKeyFile}.tmp) \
                  && mv ${pqKeyFile}.tmp ${pqKeyFile}
              fi
            '';
            setupSecrets.deps = ["sops-pq-age-key"];
          };
        };
      })
    ];
  };
}
