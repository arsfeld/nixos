{
  config,
  pkgs,
  lib,
  inputs,
  osConfig ? null,
  ...
}: let
  inherit (pkgs) stdenv;
  inherit (lib) mkIf optionals mkBefore; # Added mkBefore
  hostname =
    if osConfig != null
    then osConfig.networking.hostName
    else "";
  nvidia-offload = pkgs.writeShellScriptBin "nvidia-offload" ''
    export __NV_PRIME_RENDER_OFFLOAD=1
    export __NV_PRIME_RENDER_OFFLOAD_PROVIDER=NVIDIA-G0
    export __GLX_VENDOR_LIBRARY_NAME=nvidia
    export __VK_LAYER_NV_optimus=NVIDIA_only
    exec "$@"
  '';

  claude-notify = pkgs.writeScriptBin "claude-notify" (builtins.readFile ./scripts/claude-notify);

  # zellij decides a session exists by probing its socket, and when the probe
  # fails `attach --create` starts a second server that unlinks the first one's
  # socket before binding. The first server keeps running with its clients
  # attached but can never be attached to again. Refuse to create a session
  # whose server process is still alive; ZELLIJ_GUARD=0 bypasses.
  zellijGuard = pkgs.writeShellScript "zellij-guard" ''
    real=${pkgs.zellij}/bin/zellij
    creating=
    for a in "$@"; do
      case "$a" in
        -c | --create | -b | --create-background | -s | --session) creating=1 ;;
      esac
    done
    if [ -n "$creating" ] && [ "''${ZELLIJ_GUARD:-1}" != 0 ] && command -v pgrep >/dev/null; then
      # Not --short: that also lists exited, resurrectable sessions by bare
      # name, and an orphaned server looks exactly like one.
      live=$("$real" list-sessions --no-formatting 2>/dev/null | grep -v EXITED | cut -d' ' -f1 || true)
      while read -r pid cmd; do
        sock=''${cmd##*--server }
        name=''${sock##*/}
        for a in "$@"; do
          if [ "$a" = "$name" ] && ! grep -qxF -- "$name" <<<"$live"; then
            state=$(ls -la -- "$sock" 2>&1)
            msg="refusing to create '$name': server pid $pid is alive but does not answer on its socket ($state)"
            command -v logger >/dev/null && logger -t zellij-guard -- "$msg"
            echo "zellij-guard: $msg" >&2
            echo "zellij-guard: ZELLIJ_GUARD=0 to create anyway, which orphans that server" >&2
            exit 1
          fi
        done
      done < <(pgrep -u "$(id -u)" -af -- '/bin/zellij --server ' || true)
    fi
    exec "$real" "$@"
  '';
  zellijGuarded = pkgs.symlinkJoin {
    pname = "zellij-guarded";
    inherit (pkgs.zellij) version;
    paths = [pkgs.zellij];
    postBuild = ''
      rm $out/bin/zellij
      ln -s ${zellijGuard} $out/bin/zellij
    '';
  };

  # Every Claude Code process on raider runs in this user slice: the claude-rc
  # units via Slice=, interactive launches via the claude wrapper below. Login
  # session scopes (zellij over SSH) sit beside user@1000.service at equal
  # cpu.weight, and nice does not cross cgroups, so without this an agent's
  # rustc/beam builds compete with the desktop and games as an equal.
  agentsSlice = "agents.slice";
  # Per claude-rc server and per interactive session. The slice's MemoryHigh
  # only throttles: on 2026-12-22 one 8-way flutter test run held the whole
  # slice at it, every agent spent half an hour evicting and re-reading its own
  # files (load 89), and earlyoom saw 5 GB free and did nothing. Past this the
  # kernel kills the biggest process in that one cgroup instead.
  agentMemoryMax = "12G";

  llmAgentScripts = let
    pkgs' = inputs.llm-agents.packages.${pkgs.stdenv.hostPlatform.system} or {};
    entries = builtins.attrValues (
      builtins.foldl' (
        acc: name: let
          pkg = pkgs'.${name};
          binName = pkg.meta.mainProgram or name;
        in
          if acc ? ${binName}
          then acc
          else acc // {${binName} = name;}
      ) {} (builtins.attrNames pkgs')
    );
    mkAgentScript = name: let
      pkg = pkgs'.${name};
      binName = pkg.meta.mainProgram or name;
      run = ''nix run github:numtide/llm-agents.nix#${name} -- "$@"'';
    in
      pkgs.writeShellScriptBin binName (
        if binName == "claude" && hostname == "raider"
        then ''
          # Claude's scratch (task output, scratchpads) goes to disk: /tmp is a
          # tmpfs, its pages are charged to ${agentsSlice}, and 12 GB of them
          # had filled the slice's swap allowance. Not TMPDIR: flutter's
          # compiler writes ~65 MB/s there, which is why /tmp is in RAM
          # (modules/tmpfs.nix). Aged out by systemd.user.tmpfiles below.
          export CLAUDE_CODE_TMPDIR="$HOME/.cache/claude-tmp"
          ${pkgs.coreutils}/bin/mkdir -p -m 0700 "$CLAUDE_CODE_TMPDIR"
          # mydia's player tests default to 8 shards here, up to 16 GB.
          export MYDIA_PLAYER_TEST_SHARDS="''${MYDIA_PLAYER_TEST_SHARDS:-4}"

          # Enter ${agentsSlice} unless already inside it (claude-rc units are),
          # and only when the user manager is reachable.
          if ! ${pkgs.gnugrep}/bin/grep -q '/${agentsSlice}/' /proc/self/cgroup &&
            [ -S "''${XDG_RUNTIME_DIR:-/nonexistent}/bus" ]; then
            exec ${pkgs.systemd}/bin/systemd-run --user --scope --slice=${agentsSlice} -p MemoryMax=${agentMemoryMax} -p OOMPolicy=continue --collect --quiet -- ${run}
          fi
          exec ${run}
        ''
        else ''
          exec ${run}
        ''
      );
  in
    map mkAgentScript entries;

  # Claude Code remote-control servers, one per project, so sessions can be
  # opened from claude.ai/code or the mobile app. A server is bound to the
  # directory it starts in, hence one unit per project. It runs headless fine,
  # but the folder must already be trusted (run `claude` there once by hand).
  # nixos never uses worktrees; mydia only ever does.
  #
  # Keep the session pre-created in the directory (no
  # --no-create-session-in-dir): it is what writes bridge-pointer.json, and
  # that pointer is how a restart reattaches to the same environment. Without
  # it every restart registers a new environment and the app's saved one
  # answers "not found".
  claudeRcServices = let
    claude = lib.findFirst (p: p.name == "claude") null llmAgentScripts;
    # After=network-online.target is a system target the user manager cannot
    # see (and raider's reaches it before any link is up anyway), so wait for
    # DNS instead. The wired link has taken 85s after boot to get an address,
    # which outlasted the 60s this used to allow; 5 minutes covers that, and a
    # real outage still falls through to Restart=. TimeoutStartSec must exceed
    # it, since ExecStartPre counts against the 90s default.
    waitForApi = pkgs.writeShellScript "claude-rc-wait-for-api" ''
      for ((i = 0; i < 300; i++)); do
        ${lib.getExe' pkgs.getent "getent"} hosts api.anthropic.com >/dev/null && exit 0
        ${pkgs.coreutils}/bin/sleep 1
      done
      exit 0
    '';
    # The server redraws its whole status screen every second even without a
    # TTY, and every frame landed in the journal: 1.6M lines in two days from
    # one unit. Pass a line only when it was not in the previous frame (a
    # frame starts with a cursor-up escape), so the journal keeps transitions
    # (Connected, Reconnecting, a session appearing) and nothing else. Session
    # hyperlinks become "title <url>". pipefail keeps claude's exit status.
    dedupeFrames = ''
      {
        line = $0
        if (line ~ /\033\[[0-9]+A/) { delete prev; for (k in cur) prev[k] = 1; delete cur }
        line = gensub(/\033\]8;;([^\007]+)\007([^\033]*)\033\]8;;\007/, "\\2 <\\1>", "g", line)
        gsub(/\033\[[0-9;?]*[A-Za-z]/, "", line)
        cur[line] = 1
        if (!(line in prev)) { print line; fflush() }
      }
    '';
    runServer = project: extraArgs:
      pkgs.writeShellScript "claude-rc-${project}" ''
        set -o pipefail
        ${lib.getExe claude} remote-control --name raider-${project} --permission-mode auto ${extraArgs} 2>&1 |
          ${lib.getExe pkgs.gawk} ${lib.escapeShellArg dedupeFrames}
      '';
    projects = {
      code = "--spawn same-dir";
      nixos = "--spawn same-dir";
      mydia = "--spawn worktree";
    };
    # `code` is ~/Code itself, for work across projects or in one without a
    # server. It is not a git repository, so it cannot spawn worktrees.
    projectDir = project:
      if project == "code"
      then "Code"
      else "Code/${project}";
    # The llm-agents attribute the claude wrapper runs, for the upgrader.
    claudeAttr = let
      pkgs' = inputs.llm-agents.packages.${pkgs.stdenv.hostPlatform.system} or {};
    in
      lib.findFirst (n: (pkgs'.${n}.meta.mainProgram or n) == "claude") null (builtins.attrNames pkgs');
    # keep-old means nothing ever moves a server onto a newer Claude Code: it
    # keeps the version it started with. Once a day this restarts each server
    # whose sessions are all idle onto the latest one, retrying busy units
    # every 30 minutes; the script says how "idle" is decided.
    # `journalctl --user -u claude-rc-upgrade` shows each decision.
    upgrade = pkgs.writers.writePython3Bin "claude-rc-upgrade" {
      flakeIgnore = ["E501"];
    } (builtins.readFile ./scripts/claude-rc-upgrade.py);
    upgradeService = lib.optionalAttrs (claudeAttr != null) {
      claude-rc-upgrade = {
        Unit = {
          Description = "Move idle claude-rc servers onto the latest Claude Code";
          X-SwitchMethod = "keep-old";
        };
        Service = {
          Type = "exec";
          # The system's nix, so --refresh updates the same fetcher cache the
          # servers' `nix run` reads.
          Environment = ["PATH=/run/current-system/sw/bin"];
          ExecStart = lib.escapeShellArgs (
            ["${upgrade}/bin/claude-rc-upgrade" "github:numtide/llm-agents.nix#${claudeAttr}"]
            ++ builtins.attrNames projects
          );
        };
      };
    };
  in
    lib.optionalAttrs (hostname == "raider" && claude != null) (
      upgradeService
      // lib.mapAttrs' (project: extraArgs:
        lib.nameValuePair "claude-rc-${project}" {
          Unit = {
            Description = "Claude Code remote-control for ~/${projectDir project}";
            # A deploy must not restart a server: that interrupts every session
            # it hosts, including the one running the deploy. A changed unit
            # takes effect on the next restart; do that by hand when no session
            # is mid-turn (`systemctl --user restart claude-rc-<project>`).
            X-SwitchMethod = "keep-old";
          };
          Service = {
            WorkingDirectory = "%h/${projectDir project}";
            # Session children run as CLAUDE_CODE_ENTRYPOINT=sdk-cli, and the
            # server's environment passes through to every one of them.
            # - Artifacts are withheld from SDK entrypoints ("sdk_default_off")
            #   unless CLAUDE_CODE_ARTIFACT is set or claude.ai tags the
            #   session as attended, which a headless server's sessions are not.
            # - Claude in Chrome is off in non-interactive sessions unless the
            #   server got --chrome or CLAUDE_CODE_ENABLE_CFC is set.
            Environment = ["CLAUDE_CODE_ARTIFACT=1" "CLAUDE_CODE_ENABLE_CFC=1"];
            ExecStartPre = "${waitForApi}";
            ExecStart = "${runServer project extraArgs}";
            TimeoutStartSec = "6min";
            # Not on-failure: after twelve minutes of failed reconnects the
            # server gives up and exits 0, which on-failure leaves stopped (it
            # stayed down for three hours on 2026-11-01).
            Restart = "always";
            RestartSec = 30;
            Slice = agentsSlice;
            # Kill the runaway process, not the server and all its sessions.
            MemoryMax = agentMemoryMax;
            OOMPolicy = "continue";
          };
          Install.WantedBy = ["default.target"];
        })
      projects
    );

  # Antigravity's remote-control daemon. `agy remote-control start` writes its
  # own unit into ~/.config/systemd/user with the agy store path baked in, and
  # since agy is `nix run` of the latest llm-agents build, that path is garbage
  # collected sooner or later: it then failed to exec every 10 s (2354 times by
  # 2026-12-04). This runs the wrapper instead, so it always finds an agy.
  # Never run `agy remote-control start` again: it would write that file back
  # and the next home-manager switch would refuse to replace it.
  agyDaemonService = let
    agy = lib.findFirst (p: p.name == "agy") null llmAgentScripts;
  in
    lib.optionalAttrs (hostname == "raider" && agy != null) {
      antigravity-cli-daemon = {
        Unit.Description = "Antigravity remote-control daemon";
        Service = {
          ExecStart = "${lib.getExe agy} remote-control serve";
          Restart = "on-failure";
          RestartSec = "10s";
          RestartPreventExitStatus = 3;
          TimeoutStopSec = "30s";
          Slice = agentsSlice;
        };
        Install.WantedBy = ["default.target"];
      };
    };

  linuxOnlyPkgs = with pkgs;
    optionals stdenv.hostPlatform.isLinux [
      distrobox
      nvidia-offload
      waypipe
      # Forwards Claude Code hooks to the cylon-bot bridge on galactica; it reads
      # /run/secrets/cylon-bot-host-token (modules/base/cylon-bot.nix).
      cylon-bot-hook
    ];
in {
  imports = [
    ./ghostty.nix
    ./helix.nix
    ./jujutsu.nix
    ./mangohud.nix
    ./neovim.nix
    ./rbw.nix
  ];

  # Home Manager needs a bit of information about you and the
  # paths it should manage.
  home = {
    username = "arosenfeld";
    homeDirectory =
      if stdenv.hostPlatform.isLinux
      then "/home/arosenfeld"
      else "/Users/arosenfeld";
    stateVersion = "22.05";

    # NPM configuration
    file.".npmrc".text = ''
      prefix=$HOME/.npm-global
    '';
    packages = with pkgs;
      [
        android-tools
        btop
        bottom
        cachix
        czkawka
        deno
        devbox
        # On unstable, devenv's Nix 2.35 fork is built with the packaging of a newer
        # Nix and fails against its libgit2 2.0. Remove once nixpkgs has #607650.
        (
          if lib.versionAtLeast lib.trivial.release "27.05"
          then
            devenv.override {
              nixVersions = nixVersions // {nixComponents_git = nixVersions.nixComponents_2_35;};
            }
          else devenv
        )
        direnv
        doggo
        dust
        jq
        just
        fastfetch
        fd
        flyctl
        fortune
        gh
        git-lfs
        glances
        kondo
        kotlin
        mosh
        nil
        nodejs
        procs
        ripgrep
        ruby
        rustup
        starship
        tldr
        uv
        vim
        yt-dlp

        (python3.withPackages (ps: with ps; [llm llm-gemini]))

        (writeScriptBin "murder" (builtins.readFile ./scripts/murder))
        (writeScriptBin "running" (builtins.readFile ./scripts/running))
        (writeScriptBin "claude-worktree" (builtins.readFile ./scripts/claude-worktree))
        claude-notify
        pkgs.playwright-mcp
        bun
      ]
      ++ linuxOnlyPkgs # Added linuxOnlyPkgs
      ++ llmAgentScripts;
    sessionVariables =
      {
        PNPM_HOME = "$HOME/.local/share/pnpm";
        NPM_CONFIG_PREFIX = "$HOME/.npm-global";
        CLAUDE_NTFY_TOPIC = "claude";
      }
      // (
        if stdenv.hostPlatform.isDarwin
        then {
          ANDROID_HOME = "$HOME/Library/Android/sdk";
        }
        else {}
      );
    sessionPath =
      mkBefore
      (
        [
          "$HOME/.local/state/nix/profiles/home-manager/path/bin"
          "$HOME/.bun/bin"
          "$HOME/.cargo/bin"
          "$HOME/.local/bin"
          "$HOME/.local/share/pnpm"
          "$HOME/.npm-global/bin"
        ]
        ++ (
          if stdenv.hostPlatform.isDarwin
          then [
            "$HOME/Library/Android/sdk/emulator"
            "$HOME/Library/Android/sdk/platform-tools"
          ]
          else []
        )
      );
    shellAliases = {
      "df" = "df -h -x tmpfs";
      "terraform" = "tofu";
      "tf" = "tofu";
    };

    shell = {
      enableBashIntegration = true;
      enableFishIntegration = true;
      enableZshIntegration = true;
    };
  };

  # This should be enabled by default, but being explicit here
  programs.nix-index.enable = true;
  programs.nix-index-database.comma.enable = true;

  # Configure nix settings for user
  nix = {
    package = lib.mkDefault pkgs.nix;
    settings =
      {
        builders-use-substitutes = true;
      }
      // (lib.optionalAttrs (osConfig != null && osConfig.networking.hostName != "basestar") {
        # Use remote builders configuration (skip on basestar to avoid circular dependency)
        builders = "@${../nix-builders.conf}";
      });
    # The system nix-gc runs as root and never touches this user's profiles in
    # ~/.local/state/nix/profiles, so home-manager generations piled up forever
    # (19 on blackbird, pinning most of a 125G store).
    gc = {
      automatic = true;
      dates = "weekly";
      options = "--delete-older-than 7d";
    };
  };

  # programs.java.enable = true;

  xdg.configFile."starship.toml" = {
    source = ./files/starship.toml;
  };
  # ~/.claude/settings.json is user state that Claude Code also writes, so the cylon-bot
  # hooks are merged into it rather than declared. Idempotent; leaves every other key and hook
  # alone, and a settings file it cannot parse is left untouched with a warning.
  home.activation.cylonBotHooks = mkIf stdenv.hostPlatform.isLinux (lib.hm.dag.entryAfter ["writeBoundary"] ''
    ${pkgs.cylon-bot-hook}/bin/cylon-bot-install-hooks \
      || echo "cylon-bot: could not merge hooks into ~/.claude/settings.json" >&2
  '');

  home.file.".claude/statusline-command.sh" = {
    source = ./files/claude-statusline.sh;
    executable = true;
  };
  home.file.".gemini/antigravity-cli/statusline.sh" = {
    source = ./files/antigravity-statusline.sh;
    executable = true;
  };
  programs.htop = {
    enable = true;
    settings =
      {
        header_layout = "two_67_33";
        fields = with config.lib.htop.fields; [
          PID
          USER
          M_RESIDENT
          M_SHARE
          STATE
          PERCENT_CPU
          PERCENT_MEM
          TIME
          COMM
        ];
        sort_key = config.lib.htop.fields.PERCENT_CPU;
        sort_direction = -1;
        # CCGROUP sizes itself to the longest cgroup, which would push Command
        # off-screen in Main, so it gets its own tab. HM writes keys
        # alphabetically and cannot emit a screen's `.sort_key` line, so this
        # tab opens sorted by PID. Main and I/O are htop's built-in screens.
        "screen:Units" = "PID USER PERCENT_CPU PERCENT_MEM CCGROUP Command";
        screen_tabs = true;
        delay = 15;
        enable_mouse = true;
        color_scheme = 0;
        hide_kernel_threads = true;
        hide_userland_threads = true;
        show_cpu_usage = true;
        highlight_base_name = true;
        show_program_path = true;
        shadow_distribution_path_prefix = true;
        highlight_changes = true;
        highlight_megabytes = true;
        highlight_threads = true;
      }
      // (with config.lib.htop;
        leftMeters [
          (bar "AllCPUs2")
          (bar "Memory")
          (bar "Swap")
        ])
      // (with config.lib.htop;
        rightMeters [
          (text "Hostname")
          (text "Uptime")
          (text "Tasks")
          (text "LoadAverage")
          (text "PressureStallCPUSome")
          (text "PressureStallMemorySome")
          (text "DiskIO")
          (text "NetworkIO")
        ]);
  };
  # programs.htop links ~/.config/htop as a whole directory, but it is a real
  # directory today; link per file instead so activation never has to move it.
  xdg.configFile."htop".recursive = true;

  programs.home-manager.enable = true;

  # Same reasoning as documentation.* in modules/base/common.nix: local docs are
  # never read here. On stable home-manager this manpage's options.json also
  # references nixpkgs' source without string context, which Determinate Nix
  # warns about on every eval ("Using 'builtins.derivation' to create a
  # derivation named 'options.json' ... without a proper context").
  manual.manpages.enable = false;

  # Set default applications for XDG MIME types
  xdg.mimeApps = mkIf stdenv.hostPlatform.isLinux {
    enable = true;
    defaultApplications = {
      "text/html" = "app.zen_browser.zen.desktop";
      "x-scheme-handler/http" = "app.zen_browser.zen.desktop";
      "x-scheme-handler/https" = "app.zen_browser.zen.desktop";
      "x-scheme-handler/about" = "app.zen_browser.zen.desktop";
      "x-scheme-handler/unknown" = "app.zen_browser.zen.desktop";
      # Without an entry, every flatpak browser claims PDFs and the opener picks one.
      # Papers is a flatpak installed by hand; COSMIC Reader is the fallback.
      "application/pdf" = ["org.gnome.Papers.desktop" "com.system76.CosmicReader.desktop"];
    };
  };

  programs.fish = {
    enable = true;
    interactiveShellInit = ''
      # Add local bin directories to PATH
      if test -d $HOME/.local/bin
        fish_add_path -g $HOME/.local/bin
      end
      if test -d $HOME/.npm-global/bin
        fish_add_path -g $HOME/.npm-global/bin
      end

      # Homebrew macOS
      if test -f /opt/homebrew/bin/brew
        eval (/opt/homebrew/bin/brew shellenv)
      end

      # Homebrew Linux
      if test -f /home/linuxbrew/.linuxbrew/bin/brew
        eval (/home/linuxbrew/.linuxbrew/bin/brew shellenv)
      end

      # Auto-attach to zellij on SSH or mosh
      # SSH sets SSH_TTY, mosh sets SSH_CONNECTION but not SSH_TTY
      if test -z "$ZELLIJ"
        if test -n "$SSH_TTY"; or test -n "$SSH_CONNECTION"
          # Fix TERM for mosh which may not set proper TERM
          switch "$TERM"
            case "mosh*" "dumb" ""
              set -gx TERM xterm-256color
          end
          zellij attach --create main
        end
      end
    '';
    functions = {
      backlog = ''
        set current_dir $PWD
        set found_root ""

        # Search up the directory tree for backlog/ folder
        while test "$current_dir" != "/"
          if test -d "$current_dir/backlog"
            set found_root "$current_dir"
            break
          end
          set current_dir (dirname "$current_dir")
        end

        # If found, cd to that directory and run backlog.md
        if test -n "$found_root"
          begin
            cd "$found_root"
            and ${pkgs.nodejs}/bin/npx -y backlog.md@latest $argv
          end
        else
          # Fallback to current behavior
          ${pkgs.nodejs}/bin/npx -y backlog.md@latest $argv
        end
      '';
      ip = ''
        if test "$argv[1]" = "addr" -o "$argv[1]" = "a"
          command ip $argv | awk '/^[0-9]+: (docker|veth|br-)/ { skip=1; next } /^[0-9]+: / { skip=0 } !skip'
        else
          command ip $argv
        end
      '';
      cc = ''
        # cc - Claude Code project launcher
        # Usage: cc [project]
        #   cc           - fuzzy select project, open in zellij + run claude
        #   cc nixos     - open nixos project in zellij + run claude

        set -l project $argv[1]

        # Get project path
        if test -z "$project"
          # Fuzzy select with zoxide
          set project (zoxide query -l | fzf --height 40% --reverse --prompt="Project: ")
          if test -z "$project"
            return 1
          end
        else
          # Resolve via zoxide
          set project (zoxide query $project 2>/dev/null)
          if test $status -ne 0
            echo "Project not found: $argv[1]"
            return 1
          end
        end

        set -l session_name (basename $project)

        if test -n "$ZELLIJ"
          # Already in zellij - create new tab and run claude
          zellij action new-tab --layout default --name $session_name --cwd $project
          zellij action write-chars "claude --dangerously-skip-permissions"
          zellij action write 10
        else
          # Outside zellij - attach or create session with claude
          if zellij list-sessions 2>/dev/null | grep -q "^$session_name\$"
            zellij attach $session_name
          else
            cd $project && zellij --session $session_name options --default-shell fish -c "claude --dangerously-skip-permissions"
          end
        end
      '';
      ccs = ''
        # ccs - Claude Code Sessions manager
        # Usage: ccs [kill <name>]
        if test "$argv[1]" = "kill"
          zellij kill-session $argv[2]
        else
          zellij list-sessions
        end
      '';
    };
  };

  programs.tmux = {
    enable = true;
    clock24 = true;
    newSession = true;
    extraConfig = ''
      # Set new panes to open in current directory
      bind c new-window -c "#{pane_current_path}"
      bind '"' split-window -c "#{pane_current_path}"
      bind % split-window -h -c "#{pane_current_path}"
    '';
  };

  programs.bash = {
    enable = true;
    initExtra = ''
      # Smart backlog function that finds project root
      backlog() {
        local current_dir="$PWD"
        local found_root=""

        # Search up the directory tree for backlog/ folder
        while [[ "$current_dir" != "/" ]]; do
          if [[ -d "$current_dir/backlog" ]]; then
            found_root="$current_dir"
            break
          fi
          current_dir="$(dirname "$current_dir")"
        done

        # If found, cd to that directory and run backlog.md
        if [[ -n "$found_root" ]]; then
          (cd "$found_root" && ${pkgs.nodejs}/bin/npx -y backlog.md@latest "$@")
        else
          # Fallback to current behavior
          ${pkgs.nodejs}/bin/npx -y backlog.md@latest "$@"
        fi
      }

      # Filter out docker interfaces from ip addr
      ip() {
        if [[ "$1" == "addr" || "$1" == "a" ]]; then
          command ip "$@" | awk '/^[0-9]+: (docker|veth|br-)/ { skip=1; next } /^[0-9]+: / { skip=0 } !skip'
        else
          command ip "$@"
        fi
      }

      # cc - Claude Code project launcher (always runs claude)
      cc() {
        local project="$1"

        if [[ -z "$project" ]]; then
          project=$(zoxide query -l | fzf --height 40% --reverse --prompt="Project: ")
          [[ -z "$project" ]] && return 1
        else
          project=$(zoxide query "$project" 2>/dev/null) || {
            echo "Project not found: $1"
            return 1
          }
        fi

        local session_name=$(basename "$project")

        if [[ -n "$ZELLIJ" ]]; then
          zellij action new-tab --layout default --name "$session_name" --cwd "$project"
          zellij action write-chars "claude --dangerously-skip-permissions"
          zellij action write 10
        else
          if zellij list-sessions 2>/dev/null | grep -q "^''${session_name}$"; then
            zellij attach "$session_name"
          else
            cd "$project" && zellij --session "$session_name" -c "claude --dangerously-skip-permissions"
          fi
        fi
      }

      # ccs - Claude Code Sessions manager
      ccs() {
        if [[ "$1" == "kill" ]]; then
          zellij kill-session "$2"
        else
          zellij list-sessions
        fi
      }

      # Auto-attach to zellij on SSH or mosh
      # SSH sets SSH_TTY, mosh sets SSH_CONNECTION but not SSH_TTY
      if [[ -z "$ZELLIJ" ]]; then
        if [[ -n "$SSH_TTY" || -n "$SSH_CONNECTION" ]]; then
          # Fix TERM for mosh which may not set proper TERM
          case "$TERM" in
            mosh*|dumb|"")
              export TERM=xterm-256color
              ;;
          esac
          zellij attach --create main
        fi
      fi
    '';
    profileExtra = ''
      if [[ -s /etc/set-environment ]]; then
        . /etc/set-environment
      fi
    '';
  };

  programs.git = {
    enable = true;
    #delta.enable = true;
    settings = {
      user = {
        email = "alex@rosenfeld.one";
        name = "Alexandre Rosenfeld";
      };
      credential = {
        helper = "store";
      };
    };
  };

  programs.topgrade.enable = true;

  programs.gitui = {
    enable = true;
    theme = ''
      (
        selected_tab: Some("Reset"),
        command_fg: Some("#cad3f5"),
        selection_bg: Some("#5b6078"),
        selection_fg: Some("#cad3f5"),
        cmdbar_bg: Some("#1e2030"),
        cmdbar_extra_lines_bg: Some("#1e2030"),
        disabled_fg: Some("#8087a2"),
        diff_line_add: Some("#a6da95"),
        diff_line_delete: Some("#ed8796"),
        diff_file_added: Some("#a6da95"),
        diff_file_removed: Some("#ee99a0"),
        diff_file_moved: Some("#c6a0f6"),
        diff_file_modified: Some("#f5a97f"),
        commit_hash: Some("#b7bdf8"),
        commit_time: Some("#b8c0e0"),
        commit_author: Some("#7dc4e4"),
        danger_fg: Some("#ed8796"),
        push_gauge_bg: Some("#8aadf4"),
        push_gauge_fg: Some("#24273a"),
        tag_fg: Some("#f4dbd6"),
        branch_fg: Some("#8bd5ca")
      )
    '';
  };

  # programs.brave = {
  #   enable = true;
  #   commandLineArgs = [
  #     "--use-gl=angle"
  #     "--use-angle=gl"
  #     "--ozone-platform=wayland"
  #     "--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE,VaapiVideoDecoder,VaapiIgnoreDriverChecks"
  #   ];
  # };

  programs.direnv = {
    enable = true;
    nix-direnv.enable = true;
  };

  programs.zoxide = {
    enable = true;
    enableBashIntegration = false;
    package = pkgs.unstable.zoxide;
  };

  programs.oh-my-posh = {
    enable = true;
    enableBashIntegration = false;
    settings = builtins.fromJSON (builtins.unsafeDiscardStringContext (builtins.readFile ./files/oh-my-posh.omp.json));
  };

  programs.starship = {
    enable = false;
    enableBashIntegration = false;
  };

  programs.wezterm = {
    enable = true;
    extraConfig = builtins.readFile ./files/wezterm.lua;
  };

  programs.zellij = {
    enable = true;
    package = zellijGuarded;
    settings =
      {
        # 0.46 replaced the default theme with a new default/default-light pair
        # (white tab bar); "classic" is the pre-0.46 default.
        theme = "classic";
        #mouse_mode = false;
        copy_on_select = true;
        pane_frames = false;
        scroll_buffer_size = 50000;
        session_serialization = false;
        # SSH and zellij don't forward COLORTERM, so with only
        # TERM=xterm-256color, Node TUIs (Claude Code) round 24-bit colours to
        # the 256-colour palette. Every terminal we attach from is truecolor.
        env.COLORTERM = "truecolor";
      }
      # raider serves zellij's web client (modules/hosts/raider/zellij-web.nix);
      # share every session there so existing ones can be attached from it.
      // lib.optionalAttrs (hostname == "raider") {web_sharing = "on";};
  };

  programs.keychain = mkIf stdenv.hostPlatform.isLinux {
    enable = true;
    enableBashIntegration = false;
    keys = ["id_ed25519"];
  };

  programs.fzf = {
    enable = true;
    enableBashIntegration = false;
    enableFishIntegration = false;
  };

  # TODO: conflicts with Cursor
  # programs.bat.enable = true;

  programs.eza.enable = true;
  programs.eza.enableBashIntegration = false;

  # services.syncthing = {
  #   enable = pkgs.stdenv.hostPlatform.isLinux;
  # };

  # `seaf-cli start` requires an already-initialised config directory (~/.ccnet)
  # and exits 1 with "Invalid config directory" without one. Nothing ever
  # created it, so the unit could only ever crash-loop — it had racked up 19811
  # restarts on galactica and was failing on raider too. The pegasus exclusion
  # that used to live here was this same bug, treated as host-specific.
  #
  # `seaf-cli init` creates it and is idempotent (re-running prints "already
  # exists" and exits 0), so it is safe as an unconditional ExecStartPre.

  systemd.user.tmpfiles.rules = lib.optionals (hostname == "raider") [
    "d %h/.cache/claude-tmp 0700 - - 7d"
  ];

  systemd.user.slices = lib.optionalAttrs (hostname == "raider") {
    agents = {
      Unit.Description = "Claude Code agents, yielding to the desktop";
      # Weights are work-conserving: agents still get every idle core and only
      # lose when the desktop wants CPU or I/O. MemoryHigh throttles and
      # reclaims from the agents first instead of pushing the desktop into
      # swap; with no MemoryMax nothing is OOM-killed by it.
      #
      # IOWeight only bites on disks with a weight-aware scheduler: raider's
      # NVMe drives are switched to bfq in modules/hosts/raider/interactivity.nix
      # for that reason. On 2026-12-19 a Windows cross `cargo test --workspace`
      # ran 14 mingw linkers at once, sat over MemoryHigh, filled all 39 GiB of
      # swap and re-read ~3 TB from /nix/store and /home; with the NVMe on
      # `none` the weight did nothing and the desktop and SSH stalled behind it.
      # MemorySwapMax keeps agents from filling the swap everyone else needs;
      # past it they reclaim their own page cache instead.
      Slice = {
        CPUWeight = 20;
        IOWeight = 20;
        MemoryHigh = "20G";
        MemorySwapMax = "8G";
      };
    };
  };

  # Reserve RAM for the desktop session (gala, pipewire, portals) and the
  # user's apps. Drop-ins rather than systemd.user.slices, which would replace
  # systemd's own session.slice/app.slice units. The kernel only honours
  # memory.low when every ancestor has one too (cgroup2 here is mounted
  # without memory_recursiveprot), so modules/hosts/raider/interactivity.nix
  # sets the chain above: user.slice, user-1000.slice, user@1000.service.
  xdg.configFile."systemd/user/session.slice.d/50-memory-low.conf" = lib.mkIf (hostname == "raider") {
    text = ''
      [Slice]
      MemoryLow=2G
    '';
  };
  xdg.configFile."systemd/user/app.slice.d/50-memory-low.conf" = lib.mkIf (hostname == "raider") {
    text = ''
      [Slice]
      MemoryLow=2G
    '';
  };

  systemd.user.services = claudeRcServices // agyDaemonService;

  systemd.user.timers = lib.optionalAttrs (claudeRcServices ? claude-rc-upgrade) {
    claude-rc-upgrade = {
      Unit.Description = "Daily claude-rc upgrade";
      Timer = {
        OnCalendar = "*-*-* 04:17";
        Persistent = true;
      };
      Install.WantedBy = ["timers.target"];
    };
  };

  programs.atuin = {
    enable = true;
    flags = [
      "--disable-up-arrow"
    ];
    enableBashIntegration = false;
  };
}
