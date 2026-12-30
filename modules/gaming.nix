# Gaming configuration module inspired by Bazzite
# Provides comprehensive gaming setup with performance optimizations
{inputs, ...}: {
  flake.modules.nixos.gaming = {
    key = "modules/gaming";
    imports = [
      ({
        config,
        options,
        pkgs,
        lib,
        ...
      }: let
        cfg = config.constellation.gaming;

        # Toggles gaming-boost.service. gamemoded runs as a *user* service, so its
        # custom start/end hooks cannot set properties on a system unit themselves;
        # this plus the polkit rule below is the privilege bridge. User slices in
        # backgroundUserSlices are the user's own units, so it pins those directly.
        # Their failure is reported but never blocks the system-side boost.
        gamingBoost = let
          userSlices = lib.optionals (cfg.backgroundCpus != null) cfg.backgroundUserSlices;
          setUserSlices = value:
            lib.concatMapStrings (slice: ''
              systemctl --user set-property --runtime ${lib.escapeShellArgs [slice value]} ||
                echo "gaming-boost: could not set ${value} on ${slice}" >&2
            '')
            userSlices;
        in
          pkgs.writeShellApplication {
            name = "gaming-boost";
            runtimeInputs = [config.systemd.package];
            text = ''
              case "''${1:-}" in
                on)
                  ${setUserSlices "AllowedCPUs=${toString cfg.backgroundCpus}"}
                  exec systemctl start --no-block gaming-boost.service
                  ;;
                off)
                  ${setUserSlices "AllowedCPUs="}
                  exec systemctl stop --no-block gaming-boost.service
                  ;;
                *)
                  echo "usage: gaming-boost on|off" >&2
                  exit 2
                  ;;
              esac
            '';
          };

        # Registers every Steam game with gamemoded, so GameMode needs no
        # `gamemoderun %command%` per game. Steam runs each game, native or Proton,
        # under a `reaper SteamLaunch AppId=<id>` process that lives exactly as long
        # as the game, so registering the reaper scopes GameMode to the game's
        # lifetime. gamemoded expires dead PIDs itself, which fires custom.end; this
        # never unregisters.
        #
        # RegisterGameByPID over D-Bus, not `gamemoded -r <pid>`: -r is a toggle, so
        # a watcher restarted mid-game would switch GameMode off for that game.
        # RegisterGameByPID on a known PID returns -1 and changes nothing.
        #
        # Per-process effects (renice, ioprio) land on the reaper rather than the
        # game; the system-wide ones (gaming-boost, governor, GPU level) are why
        # this exists.
        gamemodeSteamWatch = pkgs.writeShellApplication {
          name = "gamemode-steam-watch";
          runtimeInputs = [config.systemd.package pkgs.procps];
          text = ''
            declare -A seen=()
            while true; do
              unset live
              declare -A live=()
              while read -r pid; do
                live[$pid]=1
                [[ -n ''${seen[$pid]:-} ]] && continue
                # Retry only when gamemoded was unreachable. A reply other than
                # `i 0` (already registered, rejected) would be the same next time.
                if ! reply=$(busctl --user call com.feralinteractive.GameMode \
                  /com/feralinteractive/GameMode com.feralinteractive.GameMode \
                  RegisterGameByPID ii "$$" "$pid" 2>&1); then
                  echo "could not reach gamemoded for Steam game reaper $pid: $reply" >&2
                  continue
                fi
                seen[$pid]=1
                if [[ $reply == "i 0" ]]; then
                  echo "registered Steam game reaper $pid"
                else
                  echo "gamemoded did not register Steam game reaper $pid: $reply" >&2
                fi
              done < <(pgrep -f '^reaper SteamLaunch AppId=' || true)
              for pid in "''${!seen[@]}"; do
                [[ -n ''${live[$pid]:-} ]] || unset "seen[$pid]"
              done
              sleep 2
            done
          '';
        };
      in {
        # Chaotic-Nyx: source of the CachyOS BORE kernel below (and of
        # nvidia_cachyos-bore, which blackbird's hardware config uses). The overlay's
        # own enable defaults to true; it is set explicitly below so importing this
        # module is what turns it on. nyx-cache is in common.nix; nyx-registry is
        # deliberately not imported (common.nix already registers every flake input).
        imports = [inputs.chaotic.nixosModules.nyx-overlay];

        options.constellation.gaming = {
          kernelOptimizations = lib.mkOption {
            type = lib.types.bool;
            default = true;
            description = ''
              Select the CachyOS BORE kernel (Chaotic-Nyx linuxPackages_cachyos-bore)
              and apply gaming kernel parameters. Disable to fall back to the stock kernel.
            '';
          };

          gamingMode = lib.mkOption {
            type = lib.types.bool;
            default = true;
            description = ''
              Hook gamemode's start/end events so background build capacity yields to
              the running game (see backgroundCpus). Replaces the old gaming-mode
              unit, which pkill'd dev processes and dropped the page cache the game
              was about to need.
            '';
          };

          backgroundCpus = lib.mkOption {
            type = lib.types.nullOr lib.types.str;
            default = null;
            example = "8-15";
            description = ''
              CPU set that background build work (nix-daemon) is confined to while a
              game runs, as a systemd AllowedCPUs= value. Null leaves the CPU set
              alone and applies only the CPUWeight/IOWeight de-prioritisation.

              This is the knob that actually makes builds yield. nix-daemon.service
              lives in system.slice and a game lives in user.slice, and CPUWeight only
              arbitrates between siblings sharing a parent cgroup — so weight alone
              reorders nix-daemon against other system.slice units and never against
              the game. AllowedCPUs is absolute and works across the tree.

              Set it to the efficiency cores on a hybrid CPU. On raider's i5-12500H,
              "8-15" is the eight E-cores; 0-7 are the four SMT P-cores.
            '';
          };

          backgroundUserSlices = lib.mkOption {
            type = lib.types.listOf lib.types.str;
            default = [];
            example = ["agents.slice"];
            description = ''
              User-manager slices confined to backgroundCpus while a game runs, the
              user-side counterpart of the nix-daemon confinement. gaming-boost runs
              as the user under gamemoded, so it sets these with systemctl --user and
              needs no polkit rule. Has no effect while backgroundCpus is null.
              Delegates cpuset to user@.service, which applies on the next login.
            '';
          };

          cpuVendor = lib.mkOption {
            type = lib.types.enum ["amd" "intel" "none"];
            default = "amd";
            description = "CPU vendor for frequency driver selection (amd_pstate or intel_pstate)";
          };

          performanceOsd = lib.mkOption {
            type = lib.types.bool;
            default = true;
            description = "Enable MangoHud performance overlay with Steam Deck-style preset cycling";
          };

          scheduler = lib.mkOption {
            type = lib.types.enum ["none" "lavd" "bpfland" "rusty"];
            default = "none";
            description = ''
              sched_ext BPF scheduler to run via services.scx-loader.
              - lavd: Latency-Aware Virtual Deadline (mixed desktop + dev + gaming)
              - bpfland: Simpler priority model, pure gaming boxes
              - rusty: Multi-domain round-robin, heavy compile workloads (hurts game latency)
              - none: Stock EEVDF/CFS (no scx daemon)
            '';
          };

          waylandByDefault = lib.mkOption {
            type = lib.types.bool;
            default = false;
            description = ''
              Run every Windows game as a Wayland client. PROTON_ENABLE_WAYLAND only
              reaches games that run on GE-Proton, and Steam prefers Valve's own
              per-game pin over its global default, so each Steam start (while Steam
              is not running) makes GE-Proton the global default and the tool of
              every game with a Proton prefix that has none chosen by hand. To keep
              one game on another tool, choose that tool in its Compatibility
              settings. Also sets the variable for the whole session, for Heroic,
              Lutris and umu. Native Linux games are unaffected.
            '';
          };

          wineTuning = {
            enable = lib.mkOption {
              type = lib.types.bool;
              default = true;
              description = ''
                Wine/Proton performance tuning: ntsync kernel module (+ uaccess udev
                rule), UMU launcher, moonlight-qt client, and relocation of DXVK/
                VKD3D/Mesa shader caches to /var/cache with higher size limits.
              '';
            };
          };

          gamescope = {
            width = lib.mkOption {
              type = lib.types.nullOr lib.types.int;
              default = null;
              description = ''
                Forced gamescope output width (-W). Null leaves it unset so gamescope
                uses the native display resolution — correct default for laptops and
                anything that isn't a fixed known panel. Set per-host (e.g. an
                ultrawide desktop) when you want to pin the output mode.
              '';
            };
            height = lib.mkOption {
              type = lib.types.nullOr lib.types.int;
              default = null;
              description = "Forced gamescope output height (-H). Null = native resolution.";
            };
            refreshRate = lib.mkOption {
              type = lib.types.nullOr lib.types.int;
              default = null;
              description = "Forced gamescope refresh rate (-r). Null = native refresh rate.";
            };
          };
        };

        config = lib.mkMerge [
          {chaotic.nyx.overlay.enable = lib.mkDefault true;}
          # OBS virtual camera. OBS finds the device by its exclusive_caps loopback,
          # not by number, so video_nr is just kept clear of real webcams, which take
          # two nodes each (raider's own uses video0 and video1).
          {
            boot = {
              # Kbuild's modules_install runs depmod on its own since Linux 7.3, so
              # v4l2loopback ships modules.dep & co., which collide with the kernel's
              # in aggregateModules' buildEnv. The aggregator regenerates them anyway.
              extraModulePackages = [
                (config.boot.kernelPackages.v4l2loopback.overrideAttrs (old: {
                  postInstall =
                    (old.postInstall or "")
                    + ''
                      rm -f $out/lib/modules/*/modules.*
                    '';
                }))
              ];
              kernelModules = ["v4l2loopback"];
              extraModprobeConfig = ''
                options v4l2loopback devices=1 video_nr=10 card_label="OBS Cam" exclusive_caps=1
              '';
            };
          }
          {
            # Gaming kernel optimizations
            boot = lib.mkIf config.constellation.gaming.kernelOptimizations {
              # BORE scheduler, from Chaotic-Nyx's CachyOS kernel. XanMod carries no
              # CONFIG_SCHED_BORE at all (only sched_ext), so BORE has to come from
              # here, and specifically from the `cachyos-bore` variant: the default
              # `linuxPackages_cachyos` (cachyos-lto) is EEVDF. BORE is compiled on
              # and enabled by default; verify after deploy with
              # `cat /proc/sys/kernel/sched_bore`.
              kernelPackages = lib.mkOverride 990 (pkgs.linuxPackages_cachyos-bore.extend (_: prev: {
                # nixpkgs' xone 0.5.8 does not build on Linux 7.4 (it calls
                # snd_card_free_on_error, now gone). Remove once nixpkgs has 0.6.2 or later.
                xone = prev.xone.overrideAttrs (finalAttrs: _: {
                  version = "0.6.2";
                  src = pkgs.fetchFromGitHub {
                    owner = "dlundqvist";
                    repo = "xone";
                    tag = "v${finalAttrs.version}";
                    hash = "sha256-rBGXDXx3PkuN+qSsl/oWJrqsdaUtoxowxe4OB6w3hFw=";
                  };
                });
              }));

              kernelParams =
                [
                  # Performance optimizations
                  "mitigations=off"
                  "nowatchdog"
                  "nmi_watchdog=0"

                  # Memory and I/O optimizations
                  "transparent_hugepage=always"
                  "vm.max_map_count=2147483642"

                  # Gaming-specific tweaks from SteamOS
                  "split_lock_detect=off"
                  "pci=noaer"
                  "preempt=full"

                  # Disable debug features
                  "loglevel=3"
                  "rd.udev.log_level=3"
                  "systemd.show_status=false"

                  # Disable zswap - conflicts with zram (double compression wastes RAM)
                  "zswap.enabled=0"

                  # Enable Pressure Stall Information (PSI metrics for monitoring)
                  "psi=1"
                ]
                ++ lib.optional (config.constellation.gaming.cpuVendor == "amd") "amd_pstate=active"
                ++ lib.optional (config.constellation.gaming.cpuVendor == "intel") "intel_pstate=active";

              kernel.sysctl = {
                # Network optimizations (BBR congestion control)
                "net.core.default_qdisc" = "cake";
                "net.ipv4.tcp_congestion_control" = "bbr";

                # Memory management (zram is RAM-backed, not disk; a moderately high
                # swappiness encourages compressing cold pages to free RAM for active
                # use). 100 was too aggressive — it evicted warm file-cache pages of
                # interactive apps under build load, causing major-fault storms and
                # desktop stalls. 80 still favours zram compression without thrashing.
                "vm.swappiness" = lib.mkDefault 80;
                "vm.vfs_cache_pressure" = 50;
                "vm.dirty_background_ratio" = 5;
                "vm.dirty_ratio" = 10;
                "vm.dirty_writeback_centisecs" = 1500; # 15s periodic writeback (reduces I/O stutter)
                "vm.compaction_proactiveness" = 0; # Disable proactive THP compaction (reduces latency spikes)

                # Gaming performance.
                # NOTE: the old kernel.sched_child_runs_first / sched_latency_ns /
                # sched_min_granularity_ns / sched_wakeup_granularity_ns knobs were
                # removed in Linux 6.6 with the transition to EEVDF.
                # Autogrouping isolates each session/terminal into its own task group,
                # preventing compile tasks from starving desktop and gaming threads.
                "kernel.sched_autogroup_enabled" = 1;
                "kernel.split_lock_mitigate" = 0;

                # File system
                "fs.file-max" = 2097152;
                "fs.aio-max-nr" = 1048576;

                # Socket buffer sizing, backlog, keepalive and MTU probing are left to
                # bpftune (services.bpftune below), which resizes them from observed
                # load. Static values here would be boot-time hints that bpftune
                # immediately overrides, leaving the declared config no longer
                # describing the running system. The two below aren't things bpftune
                # sizes, so they stay declarative — as do cake/bbr further up.
                "net.ipv4.tcp_fastopen" = 3;
                "net.ipv4.tcp_syncookies" = 1;

                # SHM (shared memory) for games
                "kernel.shmmax" = 68719476736;
                "kernel.shmall" = 4294967296;
              };

              # ntsync: Wine/Proton synchronization primitive, in-tree since 6.14.
              # Loading the module eagerly exposes /dev/ntsync to the udev rule below.
              kernelModules =
                lib.optionals config.constellation.gaming.wineTuning.enable ["ntsync"]
                # bfq must be loaded for the SATA-SSD/HDD scheduler rules below to apply.
                ++ lib.optionals config.constellation.gaming.kernelOptimizations ["bfq"];

              blacklistedKernelModules = [
                "iTCO_wdt" # Disable watchdog
                "sp5100_tco" # AMD watchdog
              ];
            };

            # I/O scheduler tuning per device type + ntsync access for the active session
            services.udev.extraRules =
              lib.optionalString config.constellation.gaming.kernelOptimizations ''
                # NVMe: bypass scheduler (hardware handles queuing)
                ACTION=="add|change", SUBSYSTEM=="block", KERNEL=="nvme[0-9]*n[0-9]*", ATTR{queue/scheduler}="none"
                # SATA SSD: bfq. BFQ honours IO priorities and cgroup IO weights (used by
                # gaming-boost to deprioritize background builds under disk load),
                # ensuring interactive apps don't stall.
                ACTION=="add|change", SUBSYSTEM=="block", KERNEL=="sd[a-z]", ATTR{queue/rotational}=="0", ATTR{queue/scheduler}="bfq"
                # HDD: bfq (fair queuing, good for rotational)
                ACTION=="add|change", SUBSYSTEM=="block", KERNEL=="sd[a-z]", ATTR{queue/rotational}=="1", ATTR{queue/scheduler}="bfq"
              ''
              + lib.optionalString config.constellation.gaming.wineTuning.enable ''
                # ntsync: world-accessible Wine sync device. uaccess doesn't work
                # here because ntsync is a virtual misc device, not seat-bound, so
                # logind won't grant per-session ACLs. 0666 is what Arch/Bazzite ship.
                KERNEL=="ntsync", MODE="0666"
              '';

            # Wine/Proton tuning: relocate DXVK/VKD3D/Mesa shader caches to /var/cache
            # (on the fast NVMe), raise size limits so AAA titles don't thrash, and
            # tell Proton to use ntsync. 1777 sticky mode matches /tmp's trust model
            # so multiple users can populate caches without cross-user delete.
            environment.sessionVariables = lib.mkMerge [
              (lib.mkIf cfg.waylandByDefault {PROTON_ENABLE_WAYLAND = "1";})
              (lib.mkIf config.constellation.gaming.wineTuning.enable {
                DXVK_STATE_CACHE_PATH = "/var/cache/dxvk";
                DXVK_STATE_CACHE_MAX_ENTRIES = "2000000";
                __GL_SHADER_DISK_CACHE_PATH = "/var/cache/gl-shaders";
                MESA_SHADER_CACHE_DIR = "/var/cache/mesa-shaders";
                MESA_SHADER_CACHE_MAX_SIZE = "2G";
                PROTON_USE_NTSYNC = "1";
              })
            ];

            systemd.tmpfiles.rules = lib.mkIf config.constellation.gaming.wineTuning.enable [
              "d /var/cache/dxvk 1777 root root - -"
              "d /var/cache/gl-shaders 1777 root root - -"
              "d /var/cache/mesa-shaders 1777 root root - -"
            ];

            # Enable ZRAM for better memory management
            zramSwap = {
              enable = true;
              algorithm = "zstd";
              memoryPercent = 25;
            };

            # OOM protection - prevent system freeze under memory pressure
            services.earlyoom = {
              enable = true;
              freeMemThreshold = 5;
              freeMemKillThreshold = 2;
              freeSwapThreshold = 10;
              enableNotifications = true;
              extraArgs = [
                "--prefer"
                "(^|/)(nix-daemon|cc1plus|cc1|c\\+\\+|ld|lld)$"
                "--avoid"
                "(^|/)(Xwayland|gnome-shell|gamescope|steam)$"
              ];
            };

            # earlyoom (above) is our single userspace OOM killer: it acts on real
            # free-memory + free-swap thresholds with the prefer/avoid lists tuned for
            # build-vs-game contention. NixOS enables systemd-oomd by default, which
            # would be a second killer racing on PSI pressure with different policy —
            # disable it so kill decisions come from one place.
            systemd.oomd.enable = lib.mkForce false;

            # Core Gaming Software
            programs =
              {
                # Steam with all features
                steam = {
                  enable = true;
                  remotePlay.openFirewall = true;
                  dedicatedServer.openFirewall = true;
                  gamescopeSession.enable = true;

                  extraCompatPackages = with pkgs; [
                    proton-ge-bin
                  ];

                  # Native GTK theme for Steam
                  package = pkgs.steam.override {
                    extraEnv =
                      {
                        # Run Proton games as native Wayland clients (Wine's Wayland
                        # driver) instead of through XWayland. Under XWayland, Gala and
                        # Wine disagreed about a game's window: Wine kept a borderless
                        # game "maximized", Gala kept a maximized window below the top
                        # bar, so the picture was offset and jumped, and a separate
                        # fullscreen backdrop window could end up on top of the game.
                        # Honoured by GE-Proton (in extraCompatPackages below), not by
                        # Valve's Proton Experimental, so it takes effect for games set to
                        # GE-Proton (Steam's default compatibility tool, or per game;
                        # constellation.gaming.waylandByDefault does that for all games).
                        PROTON_ENABLE_WAYLAND = "1";
                      }
                      // lib.optionalAttrs config.constellation.gaming.performanceOsd {
                        MANGOHUD = "1";
                      };
                    extraPkgs = pkgs:
                      with pkgs; [
                        adwsteamgtk # Adwaita theme manager for Steam
                      ];
                    extraLibraries = pkgs: [];
                    # Runs before each start of Steam; see waylandByDefault.
                    extraPreBwrapCmds = lib.optionalString cfg.waylandByDefault ''
                      ${lib.getExe pkgs.python3} ${./_steam-default-proton.py} ${lib.escapeShellArg pkgs.proton-ge-bin.steamDisplayName} || true
                    '';
                  };
                };

                # GameMode for automatic optimizations
                gamemode = {
                  enable = true;
                  settings =
                    {
                      general = {
                        renice = 10;
                        inhibit_screensaver = 1;
                      };

                      gpu = {
                        apply_gpu_optimisations = "accept-responsibility";
                        gpu_device = 0;
                        amd_performance_level = "high";
                        nv_powermizer_mode = 1;
                      };

                      cpu = {
                        park_cores = "no";
                        # Do not let GameMode artificially restrict CPU core affinity. On
                        # Intel hybrid CPUs (P/E cores), GameMode's automatic pinning
                        # can restrict games to too few cores. The kernel's EEVDF scheduler
                        # and Intel Thread Director handle thread placement, while
                        # gamingBoost confines background build daemons to E-cores.
                        pin_cores = "no";
                      };
                    }
                    // lib.optionalAttrs cfg.gamingMode {
                      # Ride gamemode's own lifecycle rather than a manual toggle. These
                      # fire for every registered game: Steam games via
                      # gamemode-steam-watch, Lutris via gamemoderun by default, Heroic
                      # when its GameMode setting is on.
                      custom = {
                        start = "${gamingBoost}/bin/gaming-boost on";
                        end = "${gamingBoost}/bin/gaming-boost off";
                      };
                    };
                };

                # Gamescope compositor
                gamescope = let
                  gs = config.constellation.gaming.gamescope;
                in {
                  enable = true;
                  capSysNice = false;
                  # Output mode (-W/-H/-r) is host-configurable via
                  # constellation.gaming.gamescope.*. When unset, gamescope picks the
                  # native display mode — the right default for laptops. Pin it per-host
                  # for fixed panels (e.g. raider's 3440x1440@144 ultrawide).
                  args =
                    [
                      "--adaptive-sync"
                      "--immediate-flips"
                      "--force-grab-cursor"
                      # FSR upscaling — sharp Lanczos+RCAS instead of blurry bilinear
                      # when a game's render resolution doesn't match the output.
                      "-F fsr"
                    ]
                    ++ lib.optional (gs.width != null) "-W ${toString gs.width}"
                    ++ lib.optional (gs.height != null) "-H ${toString gs.height}"
                    ++ lib.optional (gs.refreshRate != null) "-r ${toString gs.refreshRate}"
                    ++ ["-f"];
                };

                # Plugins only load when wrapped into OBS, so they go here rather than
                # in systemPackages. The virtual camera is set up in boot below, not
                # with enableVirtualCamera, which hardcodes video_nr=1.
                obs-studio = {
                  enable = true;
                  plugins = with pkgs.obs-studio-plugins; [
                    obs-vkcapture
                    obs-vaapi
                    obs-pipewire-audio-capture
                    obs-backgroundremoval # webcam background blur, fed to the virtual camera
                  ];
                };
              }
              // lib.optionalAttrs (options.programs ? solaar) {
                solaar.enable = true;
              };

            # Gaming packages
            environment.systemPackages = with pkgs;
              [
                # Gaming platforms
                lutris
                bottles
                heroic
                itch

                # Wine and compatibility
                wineWow64Packages.stagingFull
                winetricks
                protontricks
                protonplus # GUI Proton-GE / compat-tool manager (updater for the baked proton-ge-bin)

                # Performance monitoring
                goverlay
                vkbasalt

                # Frame generation: Lossless Scaling as a Vulkan implicit layer + its
                # config GUI. GPU-vendor-agnostic (NVIDIA + AMD). The layer is inert
                # until configured and requires owning the paid "Lossless Scaling"
                # Steam app (Lossless.dll) to actually generate frames.
                lsfg-vk
                lsfg-vk-ui

                # System monitoring
                mission-center
                resources
                nvtopPackages.full

                # Input management
                antimicrox
                # Its Python project is called sccontroller, which fails nixpkgs' new
                # metadata check. Remove once nixpkgs sets this itself.
                (sc-controller.overridePythonAttrs {dontCheckPythonMetadata = true;})
                jstest-gtk
                game-devices-udev-rules

                # Streaming and recording
                gpu-screen-recorder
                gpu-screen-recorder-gtk

                # Discord
                (discord.override {
                  withOpenASAR = true;
                  withVencord = true;
                })

                # Vulkan tools
                vulkan-tools
                vulkan-loader
                vulkan-validation-layers
                vulkan-extension-layer

                # Additional gaming tools
                r2modman
                steamtinkerlaunch
                legendary-gl
                rare

                # Steam theming
                adwsteamgtk # GUI tool to install and manage Adwaita theme for Steam

                # Emulation
                retroarch
                retroarch-assets
                retroarch-joypad-autoconfig

                # RGB and hardware control
                openrgb-with-all-plugins
                piper
                solaar
                liquidctl
              ]
              ++ lib.optionals config.constellation.gaming.wineTuning.enable [
                # Unified launcher for non-Steam Proton games (upstream for Lutris/Heroic/Bottles).
                pkgs.umu-launcher
                # Moonlight client so raider can also receive streams from other Sunshine hosts.
                pkgs.moonlight-qt
              ]
              # AMD mobile TDP tuning. Gated on cpuVendor so it lands on Ryzen laptops
              # (blackbird) and skips Intel hosts (raider) automatically.
              ++ lib.optional (config.constellation.gaming.cpuVendor == "amd") pkgs.ryzenadj;

            # solaar's hid-parser caps flit_core below 4, which nixpkgs-unstable now ships. This
            # is nixpkgs' own fix (#607160), so once the channel has it the derivation is the
            # cached one again: delete the overlay then.
            nixpkgs.overlays = [
              (_: prev: {
                pythonPackagesExtensions =
                  prev.pythonPackagesExtensions
                  ++ [
                    (_: python-prev: {
                      hid-parser = python-prev.hid-parser.overridePythonAttrs {
                        postPatch = ''
                          substituteInPlace pyproject.toml \
                            --replace-fail "'flit_core >=3.2,<4'" "'flit_core'"
                        '';
                      };
                    })
                  ];
              })
            ];

            # Hardware support
            hardware = {
              # Controller support
              xone.enable = true;
              xpadneo.enable = true;
              steam-hardware.enable = true;

              # Logitech support
              logitech.wireless =
                {
                  enable = true;
                }
                // lib.optionalAttrs (!(options.programs ? solaar)) {
                  enableGraphical = true;
                };
            };

            # Audio optimizations for gaming
            services.pipewire.wireplumber.configPackages = lib.mkIf config.services.pipewire.enable [
              (pkgs.writeTextDir "share/wireplumber/wireplumber.conf.d/51-alsa-gaming.conf" ''
                monitor.alsa.rules = [
                  {
                    matches = [
                      {
                        node.name = "~alsa_output.*"
                      }
                    ]
                    actions = {
                      update-props = {
                        api.alsa.period-size = 256
                        api.alsa.period-num = 3
                        api.alsa.headroom = 1024
                        session.suspend-timeout-seconds = 0
                        resample.quality = 10
                        resample.disable = false
                        channelmix.normalize = false
                        channelmix.mix-lfe = false
                        audio.channels = 2
                        audio.format = "S24_LE"
                        audio.rate = 48000
                        audio.position = "FL,FR"
                      }
                    }
                  }
                ]
              '')
            ];

            # Service configuration
            services = {
              # Input management
              ratbagd.enable = true;
              joycond.enable = true;

              # LACT is off. It was enabled to replace corectrl, on the grounds that
              # lactd applies saved fan/power/clock profiles at boot and headless,
              # where corectrl only applied settings while its tray app ran.
              #
              # That never came true. Neither host ever had a profile to apply:
              # /etc/lact/config.yaml on both raider and blackbird carries no `gpus:`
              # section at all and `current_profile: null`. The one setting that would
              # let it do the interesting AMD work, hardware.amdgpu.overdrive.enable,
              # is deliberately off (it adds amdgpu.ppfeaturemask=0xffffffff at boot
              # and is a separate decision), so the fan-curve and undervolt paths were
              # unreachable too. What remained was a root daemon holding every GPU
              # device node open for a GUI that was only used to read numbers.
              #
              # On blackbird that hurt: lactd holds /dev/nvidia0, /dev/nvidiactl and
              # /dev/nvidia-uvm for the whole session, which blocks the module reload
              # that nvidia-unclamp-tgp needs to clear that host's 30 W dGPU clamp.
              #
              # Re-enabling is fine if someone actually saves a profile — but save the
              # profile first, and turn on amdgpu.overdrive if fan/undervolt is the
              # goal, or it will be inert again.
              lact.enable = false;

              # BPF-driven network autotuning, replacing the static net.core.*/
              # net.ipv4.tcp_* buffer sizing that used to sit in boot.kernel.sysctl.
              # Note upstream bpftune has none of Bazzite's game-detection patches —
              # this is generic TCP/neigh autotuning.
              bpftune.enable = true;

              # Power management for gaming
              tlp = {
                enable = lib.mkDefault false; # Usually conflicts with gaming
              };
            };

            # Yield background build capacity to a running game.
            #
            # This replaces the old destructive gaming-mode unit (which pkill'd build
            # processes and dropped caches) with cgroup-based throttling. When a game
            # starts, gaming-boost sets CPUWeight=20 / IOWeight=20 and confines
            # nix-daemon to background E-cores via AllowedCPUs, leaving P-cores and
            # I/O bandwidth unconstrained for the game and desktop UI.
            #
            # Properties are set --runtime so nothing survives a reboot, and assigning a
            # property an empty value resets it to the unit's default.
            systemd.services.gaming-boost = lib.mkIf cfg.gamingMode {
              description = "Yield background build capacity to a running game";
              serviceConfig = let
                setProperty = args: "${config.systemd.package}/bin/systemctl set-property --runtime nix-daemon.service ${lib.escapeShellArgs args}";
                applied =
                  ["CPUWeight=20" "IOWeight=20"]
                  ++ lib.optional (cfg.backgroundCpus != null) "AllowedCPUs=${cfg.backgroundCpus}";
                cleared =
                  ["CPUWeight=" "IOWeight="]
                  ++ lib.optional (cfg.backgroundCpus != null) "AllowedCPUs=";
              in {
                Type = "oneshot";
                RemainAfterExit = true;
                ExecStart = setProperty applied;
                ExecStop = setProperty cleared;
              };
            };

            # AllowedCPUs on a user slice is silently a no-op unless the user manager
            # is delegated the cpuset controller; systemd's default omits it. Takes
            # effect only once user@<uid>.service restarts (log out and back in).
            systemd.services."user@".serviceConfig.Delegate =
              lib.mkIf (cfg.gamingMode && cfg.backgroundCpus != null && cfg.backgroundUserSlices != [])
              "cpu cpuset io memory pids";

            # gamemoded runs as a user service and so cannot manage a system unit on its
            # own. Scope the grant to this one unit; wheel rather than the gamemode group
            # because processes under user@.service are not attached to a logind session,
            # which makes subject.active/subject.local unreliable here, and wheel already
            # holds full sudo — this adds no privilege.
            security.polkit.extraConfig = lib.mkIf cfg.gamingMode ''
              polkit.addRule(function(action, subject) {
                if (action.id == "org.freedesktop.systemd1.manage-units" &&
                    action.lookup("unit") == "gaming-boost.service" &&
                    subject.isInGroup("wheel")) {
                  return polkit.Result.YES;
                }
              });
            '';

            # Not gated on gamingMode: GameMode itself is on wherever gaming is, and
            # the governor/GPU effects apply without gaming-boost.
            systemd.user.services.gamemode-steam-watch = {
              description = "Register Steam games with GameMode";
              wantedBy = ["graphical-session.target"];
              partOf = ["graphical-session.target"];
              after = ["graphical-session.target"];
              serviceConfig = {
                ExecStart = lib.getExe gamemodeSteamWatch;
                Restart = "on-failure";
              };
            };

            # Security settings that don't impact gaming
            security = {
              pam.loginLimits = [
                {
                  domain = "@gamemode";
                  item = "nice";
                  type = "-";
                  value = "-20";
                }
              ];

              allowSimultaneousMultithreading = true;
              forcePageTableIsolation = false;
              virtualisation.flushL1DataCache = "never";
            };

            # User groups for gaming
            users.groups.gamemode = {};

            # Firewall rules for gaming
            networking.firewall = {
              allowedTCPPorts = [27036 27037]; # Steam
              allowedUDPPorts = [27031 27036]; # Steam
            };

            # Fonts for game compatibility
            fonts = {
              packages = with pkgs; [
                corefonts
                vista-fonts
              ];

              fontconfig = {
                cache32Bit = true;
                allowBitmaps = true;
              };
            };
          }
          # sched_ext BPF scheduler (replaces the old system76-scheduler, which
          # caused high context switches and freezing). scx_lavd is CachyOS/Bazzite's
          # default for mixed desktop + dev + gaming workloads. Auto-falls back to
          # CFS if the BPF program errors. Requires kernel >= 6.12.
          #
          # scx-loader rather than the static services.scx: same daemon, same default
          # scheduler, but it also owns org.scx.Loader on the system bus so the
          # scheduler can be switched at runtime. We deliberately do NOT switch to its
          # Gaming mode from the gamemode hook — scx_lavd's default is already
          # --autopilot (it picks performance/powersave/balanced from load, and is
          # mutually exclusive with the --performance that Gaming mode would pass), so
          # switching would mostly duplicate autopilot while costing a BPF
          # unload/reload stall at both game start and exit.
          (lib.mkIf (cfg.scheduler != "none") {
            services.scx-loader = {
              enable = true;
              config.default_sched = "scx_${cfg.scheduler}";
            };
          })
          # The COSMIC module turns system76-scheduler back on by default. Besides the
          # context-switch problems above, it reniced cosmic-session to 12 at exec
          # (still under the greeter's system.slice cgroup), so every app the
          # session launched inherited the same nice as background builds.
          {
            services.system76-scheduler.enable = lib.mkForce false;
          }
        ];
      })
    ];
  };
}
