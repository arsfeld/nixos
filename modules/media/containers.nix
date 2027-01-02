# Media containers module
#
# This module provides a unified interface for managing containerized media services.
# It abstracts away the complexity of container configuration, networking, and
# integration with the gateway system.
#
# Key features:
# - Declarative container configuration with sensible defaults
# - Automatic port assignment based on service names
# - Gateway integration for authentication and routing
# - Support for hardware acceleration (GPU passthrough)
# - Volume management with proper permissions
# - Environment variable and secrets handling
# - Automatic container updates via watchtower
#
# Containers are exposed through the gateway with proper authentication and SSL termination.
{self, ...}: {
  flake.modules.nixos.media = {
    key = "modules/media/containers";
    imports = [
      ({
        config,
        lib,
        pkgs,
        ...
      }: let
        _config = config;
        vars = config.media.config;
        utils = import ./__utils.nix {inherit config lib pkgs;};
        nameToPort = import "${self}/common/nameToPort.nix";
        cfg = config.media.containers;
        exposedContainers =
          lib.filterAttrs
          (name: container: container.enable && container.listenPort != null)
          cfg;
        deployedContainers =
          lib.filterAttrs
          (name: container: container.enable)
          cfg;
        watchedContainers =
          lib.filterAttrs
          (name: container: container.enable && container.watchImage)
          cfg;
        # Container runtime backend (docker on basestar, podman elsewhere). The
        # oci-containers module names container units "${backend}-${name}", so the
        # image-watch logic must use the same backend rather than hardcoding podman.
        backend = config.virtualisation.oci-containers.backend;
        backendPkg =
          if backend == "docker"
          then config.virtualisation.docker.package
          else config.virtualisation.podman.package;
        backendBin = "${backendPkg}/bin/${backend}";
        # linuxserver images start as root under s6 and drop to PUID/PGID, which
        # needs these. Every other image starts with none and is given what it
        # needs explicitly.
        linuxserverCaps = vars.linuxserverCaps;
        isLinuxserver = image:
          lib.hasPrefix "ghcr.io/linuxserver/" image || lib.hasPrefix "lscr.io/linuxserver/" image;
      in {
        options.media.containers = lib.mkOption {
          type = lib.types.attrsOf (lib.types.submodule ({config, ...}: {
            options = {
              enable = lib.mkOption {
                type = lib.types.bool;
                default = true;
                description = ''
                  Whether to enable this media container.
                  Disabled containers are completely removed from the system.
                '';
              };
              name = lib.mkOption {
                type = lib.types.str;
                default = config._module.args.name;
                description = ''
                  Name of the container. Used for service naming, DNS entries,
                  and container identification. Defaults to the attribute name.
                '';
              };
              listenPort = lib.mkOption {
                type = lib.types.nullOr lib.types.int;
                default = null;
                description = ''
                  Port the container's service listens on internally.
                  If null, the container won't be exposed through the gateway.
                '';
              };
              exposePort = lib.mkOption {
                type = lib.types.nullOr lib.types.int;
                default = null;
                description = ''
                  Port to expose on the host system.
                  If null, defaults to listenPort. Use a different value to avoid conflicts.
                '';
              };
              exposeAddress = lib.mkOption {
                type = lib.types.nullOr lib.types.str;
                default = null;
                example = "127.0.0.1";
                description = ''
                  Host address to publish the port on; null publishes on all of them.
                  Set it to loopback, with the service's `host` to match, when the app
                  trusts Authelia's Remote-User header, which any client that skips
                  Caddy could forge.
                '';
              };
              image = lib.mkOption {
                type = lib.types.str;
                default = "ghcr.io/linuxserver/${config.name}";
                description = ''
                  Docker image to use for this container.
                  Defaults to the LinuxServer.io image for the service name.
                '';
              };
              volumes = lib.mkOption {
                type = lib.types.listOf lib.types.str;
                default = [];
                description = ''
                  Additional volumes to mount in the container.
                  Format: "host_path:container_path:options"
                '';
              };
              environment = lib.mkOption {
                type = lib.types.attrs;
                default = {};
                description = ''
                  Additional environment variables to pass to the container.
                  These are merged with the default media service environment.
                '';
              };
              environmentFiles = lib.mkOption {
                type = lib.types.listOf lib.types.str;
                default = [];
                description = ''
                  List of files containing environment variables to load.
                  Useful for passing secrets without exposing them in the configuration.
                '';
              };
              extraOptions = lib.mkOption {
                type = lib.types.listOf lib.types.str;
                default = [];
                description = ''
                  Additional options to pass to the container runtime.
                  For example: ["--gpus=all"] for GPU support.
                '';
              };
              cmd = lib.mkOption {
                type = lib.types.listOf lib.types.str;
                default = [];
                description = ''
                  Command to run in the container. Forwarded to
                  virtualisation.oci-containers.containers.<name>.cmd.
                '';
              };
              configDir = lib.mkOption {
                type = lib.types.nullOr lib.types.str;
                default = "/config";
                description = ''
                  Path inside the container where configuration files are stored.
                  This directory will be mapped to a host volume for persistence.
                '';
              };
              mediaVolumes = lib.mkOption {
                type = lib.types.bool;
                default = false;
                description = ''
                  Whether to mount standard media directories (downloads, movies, tv, etc.)
                  into the container. Useful for media servers and download clients.
                '';
              };
              network = lib.mkOption {
                type = lib.types.nullOr lib.types.str;
                default = null;
                description = ''
                  Docker network to attach the container to.
                  If null, uses the default bridge network.
                '';
              };
              privileged = lib.mkOption {
                type = lib.types.bool;
                default = false;
                description = ''
                  Run the container with extended privileges.
                  Required for some containers that need low-level system access.
                  WARNING: Use with caution as it reduces container isolation.
                '';
              };
              devices = lib.mkOption {
                type = lib.types.listOf lib.types.str;
                default = [];
                description = ''
                  List of host devices to pass through to the container.
                  Format: "/dev/device:/dev/device:rwm"
                  Commonly used for GPU or hardware transcoding devices.
                '';
              };
              # host option removed - containers are always deployed on the host that enables them
              settings = lib.mkOption {
                type = utils.gatewayConfig;
                default = {};
                description = "Extra settings for the media gateway";
              };
              watchImage = lib.mkOption {
                type = lib.types.bool;
                default = false;
                description = ''
                  Whether to watch for new container images and auto-restart.
                  When enabled, a systemd timer polls the registry at the configured
                  interval and restarts the container when a new image is detected.
                '';
              };
              watchImageInterval = lib.mkOption {
                type = lib.types.str;
                default = "5min";
                description = ''
                  How often to check for new container images.
                  Uses systemd time span format (e.g. "5min", "15min", "1h").
                  Only used when watchImage is true.
                '';
              };
              hardening = {
                enable = lib.mkOption {
                  type = lib.types.bool;
                  default = true;
                  description = ''
                    Run with --cap-drop=ALL, the capabilities in `caps`, and
                    no-new-privileges. Ignored for privileged containers. Opt out
                    only with a comment saying why; see
                    docs/superpowers/specs/2026-10-25-container-hardening-design.md.
                  '';
                };
                caps = lib.mkOption {
                  type = lib.types.listOf lib.types.str;
                  default =
                    if isLinuxserver config.image
                    then linuxserverCaps
                    else [];
                  defaultText = lib.literalExpression ''
                    if the image is ghcr.io/linuxserver/* or lscr.io/linuxserver/*
                    then ["CHOWN" "DAC_OVERRIDE" "FOWNER" "SETUID" "SETGID" "KILL"]
                    else []
                  '';
                  description = ''
                    Capabilities, without the CAP_ prefix, added back after
                    --cap-drop=ALL. Comment any explicit value with the reason.
                  '';
                };
              };
            };
          }));
          default = {};
          description = "Media container definitions";
        };

        config = lib.mkIf (cfg != {}) {
          # Gateway configuration (shared between backends)
          media.gateway = {
            enable = lib.mkDefault (lib.length (lib.attrValues exposedContainers) > 0);

            services =
              lib.mapAttrs (name: container: {
                port = lib.mkIf (container.exposePort != null) container.exposePort;
                settings = lib.mkDefault container.settings;
              })
              exposedContainers;
          };

          # Directory creation for container volumes
          systemd.tmpfiles.rules = let
            createDir = path: "d ${path} 0775 ${vars.user} ${vars.group} -";
            getVolumeSource = volume: builtins.head (builtins.split ":" volume);
            isAbsolutePath = path: lib.hasPrefix "/" path;
            looksLikeFileMount = path: builtins.match ".*/[^/]+\\.[^/]+$" path != null;
            getManagedVolumePath = volume: let
              source = getVolumeSource volume;
            in
              if !isAbsolutePath source
              then null
              else if looksLikeFileMount source
              then builtins.dirOf source
              else source;
          in
            lib.flatten (
              lib.mapAttrsToList (
                name: container:
                  (lib.optional (container.configDir != null) (createDir "${vars.configDir}/${name}"))
                  ++ (map (path: createDir path) (lib.filter (path: path != null) (map getManagedVolumePath container.volumes)))
              )
              deployedContainers
            );

          # Systemd dependencies for containers with media volumes
          systemd.services = lib.mkMerge (
            (lib.mapAttrsToList (
                name: container:
                  lib.mkIf (container.enable && container.mediaVolumes) {
                    "${backend}-${name}" = {
                      after = ["mnt-storage.mount"];
                      requires = ["mnt-storage.mount"];
                    };
                  }
              )
              deployedContainers)
            ++ (lib.mapAttrsToList (
                name: container: {
                  "image-watch-${name}" = {
                    description = "Watch for container image updates: ${name}";
                    script = ''
                      # Wait for the container backend (docker/podman) to be ready
                      while ! ${backendBin} info >/dev/null 2>&1; do
                        sleep 1
                      done

                      # Build basic-auth header once. NTFY_PUBLISHER_{USER,PASS}
                      # come from /run/secrets/ntfy-publisher-env via
                      # serviceConfig.EnvironmentFile below. Fall back to
                      # unauthenticated if either is missing so a deploy-time
                      # regression doesn't crash the watcher.
                      NTFY_AUTH=""
                      if [ -n "''${NTFY_PUBLISHER_USER:-}" ] && [ -n "''${NTFY_PUBLISHER_PASS:-}" ]; then
                        NTFY_AUTH="Authorization: Basic $(printf '%s:%s' "$NTFY_PUBLISHER_USER" "$NTFY_PUBLISHER_PASS" | ${pkgs.coreutils}/bin/base64 -w0)"
                      fi

                      image_name="${container.image}"
                      container_name="${name}"

                      # Get current image ID if container is running
                      current_id=$(${backendBin} inspect "$container_name" -f '{{.Image}}' 2>/dev/null || echo "none")

                      # Pull new image
                      if ! ${backendBin} pull "$image_name"; then
                        echo "Failed to pull $image_name"
                        ${pkgs.curl}/bin/curl -s \
                          ''${NTFY_AUTH:+-H "$NTFY_AUTH"} \
                          -d "Failed to pull $image_name" \
                          -H "Title: Image Pull Failed: $container_name" \
                          -H "Priority: 4" \
                          -H "Tags: warning" \
                          https://ntfy.arsfeld.one/container-updates || true
                        exit 1
                      fi

                      # Get new image ID
                      new_id=$(${backendBin} inspect "$image_name" -f '{{.Id}}' 2>/dev/null)
                      if [ $? -ne 0 ]; then
                        echo "Failed to inspect new image $image_name"
                        exit 1
                      fi

                      echo "Current: $current_id"
                      echo "New:     $new_id"

                      if [ "$current_id" != "none" ] && [ "$current_id" != "$new_id" ]; then
                        echo "New image detected for $container_name, restarting..."
                        if ${pkgs.systemd}/bin/systemctl restart "${backend}-$container_name"; then
                          # The container is now on the new image, so the old image is
                          # dangling. Prune it immediately rather than waiting for the
                          # weekly podman-prune: large, frequently-updated images (e.g.
                          # open-webui at ~4.5GB) otherwise pile up dangling copies and
                          # fill the disk, which makes the next pull fail.
                          ${backendBin} image prune -f >/dev/null 2>&1 || true
                          ${pkgs.curl}/bin/curl -s \
                            ''${NTFY_AUTH:+-H "$NTFY_AUTH"} \
                            -d "Updated $image_name (''${current_id:0:12} → ''${new_id:0:12})" \
                            -H "Title: Container Updated: $container_name" \
                            -H "Priority: 3" \
                            -H "Tags: package,white_check_mark" \
                            https://ntfy.arsfeld.one/container-updates || true
                        else
                          ${pkgs.curl}/bin/curl -s \
                            ''${NTFY_AUTH:+-H "$NTFY_AUTH"} \
                            -d "Pulled new image but restart failed for $container_name" \
                            -H "Title: Container Restart Failed: $container_name" \
                            -H "Priority: 4" \
                            -H "Tags: warning" \
                            https://ntfy.arsfeld.one/container-updates || true
                          exit 1
                        fi
                      fi
                    '';
                    serviceConfig = {
                      Type = "oneshot";
                      User = "root";
                      EnvironmentFile = "/run/secrets/ntfy-publisher-env";
                    };
                    wants = ["${backend}.service" "network-online.target"];
                    after = ["${backend}.service" "network-online.target"];
                  };
                }
              )
              watchedContainers)
          );

          # Systemd timers for image-watched containers
          systemd.timers = lib.mkMerge (
            lib.mapAttrsToList (
              name: container: {
                "image-watch-${name}" = {
                  wantedBy = ["timers.target"];
                  timerConfig = {
                    OnBootSec = "2min";
                    OnUnitActiveSec = container.watchImageInterval;
                  };
                };
              }
            )
            watchedContainers
          );

          # Create services.json with debug information
          environment.etc."services.json".source = let
            debugInfo =
              lib.mapAttrs (name: container: {
                listenPort = container.listenPort;
                exposePort =
                  if container.exposePort != null
                  then container.exposePort
                  else nameToPort name;
                portMapping = "${toString (
                  if container.exposePort != null
                  then container.exposePort
                  else nameToPort name
                )}:${toString container.listenPort}";
              })
              exposedContainers;
          in
            pkgs.writeText "services.json" (builtins.toJSON debugInfo);

          # OCI container definitions
          virtualisation.oci-containers.containers = lib.mkMerge (
            lib.mapAttrsToList (
              name: container:
                lib.mkIf container.enable {
                  ${name} = {
                    image = container.image;
                    cmd = container.cmd;
                    environment =
                      {
                        PUID = toString vars.puid;
                        PGID = toString vars.pgid;
                        TZ = vars.tz;
                      }
                      // container.environment;
                    environmentFiles = container.environmentFiles;
                    ports = let
                      exposePort = config.media.gateway.services.${name}.port;
                      address = lib.optionalString (container.exposeAddress != null) "${container.exposeAddress}:";
                      portMapping = "${address}${toString exposePort}:${toString container.listenPort}";
                    in
                      lib.optional (container.listenPort != null) portMapping;
                    volumes =
                      container.volumes
                      ++ (lib.optional (container.configDir != null) "${vars.configDir}/${name}:${container.configDir}")
                      ++ (lib.optionals container.mediaVolumes [
                        "${vars.dataDir}/files:/files"
                        "${vars.dataDir}/files:${vars.dataDir}/files"
                        "${vars.storageDir}/media:/media"
                        "${vars.storageDir}/media:${vars.storageDir}/media"
                      ]);
                    extraOptions = lib.flatten [
                      (lib.optional (container.network != null) "--network=${container.network}")
                      (lib.optional container.privileged "--privileged")
                      (lib.optionals (container.hardening.enable && !container.privileged) (
                        ["--cap-drop=ALL"]
                        ++ map (cap: "--cap-add=${cap}") container.hardening.caps
                        ++ ["--security-opt=no-new-privileges"]
                      ))
                      (map (device: "--device=${device}") container.devices)
                      container.extraOptions
                    ];
                  };
                }
            )
            deployedContainers
          );
        };
      })
    ];
  };
}
