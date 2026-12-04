# Import modular justfiles with namespaces
mod blog 'just/blog.just'
mod secrets 'just/secrets.just'
mod docs 'just/docs.just'
mod k8s 'just/k8s.just'
mod eufy 'just/eufy.just'
mod pantheon 'just/pantheon.just'
mod board 'just/board.just'
mod plab 'just/plab.just'
fmt:
    alejandra .

# Bump packages/ to their latest upstream release with nix-update and build
# each one; a package that fails to update or build is reverted. With no
# arguments, runs over every package that can be bumped unattended. Not in the
# default list: anycubic-slicer (its .deb URL embeds a build timestamp and the
# CDN has no apt index), home-assistant-eufy-sdk (bumped together with the
# bridge image in modules/hosts/galactica/services/eufy.nix), and
# libfprint-goodix-521d (pinned to a commit on our own fork).
update-packages *PKGS:
    #!/usr/bin/env bash
    set -uo pipefail
    pkgs=({{ PKGS }})
    [ ${#pkgs[@]} -gt 0 ] || pkgs=(
      claude-desktop
      codeman
      elementary-dock-extras
      elementary-terminal-ghostty
      libghostty-gtk
      home-assistant-hilo
      home-assistant-tplink-deco
      home-assistant-tuya-smart-ir-ac
      librepods
      multiviewer-for-f1
      pantheon-global-menu
      tsnsrv
    )
    # nix-update cannot handle buildHomeAssistantComponent: the derivation's
    # `version` is defined inside nixpkgs, and nix-update's eval throws on any
    # version position outside the flake. Those packages all fetch a GitHub
    # release tag, so bump that by hand: latest release -> version, then let a
    # build with a fake hash report the real one.
    bump_github_tag() {
      local p=$1 file=packages/$1/package.nix info old tag new oldhash fake got
      info=$(nix eval --json ".#$p" --apply 'p: {v = p.version; tag = p.src.tag; home = p.src.meta.homepage; h = p.src.outputHash;}') || return 1
      old=$(jq -r .v <<<"$info")
      oldhash=$(jq -r .h <<<"$info")
      tag=$(curl -fsSL "https://api.github.com/repos/$(jq -r .home <<<"$info" | sed 's|^https://github.com/||')/releases/latest" | jq -r .tag_name) || return 1
      # Keep the file's tag prefix ("v" or none) out of the version.
      new=${tag#"$(jq -r .tag <<<"$info" | sed "s|$old\$||")"}
      [ "$new" != "$old" ] || return 0
      fake=sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
      sed -i "s|version = \"$old\"|version = \"$new\"|; s|$oldhash|$fake|" "$file"
      got=$(nix build ".#$p.src" --no-link 2>&1 | sed -n 's/^ *got: *//p')
      [ -n "$got" ] || return 1
      sed -i "s|$fake|$got|" "$file"
      nix build ".#$p" --no-link
    }

    # deb_tag_version <pkg> <command...>: runs the command, then rewrites the
    # version it wrote, deb/0.1.0+git<...>-unstable-<date>, to
    # 0.1.0-unstable-<date>.
    deb_tag_version() {
      local p=$1; shift
      "$@" || return 1
      sed -i -E 's|version = "deb/([0-9.]+)\+[^"]*(-unstable-[0-9-]+)"|version = "\1\2"|' "packages/$p/package.nix"
    }

    # tsnsrv embeds tailscale through tsnet, and tracks the tailscale.com of the
    # flake's nixpkgs, which nixpkgs has already built with its own Go: a
    # tailscale.com that predates the Go nixpkgs builds with can break at run
    # time, not at build time (1.94.2 under Go 1.27 failed to decode every
    # netmap and left all tsnsrv nodes offline). checks.tsnsrv-tailscale-version
    # fails while the two differ. GOTOOLCHAIN=local: a tailscale.com that needs
    # a newer Go than nixpkgs' fails here rather than downloading one.
    bump_tsnsrv() {
      local file=packages/tsnsrv/package.nix src=packages/tsnsrv/src want have go oldhash fake got
      want=$(nix eval --raw --inputs-from . nixpkgs#tailscale.version) || return 1
      have=$(sed -n 's/^\ttailscale\.com v//p' "$src/go.mod")
      [ "$want" != "$have" ] || return 0
      go=$(nix build --no-link --print-out-paths --inputs-from . nixpkgs#go)/bin/go || return 1
      (cd "$src" && export GOTOOLCHAIN=local CGO_ENABLED=0 &&
        "$go" get "tailscale.com@v$want" && "$go" mod tidy && "$go" vet ./... && "$go" test ./...) || return 1
      oldhash=$(sed -n 's/.*vendorHash = "\([^"]*\)".*/\1/p' "$file")
      fake=sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
      sed -i "s|$oldhash|$fake|" "$file"
      got=$(nix build .#tsnsrv --no-link 2>&1 | sed -n 's/^ *got: *//p')
      [ -n "$got" ] || return 1
      sed -i "s|$fake|$got|" "$file"
      nix build .#tsnsrv --no-link
    }

    updated=() current=() failed=()
    for p in "${pkgs[@]}"; do
      echo "==> $p"
      cmd=(nix-update --flake --build "$p")
      case "$p" in
        home-assistant-*) cmd=(bump_github_tag "$p") ;;
        tsnsrv) cmd=(bump_tsnsrv) ;;
        # Tags are codeman@X.Y.Z.
        codeman) cmd+=(--version-regex 'codeman@(.*)') ;;
        # Not a forge nix-update can query: read the newest version from the
        # apt index instead.
        claude-desktop)
          v=$(curl -fsSL https://downloads.claude.ai/claude-desktop/apt/stable/dists/stable/main/binary-amd64/Packages \
            | sed -n 's/^Version: //p' | sort -V | tail -n1)
          [ -n "$v" ] || { failed+=("$p"); continue; }
          cmd+=(--version "$v") ;;
        # Not a forge nix-update can query, and the download URL carries a
        # per-release token it cannot derive from the version: take both from
        # the release API, write the token, let nix-update do version + hash.
        multiviewer-for-f1)
          url=$(curl -fsSL https://api.multiviewer.app/api/v1/releases/latest \
            | jq -r '.downloads[] | select(.platform == "linux_deb").url')
          v=$(sed -nE 's|.*/v/([^/]+)/1/[^/]+/.*|\1|p' <<<"$url")
          t=$(sed -nE 's|.*/v/[^/]+/1/([^/]+)/.*|\1|p' <<<"$url")
          [ -n "$v" ] && [ -n "$t" ] || { failed+=("$p"); continue; }
          sed -i "s|token = \"[^\"]*\"|token = \"$t\"|" "packages/$p/package.nix"
          cmd+=(--version "$v") ;;
        # Track the repo's default branch; there are no releases.
        pantheon-global-menu)
          cmd+=(--version=branch) ;;
        # Track a branch. Their only tags are CI's deb/<deb version> releases,
        # which nix-update takes as the version prefix; deb_tag_version strips
        # that back to the upstream version (0.1.0-unstable-<date>).
        libghostty-gtk)
          cmd=(deb_tag_version "$p" "${cmd[@]}" --version=branch) ;;
        # The port lives on the fork's libghostty-gtk branch, not its default branch.
        elementary-terminal-ghostty)
          cmd=(deb_tag_version "$p" "${cmd[@]}" --version=branch=libghostty-gtk) ;;
        # The extras live on the fork's extras branch, its default.
        elementary-dock-extras)
          cmd=(deb_tag_version "$p" "${cmd[@]}" --version=branch=extras) ;;
      esac
      if "${cmd[@]}"; then
        if git diff --quiet -- "packages/$p"; then current+=("$p"); else updated+=("$p"); fi
      else
        git checkout -- "packages/$p"
        failed+=("$p")
      fi
    done
    echo
    echo "updated: ${updated[*]:-none}"
    echo "current: ${current[*]:-none}"
    echo "failed:  ${failed[*]:-none}"
    [ ${#failed[@]} -eq 0 ]

# plab's Svelte app with hot reload. /api (and its SSE stream) goes to PLAB_DEV_BACKEND,
# default http://127.0.0.1:8577: a local `plab serve`, or galactica's through
# `ssh -L 8577:127.0.0.1:8577 galactica`.
plab-ui-dev:
    cd packages/plab/ui && nix shell --inputs-from {{ justfile_directory() }} nixpkgs#nodejs -c sh -c 'npm install && npm run dev'

# Private recipe to nudge systems back into the default target after activation
_poke-targets *TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail
    targets=({{ TARGETS }})
    if [ ${#targets[@]} -eq 0 ]; then
        mapfile -t targets < <(just info)
    fi

    for target in "${targets[@]}"; do
        echo "Poking multi-user.target on ${target}..."
        if [ "${target}" = "$(hostname)" ]; then
            sudo systemctl start multi-user.target
        else
            ssh "root@${target}.bat-boa.ts.net" sudo systemctl start multi-user.target
        fi
    done

# === Deployment ===
# Phase 1 builds every named host in parallel and pushes to niks3; phase 2
# activates each host in parallel from the pre-built closure. Nothing activates
# unless everything builds.

# Expand @tier selectors to hostnames; bare names pass through. Deduped, one
# per line. Every recipe that takes targets routes through this, so tier
# selectors work everywhere and the expansion lives in exactly one place.
_hosts +TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail
    for t in {{ TARGETS }}; do
      case "$t" in
        @*) nix eval --json ".#tiers.${t#@}" | jq -r '.[]' ;;
        *)  echo "$t" ;;
      esac
    done | sort -u

# Private recipe backing deploy/boot/test/dry-run.
_apply ACTION +TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail

    hosts=$(just _hosts {{ TARGETS }} | tr '\n' ' ')
    [ -n "${hosts// /}" ] || { echo "no targets" >&2; exit 1; }

    echo "==> {{ ACTION }}: ${hosts}"
    out=$(mktemp -d)
    trap 'rm -rf "$out"' EXIT INT TERM

    # Phase 1 — parallel eval (one nix-eval-jobs worker per attr), parallel
    # build, and an inline push to niks3. Three flags are load-bearing:
    #   --systems must name both. The default is the local system only, and
    #     nix-fast-build silently drops attrs for any other system, which would
    #     skip basestar (aarch64) entirely.
    #   Do NOT add --skip-cached. It makes nix-eval-jobs skip already-cached
    #     attrs outright, leaving no local store path for --store-path below.
    #   --niks3-server registers each built closure with niks3, which hands
    #     back presigned R2 URLs; the NARs go from here straight to R2 and the
    #     server never sees them. Auth comes from $NIKS3_AUTH_TOKEN_FILE (set
    #     in raider's session env from the sops secret) or
    #     ~/.config/niks3/auth-token, and the `niks3` binary is resolved from
    #     PATH — the dev shell provides it, otherwise nix-fast-build silently
    #     falls back to an unpinned `nix shell github:Mic92/niks3`.
    #
    # Unlike the attic push this replaces, upload failures DO fold into
    # nix-fast-build's exit code, so a niks3 outage aborts before anything
    # activates. That is the intended trade: the closures are already built
    # locally, so re-running once the server is back costs nothing, whereas a
    # silently-skipped push leaves a closure that no target can substitute.
    # Phase 2's --use-substitutes is what keeps that from biting in the other
    # direction — a target that still cannot substitute receives the closure
    # over SSH instead of failing.
    # nix-eval-jobs never uses remote builders, so import-from-derivation
    # for another platform fails in its workers with "platform mismatch".
    # system.replaceDependencies is IFD (the CVE-2026-111497 graft uses it),
    # so basestar cannot evaluate there. A plain `nix eval` does use the
    # builders; realising each foreign host's IFD first leaves nix-eval-jobs
    # nothing to build. Cheap when there is no IFD: it is one evaluation.
    local=$(nix eval --raw --impure --expr builtins.currentSystem)
    for h in $hosts; do
      if [ "$(nix eval --raw ".#nixosConfigurations.$h.config.nixpkgs.buildPlatform.system")" != "$local" ]; then
        echo "==> pre-evaluating $h (foreign-platform IFD)"
        nix eval --raw ".#deployTargets.$h.drvPath" >/dev/null
      fi
    done

    nix-fast-build \
      --flake '.#deployTargets' \
      --select "t: { inherit (t) ${hosts}; }" \
      --systems "x86_64-linux aarch64-linux" \
      --niks3-server https://niks3.arsfeld.dev \
      --out-link "$out/result"

    # Resolve the built closures once. `readlink -f` on a missing final
    # component exits 0 and echoes the nonexistent path, so `set -e` will not
    # catch it — check existence explicitly. A host silently dropped by
    # --systems would otherwise reach nixos-rebuild as a bogus --store-path
    # and fail with an obscure nix error instead of naming the real cause.
    declare -A paths
    for h in ${hosts}; do
      [ -e "$out/result-$h" ] || { echo "phase 1 produced no closure for $h" >&2; exit 1; }
      paths[$h]=$(readlink -f "$out/result-$h")
    done

    # Phase 2 — activate in parallel from the pre-built closures. No re-eval.
    #
    # --no-reexec is REQUIRED, not an optimisation. nixos-rebuild-ng re-execs
    # itself from the target configuration's own nixos-rebuild before doing
    # anything (__init__.py:375). With --flake it resolves that from the flake;
    # with --store-path and no --flake it falls back to `<nixpkgs/nixos>`, and
    # this repo's nix.nixPath is derived from nix.registry with nixpkgs
    # explicitly removed (modules/base/common.nix), so the lookup
    # finds nothing and nixos-rebuild exits 1 before contacting any host.
    # Suppressing the re-exec is safe here: the closure is already built, and
    # activation runs the *target's* own switch-to-configuration.
    #
    # This failure is invisible to dry-run testing. The re-exec is gated on
    # `can_run = action in (SWITCH, BOOT, TEST)` (__init__.py:371) — DRY_ACTIVATE
    # is not in that tuple, so `just dry-run` never reaches this code path.
    #
    # Remote hosts activate first, in parallel; the deploying machine itself
    # activates last, alone. A remote switch-to-configuration streams its
    # output back over this machine's SSH session (systemd-run --pipe), and
    # when that pipe breaks it panics (exit 101) at its next line of output —
    # after its stop phase, before its start phase — leaving dozens of units
    # stopped and nothing marked failed. Activating raider alongside the others
    # broke those pipes from this end: on 2026-10-31 raider's switch stopped
    # NetworkManager and logged its desktop session out, and galactica sat with
    # Caddy, Authelia and ~60 more services down for three hours.
    #
    # A failed remote activation is retried once. The closure is already on
    # the target, so a retry costs one activation, and switch-to-configuration
    # converges: it starts whatever the broken run left stopped. A genuine
    # failure (a unit that will not start) just fails twice.
    #
    # Each host runs inside a subshell that re-raises PIPESTATUS[0]. Without
    # that, `cmd | sed &` makes $! the PID of *sed*, and `wait` would report
    # sed's exit status — masking every failed activation as a success.
    remote() {
      nixos-rebuild {{ ACTION }} --no-reexec --store-path "${paths[$1]}" \
        --target-host "root@$1.bat-boa.ts.net" --use-substitutes 2>&1 \
        | sed "s/^/[$1] /"
      return "${PIPESTATUS[0]}"
    }
    self=""
    declare -A pids
    for h in ${hosts}; do
      # Tailscale SSH cannot authenticate a host connecting to itself, so a
      # machine can never deploy itself over --target-host.
      if [ "$h" = "$(hostname)" ]; then self=$h; continue; fi
      ( remote "$h" || { echo "[$h] activation failed; retrying once"; remote "$h"; } ) &
      pids[$h]=$!
    done
    rc=0
    for h in "${!pids[@]}"; do wait "${pids[$h]}" || { echo "[$h] activation FAILED" >&2; rc=1; }; done

    if [ -n "$self" ]; then
      ( sudo nixos-rebuild {{ ACTION }} --no-reexec --store-path "${paths[$self]}" 2>&1 \
          | sed "s/^/[$self] /"; exit "${PIPESTATUS[0]}" ) || rc=1
    fi
    exit $rc

#   just deploy galactica raider
#   just deploy @tier1
# Deploy to one or more hosts. Accepts hostnames and @tier selectors.
deploy +TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail
    hosts=$(just _hosts {{ TARGETS }} | tr '\n' ' ')
    # Guarantee _poke-targets runs even if an individual host switch fails or aborts,
    # nudging multi-user.target so unstarted services are brought up.
    trap 'just _poke-targets ${hosts}' EXIT
    just _apply switch {{ TARGETS }}

# Deploy with boot activation (takes effect on next reboot)
boot +TARGETS:
    just _apply boot {{ TARGETS }}

# Activate without making it the boot default
test +TARGETS:
    just _apply test {{ TARGETS }}

# Unlike colmena's dry-run this does build — in exchange it names the units
# that would actually restart.
# Build, then report which units would change.
dry-run +TARGETS:
    just _apply dry-activate {{ TARGETS }}

# CVE-2026-111497: fail if a host closure still holds a vulnerable Brotli,
# brotlicffi or Bun. Judges libraries, not package names: grafted paths keep
# their old names. Delete with overlays/cve-2026-111497.nix.
cve-2026-111497-check +TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail
    older() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -n1)" = "$1" ]; }
    status=0
    for h in $(just _hosts {{ TARGETS }}); do
      top=$(nix build --no-link --print-out-paths ".#deployTargets.$h")
      bad=()
      while read -r p; do
        n=${p#/nix/store/*-}
        if [[ $n =~ ^brotli-([0-9.]+)(-lib)?$ ]]; then
          [[ ${BASH_REMATCH[1]} =~ ^1\.0\.[3-9]$|^1\.1\.0$|^1\.2\.0$ ]] && bad+=("$p")
        elif [[ $n =~ ^python3[0-9.]*-brotlicffi-([0-9.]+)$ ]]; then
          older "${BASH_REMATCH[1]}" 1.2.1.0 && bad+=("$p")
        elif [[ $n =~ ^bun-([0-9.]+)$ ]]; then
          older "${BASH_REMATCH[1]}" 1.4.4 && bad+=("$p")
        fi
      done < <(nix path-info -r "$top")
      if [ ${#bad[@]} -eq 0 ]; then
        echo "ok   $h"
      else
        echo "FAIL $h"
        printf '     %s\n' "${bad[@]}"
        status=1
      fi
    done
    exit $status

# Deploy to every discovered host
deploy-all:
    #!/usr/bin/env bash
    set -euo pipefail
    trap 'just _poke-targets' EXIT
    just _apply switch $(just info | tr '\n' ' ')

# nixos-rebuild has no --reboot flag, so the reboot is explicit.
# Deploy with boot activation and reboot (for kernel/bootloader changes).
reboot +TARGETS:
    #!/usr/bin/env bash
    set -euo pipefail
    just _apply boot {{ TARGETS }}
    # Reboot the local machine LAST. _hosts emits names sorted, so rebooting
    # inline would tear this shell down mid-loop and silently skip every host
    # sorted after it — leaving them boot-activated but never rebooted, which
    # is precisely the state this recipe exists to prevent.
    self=""
    for h in $(just _hosts {{ TARGETS }}); do
      if [ "$h" = "$(hostname)" ]; then self="$h"; continue; fi
      echo "Rebooting ${h}..."
      ssh "root@${h}.bat-boa.ts.net" systemctl reboot || true
    done
    if [ -n "$self" ]; then
      echo "Rebooting ${self} (local, last)..."
      sudo systemctl reboot
    fi

# List all known hosts
info:
    nix eval --json '.#hosts' | jq -r '.[]'

# === nixos-rebuild Fallback ===
# Single-host deployment using nixos-rebuild

# Deploy using nixos-rebuild (switch to new configuration)
nr-deploy HOST:
    #!/usr/bin/env bash
    set -euo pipefail
    TARGET="{{ HOST }}.bat-boa.ts.net"
    echo "Deploying {{ HOST }} using nixos-rebuild..."
    nixos-rebuild switch --flake ".#{{ HOST }}" --target-host "root@${TARGET}" --sudo

# Deploy with boot activation using nixos-rebuild
nr-boot HOST:
    #!/usr/bin/env bash
    set -euo pipefail
    TARGET="{{ HOST }}.bat-boa.ts.net"
    echo "Deploying {{ HOST }} with boot activation using nixos-rebuild..."
    nixos-rebuild boot --flake ".#{{ HOST }}" --target-host "root@${TARGET}" --sudo

# Test configuration using nixos-rebuild
nr-test HOST:
    #!/usr/bin/env bash
    set -euo pipefail
    TARGET="{{ HOST }}.bat-boa.ts.net"
    echo "Testing {{ HOST }} configuration using nixos-rebuild..."
    nixos-rebuild test --flake ".#{{ HOST }}" --target-host "root@${TARGET}" --sudo

build HOST:
    nix build '.#deployTargets.{{ HOST }}'

# Build a host and push it to the binary cache
cache HOST:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Building {{ HOST }}..."
    nix build '.#deployTargets.{{ HOST }}' --out-link result-{{ HOST }}

    echo "Pushing {{ HOST }} to niks3..."
    niks3 push --server-url https://niks3.arsfeld.dev ./result-{{ HOST }}

    rm -f result-{{ HOST }}
    echo "✅ {{ HOST }} built and cached successfully"

# === Infrastructure (OpenTofu via terranix) ===
# `just tf plan`, `just tf apply`, `just tf state list` — anything tofu accepts.
# There is deliberately no `tf-destroy` recipe: `just tf destroy` still reaches
# it, but it has to be typed in full rather than sitting in `just --list`.
tf *ARGS:
    #!/usr/bin/env bash
    set -euo pipefail

    workdir=infra/.work
    mkdir -p "$workdir"

    # Resolve the wrapped OpenTofu explicitly. An ambient `tofu` on PATH (the
    # system one comes from nixpkgs-unstable) carries no provider mirror and
    # would silently fetch providers from the registry instead.
    tofu=$(nix build --no-link --print-out-paths '.#tofu')/bin/tofu

    # Link, don't copy: the config is a store path, and a stale copy after an
    # edit is the single most confusing failure mode here.
    ln -sf "$(nix build --no-link --print-out-paths '.#infra-config')" "$workdir/config.tf.json"

    # The PEM is the one credential that cannot travel as an environment
    # variable, so decode it to a private temp file for the life of the command.
    keyfile=$(mktemp -t oci-api-key-XXXXXX.pem)
    trap 'rm -f "$keyfile"' EXIT
    chmod 600 "$keyfile"

    # Capture sops's output before iterating over it: a `< <(sops ...)`
    # process substitution runs the loop against a pipe whose exit status
    # `set -e` can't see, so a sops failure (missing age key, wrong machine,
    # sops not on PATH) would otherwise surface several lines down as
    # `OCI_PRIVATE_KEY_B64: unbound variable` instead of sops's own error.
    # The decrypted value still never touches disk.
    #
    # `export "$line"` rather than `eval`: each dotenv line is one shell word,
    # so values containing spaces survive without a quoting round trip.
    secrets=$(sops --decrypt --output-type dotenv secrets/sops/infra.yaml)
    while IFS= read -r line; do
        [ -n "$line" ] || continue
        export "${line}"
    done <<< "$secrets"

    printf '%s' "$OCI_PRIVATE_KEY_B64" | base64 -d > "$keyfile"
    export TF_VAR_private_key_path="$keyfile"

    cd "$workdir"
    # Init on every invocation. It is cheap against a filesystem mirror, and it
    # removes the stale-lock failure that otherwise appears whenever nixpkgs
    # bumps a provider under a working directory that outlived it.
    #
    # The lock goes too: -upgrade only re-resolves versions, so a nixpkgs
    # rebuild of the *same* provider version fails its recorded checksum.
    # The plugin mirror is the pin here; the lock records nothing it doesn't.
    rm -f .terraform.lock.hcl
    "$tofu" init -input=false -upgrade >/dev/null

    # Deliberately not `exec`: exec replaces the shell process image, so the
    # EXIT trap above never fires and every invocation would leave a copy of
    # the OCI private key in /tmp. The exit status still propagates, since this
    # is the last command in the recipe.
    "$tofu" {{ ARGS }}

# Build NanoPi R2S SD card image
build-r2s:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Building NanoPi R2S SD card image..."
    nix build ".#r2s" -L

    echo ""
    echo "Image built successfully!"
    echo "Output: ./result/sd-image/"
    echo ""
    echo "To flash the image to an SD card (replace /dev/sdX with your SD card device):"
    echo "  sudo zstdcat ./result/sd-image/*.img.zst | sudo dd of=/dev/sdX bs=16M status=progress conv=fsync"
    echo ""
    echo "After flashing, insert the SD card into the NanoPi R2S and power it on."
    echo "Serial console: 1500000 baud on ttyS2"

# Router testing commands
router-test:
    nix build .#checks.x86_64-linux.router-test -L

# Immich → Pixel stager unit tests
immich-pixel-sync-test:
    nix build .#checks.x86_64-linux.immich-pixel-sync-test -L

# Build Orange Pi Zero 3 SD card image
# Generates a flashable SD card image for the octopi host (Orange Pi Zero 3)
build-octopi:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Building Orange Pi Zero 3 SD card image..."
    nix build ".#octopi" -L

    echo ""
    echo "✅ Image built successfully!"
    echo "Output: ./result/sd-image/"
    echo ""
    echo "To flash the image to an SD card (replace /dev/sdX with your SD card device):"
    echo "  sudo zstdcat ./result/sd-image/*.img.zst | sudo dd of=/dev/sdX bs=16M status=progress conv=fsync"
    echo ""
    echo "Or decompress and write in two steps:"
    echo "  unzstd ./result/sd-image/*.img.zst"
    echo "  sudo dd if=./result/sd-image/*.img of=/dev/sdX bs=16M status=progress conv=fsync"
    echo ""
    echo "After flashing, insert the SD card into the Orange Pi Zero 3 and power it on."

# Write a bootable cylon-link (Steam Link) USB stick. ERASES DEVICE, which
# must be a whole-disk /dev/disk/by-id/usb-* path. Run inside `nix develop`.
flash-cylon-link DEVICE:
    #!/usr/bin/env bash
    set -euo pipefail
    dev='{{ DEVICE }}'
    case "$dev" in
      /dev/disk/by-id/usb-*-part*) echo "refusing: $dev is a partition; pass the whole disk" >&2; exit 1 ;;
      /dev/disk/by-id/usb-*) ;;
      *) echo "refusing: DEVICE must be a /dev/disk/by-id/usb-* path" >&2; exit 1 ;;
    esac
    [ -b "$dev" ] || { echo "refusing: $dev is not a block device" >&2; exit 1; }
    if lsblk -nro MOUNTPOINTS "$dev" | grep -q .; then
      echo "refusing: $dev has mounted filesystems" >&2; exit 1
    fi
    command -v sops >/dev/null || { echo "sops not found; run inside 'nix develop'" >&2; exit 1; }
    command -v nix-fast-build >/dev/null || { echo "nix-fast-build not found; run inside 'nix develop'" >&2; exit 1; }

    key_dir=$(mktemp -d "${XDG_RUNTIME_DIR:-/tmp}/cylon-link-key.XXXXXX")
    out=$(mktemp -d)
    trap 'rm -rf "$key_dir" "$out"' EXIT
    secret=secrets/sops/cylon-link-hostkey.yaml
    sops --decrypt --extract '["ssh_host_ed25519_key"]' "$secret" >"$key_dir/ssh_host_ed25519_key"
    sops --decrypt --extract '["ssh_host_ed25519_key_pub"]' "$secret" >"$key_dir/ssh_host_ed25519_key.pub"

    echo "Building the cylon-link image..."
    # Build and push like `just deploy` phase 1. toplevel is selected
    # explicitly: the compressed image carries no store references, so pushing
    # it alone would not cache the system for later deploys.
    nix-fast-build \
      --flake '.#nixosConfigurations.cylon-link.config.system.build' \
      --select 't: { inherit (t) toplevel cylonLinkImage; }' \
      --systems "x86_64-linux aarch64-linux" \
      --niks3-server https://niks3.arsfeld.dev \
      --out-link "$out/result"
    [ -e "$out/result-cylonLinkImage" ] || { echo "nix-fast-build produced no image" >&2; exit 1; }
    image=$(readlink -f "$out/result-cylonLinkImage")
    zstd=$(nix build --no-link --print-out-paths --inputs-from . 'nixpkgs#zstd.bin')

    lsblk -o NAME,SIZE,MODEL,SERIAL,FSTYPE,LABEL "$dev"
    read -r -p "Erase everything on $dev? [y/N] " answer
    [ "$answer" = y ] || { echo "aborted"; exit 1; }

    sudo env PATH="$zstd/bin:$PATH" bash modules/hosts/cylon-link/flash.sh "$dev" "$image" "$key_dir"
    udisksctl power-off -b "$(readlink -f "$dev")"
    echo "Done: move the stick to the Steam Link, plug in Ethernet, and power-cycle it."

# Build custom kexec image with Tailscale support
# This kexec image maintains Tailscale connectivity during nixos-anywhere installations
build-kexec:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Building custom kexec image with Tailscale support..."
    nix build ".#kexec-tailscale" -L

    echo ""
    echo "Kexec image built successfully!"
    echo "Output: ./result"
    echo ""
    echo "To use with nixos-anywhere:"
    echo "  just install <host> <target> ./result"
    echo ""
    echo "Example:"
    echo "  just install pegasus pegasus.bat-boa.ts.net ./result"
    echo ""
    echo "Or manually:"
    echo "  nixos-anywhere --kexec ./result --flake .#<host> root@<target>"

# Build custom installer ISO with disko and automated install script
# Flash to USB for bare-metal NixOS installation
build-installer-iso:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Building custom NixOS installer ISO..."
    nix build ".#installer-iso" -L

    echo ""
    echo "Installer ISO built successfully!"
    echo "Output: ./result/iso/"
    echo ""
    echo "To flash to a USB drive (replace /dev/sdX with your USB device):"
    echo "  sudo dd if=./result/iso/nixos-*.iso of=/dev/sdX bs=4M status=progress conv=fsync"
    echo ""
    echo "After booting from USB:"
    echo "  1. Connect to WiFi: nmtui"
    echo "  2. Run installer:   sudo /etc/install-nixos.sh blackbird"

# Install any host configuration to a running system via SSH using nixos-anywhere
# WARNING: This will completely wipe and reinstall the target system!
# Usage:
#   just install <host> <target>          # Standard installation (loses Tailscale during kexec)
#   just install <host> <target> ./result # With custom kexec (maintains Tailscale connectivity)
install HOST TARGET_IP KEXEC="":
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Installing {{ HOST }} configuration to {{ TARGET_IP }} using nixos-anywhere..."
    echo ""
    echo "⚠️  WARNING: This will COMPLETELY WIPE the target system!"
    echo ""
    echo "Installation process:"
    echo "  1. Connect to the target host via SSH"
    echo "  2. Preserve Tailscale state if available"
    echo "  3. Boot into installer via kexec (you may lose connection here)"
    echo "  4. Partition and format the disk using disko"
    echo "  5. Install NixOS with the {{ HOST }} configuration"
    echo "  6. Restore preserved state and reboot"

    # Check if using custom kexec
    if [ -n "{{ KEXEC }}" ]; then
        echo ""
        echo "Using custom kexec image: {{ KEXEC }}"
        if [ ! -e "{{ KEXEC }}" ]; then
            echo "Error: Kexec image not found at {{ KEXEC }}"
            echo "Run 'just build-kexec' first to build the custom kexec image"
            exit 1
        fi
    fi
    echo ""
    echo "Prerequisites:"
    echo "  - SSH access as root to the target"
    echo "  - Network connectivity"
    echo ""
    echo "IMPORTANT for Tailscale users:"
    if [ -n "{{ KEXEC }}" ] && [[ "{{ KEXEC }}" == *"result"* ]]; then
        echo "  - Using custom kexec with Tailscale support"
        echo "  - Tailscale connectivity should be maintained during installation"
    else
        echo "  - If connected via Tailscale, you WILL lose connection during kexec"
        echo "  - Ensure the target has a non-Tailscale IP accessible"
        echo "  - Or run this from a machine on the same local network"
        echo "  - Consider using 'just build-kexec' and 'just install <host> <target> ./result'"
    fi
    echo "  - Tailscale will be restored after installation completes"
    echo ""
    read -p "Continue? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "Aborted."
        exit 1
    fi

    # Create temporary directory for state preservation
    TMPDIR=$(mktemp -d)
    trap 'rm -rf -- "$TMPDIR"' EXIT

    # Detect if we're using a Tailscale IP
    if [[ {{ TARGET_IP }} == *.ts.net ]] || [[ {{ TARGET_IP }} == 100.* ]]; then
        echo ""
        echo "⚠️  WARNING: You appear to be using a Tailscale address!"
        echo "You will lose connection when the installer starts."
        echo ""
        echo "Alternative options:"
        echo "1. Use the target's local IP address instead"
        echo "2. Set up a jump host on the same network"
        echo "3. Ensure the target has a public IP"
        echo ""
        read -p "Do you want to proceed anyway? (y/N) " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo "Aborted. Please use a non-Tailscale IP address."
            exit 1
        fi
    fi

    # Try to preserve Tailscale state if it exists
    echo "Checking for existing Tailscale state..."
    if ssh root@{{ TARGET_IP }} "test -d /var/lib/tailscale || test -d /var/db/tailscale" 2>/dev/null; then
        echo "Found Tailscale state, preserving it..."
        ssh root@{{ TARGET_IP }} "tar -czf - -C / var/lib/tailscale 2>/dev/null || tar -czf - -C / var/db/tailscale 2>/dev/null" > "$TMPDIR/tailscale-state.tar.gz" || {
            echo "Warning: Could not extract Tailscale state."
        }

        if [ -f "$TMPDIR/tailscale-state.tar.gz" ]; then
            mkdir -p "$TMPDIR/extra-files"
            tar -xzf "$TMPDIR/tailscale-state.tar.gz" -C "$TMPDIR/extra-files"
            echo "Tailscale state extracted successfully"
        fi
    else
        echo "No Tailscale state found on target"
    fi

    # Build nixos-anywhere command
    NIXOS_ANYWHERE_CMD="nix run github:nix-community/nixos-anywhere -- --flake .#{{ HOST }}"

    # Add custom kexec if provided
    if [ -n "{{ KEXEC }}" ]; then
        NIXOS_ANYWHERE_CMD="$NIXOS_ANYWHERE_CMD --kexec {{ KEXEC }}"
    fi

    # Add extra files if we have them
    if [ -d "$TMPDIR/extra-files" ] && [ -n "$(ls -A "$TMPDIR/extra-files")" ]; then
        NIXOS_ANYWHERE_CMD="$NIXOS_ANYWHERE_CMD --extra-files $TMPDIR/extra-files"
    fi

    # Always copy host keys if they exist
    NIXOS_ANYWHERE_CMD="$NIXOS_ANYWHERE_CMD --copy-host-keys"

    # Install using nixos-anywhere
    echo ""
    echo "Starting installation..."
    echo "NOTE: You may see 'Connection closed' - this is expected during kexec."
    $NIXOS_ANYWHERE_CMD root@{{ TARGET_IP }}

    echo ""
    echo "Installation complete! The system should automatically reboot."
    if [ -d "$TMPDIR/extra-files" ] && [ -n "$(ls -A "$TMPDIR/extra-files")" ]; then
        echo "Tailscale state has been preserved - after reboot, the host will be accessible via Tailscale."
    fi
    echo ""
    echo "After reboot:"
    echo "  - If Tailscale was preserved: Connect via {{ HOST }}.bat-boa.ts.net"
    echo "  - Otherwise: Connect via {{ TARGET_IP }} and run 'tailscale up'"
    echo "  - Deploy updates with: just deploy {{ HOST }}"


# Install NixOS on a running Linux system using nixos-infect
# This is useful for systems where nixos-anywhere cannot be used (e.g., when only Tailscale access is available)
install-infect HOST TARGET_HOST:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Installing {{ HOST }} on {{ TARGET_HOST }} using nixos-infect..."
    echo ""
    echo "This method:"
    echo "  - Converts an existing Linux system to NixOS in-place"
    echo "  - Preserves Tailscale authentication"
    echo "  - Maintains SSH connectivity (mostly)"
    echo "  - Works when you only have Tailscale access"
    echo ""
    echo "Prerequisites:"
    echo "  - Target must be running a supported Linux distribution"
    echo "  - Root SSH access must be available"
    echo "  - At least 2GB of free disk space"
    echo ""
    read -p "Continue? (y/N) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
        echo "Aborted."
        exit 1
    fi

    # Copy and run the install script
    echo "Copying installation script to target..."
    scp scripts/install-nixos.sh root@{{ TARGET_HOST }}:/tmp/

    echo "Running installation script..."
    echo "NOTE: You may temporarily lose connection during the conversion"
    ssh root@{{ TARGET_HOST }} "bash /tmp/install-nixos.sh" || {
        echo ""
        echo "Connection lost (this is expected during nixos-infect)"
        echo "The system should reboot into NixOS automatically"
        echo ""
        echo "Wait a few minutes and try connecting again:"
        echo "  ssh root@{{ TARGET_HOST }}"
        echo ""
        echo "If using Tailscale, the host should remain accessible"
    }

# Generate hardware configuration for any host
hardware-config HOST TARGET_HOST:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Generating hardware configuration for {{ HOST }} at {{ TARGET_HOST }}..."

    # Create host directory if it doesn't exist
    mkdir -p modules/hosts/{{ HOST }}

    # Generate hardware config on the target. The `_` prefix keeps import-tree
    # from loading the raw NixOS module; wrap it as
    # `configurations.nixos.{{ HOST }}.module` and rename it to use it.
    ssh root@{{ TARGET_HOST }} nixos-generate-config --show-hardware-config > modules/hosts/{{ HOST }}/_hardware-configuration.nix

    echo "Hardware configuration saved to modules/hosts/{{ HOST }}/_hardware-configuration.nix"
    echo "Wrap it as configurations.nixos.{{ HOST }}.module, drop the _ prefix and commit it."

# Apply disko configuration to format and partition disks on a host
# WARNING: This will DESTROY ALL DATA on the configured disks!
# Usage: just disko <host> <target>
# Example: just disko pegasus root@pegasus.bat-boa.ts.net
disko HOST TARGET:
    #!/usr/bin/env bash
    set -euo pipefail

    echo "Applying disko configuration for {{ HOST }} to {{ TARGET }}..."
    echo ""
    echo "⚠️  WARNING: This will DESTROY ALL DATA on the configured disks!"
    echo ""
    echo "This command will:"
    echo "  1. Build {{ HOST }}'s disko script (destroy, format, mount) from its evaluated config"
    echo "  2. Copy it to {{ TARGET }} and run it there"
    echo "  3. Partition and format all configured disks"
    echo "  4. Create filesystems (including ZFS pools if configured)"
    echo "  5. Mount everything according to the configuration"
    echo ""

    # The host's disko-config.nix is a flake-parts module now, not a file disko
    # can read, so everything comes from the evaluated nixosConfiguration.
    cfg=".#nixosConfigurations.{{ HOST }}.config"
    if ! disks=$(nix eval --json "$cfg.disko.devices.disk" --apply 'd: builtins.mapAttrs (_: v: v.device) d' 2>/dev/null) \
        || [ "$disks" = "{}" ]; then
        echo "Error: {{ HOST }} declares no disko devices (does it import inputs.disko.nixosModules.disko?)"
        exit 1
    fi

    # Show disk configuration summary
    echo "Disk configuration preview:"
    echo "  - Disk devices:"
    echo "$disks" | jq -r 'to_entries[] | "    \(.key): \(.value)"'
    zpools=$(nix eval --json "$cfg.disko.devices.zpool" --apply builtins.attrNames)
    if [ "$zpools" != "[]" ]; then
        echo "  - ZFS pools: $(echo "$zpools" | jq -r 'join(", ")')"
    fi
    echo ""

    read -p "Are you ABSOLUTELY SURE you want to continue? Type 'yes' to proceed: " confirmation
    if [[ "$confirmation" != "yes" ]]; then
        echo "Aborted."
        exit 1
    fi

    echo ""
    echo "Building the disko script..."
    script=$(nix build --no-link --print-out-paths "$cfg.system.build.diskoScript")

    echo "Copying it to the target..."
    nix copy --to "ssh://{{ TARGET }}" "$script"

    echo "Running disko on the target system..."

    # diskoScript is destroy,format,mount. The confirmation above stands in for
    # the script's own prompt, hence --yes-wipe-all-disks.
    ssh "{{ TARGET }}" "$script --yes-wipe-all-disks"

    echo ""
    echo "✅ Disko configuration applied successfully!"
    echo ""
    echo "The disks have been formatted and mounted at /mnt on the target system."
    echo ""
    echo "Next steps:"
    echo "  - To install NixOS: just install {{ HOST }} {{ TARGET }}"
    echo "  - To check the mounted filesystems: ssh {{ TARGET }} 'df -h; zfs list 2>/dev/null || true'"
    echo ""
    echo "Note: If this is a ZFS system, the pool has been created but won't persist"
    echo "across reboots until NixOS is installed with the proper configuration."

# List network interfaces on router in Nix configuration format
router-interfaces TARGET_HOST:
    #!/usr/bin/env bash
    set -euo pipefail

    ssh root@{{ TARGET_HOST }} bash << 'EOF'
        # Get all physical interfaces
        interfaces=()
        for iface in $(ls /sys/class/net/ | sort); do
            if [[ -d "/sys/class/net/$iface/device" ]]; then
                mac=$(cat "/sys/class/net/$iface/address" 2>/dev/null || echo "unknown")
                carrier=$(cat "/sys/class/net/$iface/carrier" 2>/dev/null || echo "0")
                link_status="DOWN"
                [[ "$carrier" == "1" ]] && link_status="UP"
                interfaces+=("$iface|$mac|$link_status")
            fi
        done

        # Output in the desired format
        echo "  router.interfaces = {"

        i=0
        for entry in "${interfaces[@]}"; do
            IFS='|' read -r iface mac link <<< "$entry"

            case $i in
                0) echo "    wan = \"$iface\";    # WAN interface (MAC: $mac, Link: $link)" ;;
                1) echo "    lan1 = \"$iface\";   # First LAN port (MAC: $mac, Link: $link)" ;;
                2) echo "    lan2 = \"$iface\";   # Second LAN port (MAC: $mac, Link: $link)" ;;
                3) echo "    lan3 = \"$iface\";   # Third LAN port (MAC: $mac, Link: $link)" ;;
                *) echo "    # Extra interface: $iface (MAC: $mac, Link: $link)" ;;
            esac

            ((i++))
        done

        echo "  };"
    EOF



# Create a new secret file with a random value
# Usage: just secret-create <secret-name>
# Example: just secret-create planka-db-password
secret-create SECRET_NAME:
    #!/usr/bin/env bash
    set -euo pipefail

    # Check if ragenix is available
    if ! command -v ragenix &> /dev/null; then
        echo "Error: ragenix command not found. Please enter the development shell with 'nix develop'"
        exit 1
    fi

    # Generate a random secret
    SECRET_VALUE=$(openssl rand -base64 32)

    # Create temporary file with the secret
    TMPFILE=$(mktemp)
    trap 'rm -f "$TMPFILE"' EXIT
    echo "$SECRET_VALUE" > "$TMPFILE"

    # Encrypt the secret
    cd secrets && EDITOR="cp $TMPFILE" ragenix -e "{{ SECRET_NAME }}.age"

    echo "✅ Secret '{{ SECRET_NAME }}.age' created successfully"
    echo "Don't forget to add it to secrets/secrets.nix if needed!"
