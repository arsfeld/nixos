# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

This is a personal NixOS configuration repository that manages multiple machines using Nix Flakes and flake-parts. It includes configurations for servers (galactica, basestar), embedded devices (R2S, Raspberry Pi), and desktop systems (raider, blackbird).

## Key Commands

### Development Environment
```bash
nix develop                    # Enter dev shell (required for most operations)
just fmt                       # Format all Nix files with alejandra
just build <hostname>          # Build a host config locally
```

### Deployment

**Run every deploy recipe inside the dev shell** — `nix develop -c just deploy <host>`, or
from an interactive `nix develop`. `_apply` calls `nix-fast-build`, which only the dev
shell provides, so a bare `just deploy` fails at once with `nix-fast-build: command not
found` (exit 127) before building anything. The same applies to `boot`, `test`,
`dry-run`, `deploy-all` and `reboot`, which share `_apply`.

```bash
just deploy galactica           # Deploy to one host
just deploy galactica basestar  # Deploy to multiple hosts in parallel
just deploy @tier1              # Deploy a whole tier
just boot @tier1                # Boot activation (next reboot)
just test raider                # Activate without changing the boot default
just dry-run @tier1             # Build, then report which units would change
just reboot galactica           # Deploy and reboot (kernel changes)
just info                       # List all known hosts
just board build|flash|creds    # ESP32 session board firmware (see "Cylon Bot")
```

`just deploy` runs in two phases. Phase 1 is `nix-fast-build` over `.#deployTargets`:
parallel evaluation via nix-eval-jobs, parallel build, and an inline push to niks3 via
`--niks3-server`. Phase 2 activates each host in parallel with `nixos-rebuild
--store-path`, which skips evaluation and build entirely, and `--use-substitutes`, so each
target pulls its own closure from `cache.arsfeld.dev` instead of receiving NARs over
Tailscale.

Phase 2 activates the remote hosts in parallel, retries any that fail once, and only then
activates the machine running the deploy. That ordering is load-bearing. A remote
`switch-to-configuration` streams its output back over the deployer's SSH session and
panics (exit 101) when that pipe breaks, after its stop phase and before its start phase,
leaving its services stopped with none marked failed. When raider activated alongside the
others, its own switch (NetworkManager stopping, the desktop session logging out) broke
exactly those pipes; that is what the "activation panics after a nixpkgs update" were.
The recovery for a host left like that is to re-run its activation.

`--niks3-server` folds upload results into nix-fast-build's exit code, so a niks3 outage
aborts the deploy before anything activates. That is the intended trade — the closures are
already built locally, so a re-run once the server is back costs nothing, whereas a
silently-skipped push leaves behind a closure no target can substitute. In the other
direction, `--use-substitutes` degrades rather than fails: a target that cannot substitute
— an untrusted key, an empty cache — receives the closure over SSH.

Two consequences of that flag are easy to hit and hard to diagnose from the error alone:

- **raider is the deploy driver.** The flag lives in `_apply`, so it binds all six recipes
  (`deploy`, `boot`, `test`, `dry-run`, `deploy-all`, `reboot`), and phase 1 needs a push
  token. `NIKS3_AUTH_TOKEN_FILE` is set only on raider
  (`modules/hosts/raider/niks3.nix`). Run any of these from another machine and phase 1
  aborts *after* the full build with `auth token is required …`, which names niks3 and not
  the deploy driver. Note this includes `just dry-run`, so the read-only inspection recipe
  now depends on the write path being reachable. To deploy from elsewhere, either export
  `NIKS3_AUTH_TOKEN_FILE` at a copy of the token or use `just nr-deploy <host>`, which
  skips phase 1 entirely.
- **`just deploy` cannot bootstrap niks3 itself** — phase 1 would abort pushing to the
  server it is in the middle of creating. Bootstrap that one case with a plain
  `nixos-rebuild switch --flake .#basestar --target-host root@basestar.bat-boa.ts.net`.

Phase 1 is a barrier: nothing activates unless every named host builds — including in
`deploy-all`, which names all ten, so a single host that fails to build blocks the whole
fleet. That is a real behavior change from colmena, and intended. An *unreachable* host is
a different case: phase 1 never contacts the targets, so it builds fine and only its own
phase-2 activation fails while the others still activate. The exception is `basestar`,
which is the aarch64 remote builder — if it is down, nothing aarch64 builds at all.

Deploying the machine you are sitting on is handled automatically — Tailscale SSH
cannot authenticate a host connecting to itself, so `_apply` drops `--target-host` and
uses local `sudo` when the target matches `hostname`.

nixos-rebuild fallback (single host, sequential): `just nr-deploy <host>`,
`just nr-boot <host>`, `just nr-test <host>`.

**The invariant:** every deploy path must evaluate `.#nixosConfigurations` and must
never `import inputs.nixpkgs` to build its own package set. Doing so loses the flake's
revision and yields `…-26.11pre-git` derivations that differ from the dated ones CI
builds and caches, so substitution never hits. That is what colmena did, and why it was
removed. `just deploy` and the CI matrix (`ciMatrix`) both evaluate the
same attribute today; keep it that way.

All hosts are reached via Tailscale: `<hostname>.bat-boa.ts.net`.

### Updates and the Binary Cache

**Nothing updates this flake automatically.** No weekly routine runs, so flake inputs,
packages and kernels stay where they are until someone updates them; never assume a
security fix will arrive on its own. By hand, inside the dev shell:

1. `nix flake update`, then `just dry-run @tier1`; fix what breaks. Commit as
   `chore(modules): update flake inputs`.
2. `just update-packages`; commit bumps per package, and fix failures in
   `packages/<name>/` or revert them.
3. Push, `just deploy @tier1`, then check `systemctl --failed` on each tier-1 host. A new
   kernel needs `just boot <host>` and a reboot.

The binary cache is two endpoints, and only one of them is a server:

- **Read** — `https://cache.arsfeld.dev` is the R2 bucket `nix-cache` with a custom domain
  attached. Attaching the domain is what makes objects publicly readable; there is no
  separate toggle and the managed `r2.dev` domain stays disabled. No machine of ours is in
  this path, so nothing we run can make a substitution fail. **Never add an R2 lifecycle
  rule to this bucket** — niks3's GC deletes objects from its own Postgres reference table,
  and a rule deleting them behind its back leaves narinfos pointing at absent NARs, which
  fails only at deploy time.
- **Write** — `https://niks3.arsfeld.dev` is niks3 on basestar behind Caddy, reached by a
  **grey-cloud** (DNS-only) A record to `168.138.71.109`. Clients ask it for presigned R2
  URLs and PUT NARs straight to R2; the server only sees JSON. Grey-cloud is not optional:
  proxied records serve GitHub-hosted runners a managed challenge (HTTP 403), the same
  reason CI can never post to `ntfy.arsfeld.one`. The usual argument for proxying —
  Cloudflare's 100 MB body limit — does not apply, because no NAR traverses this hostname.

CI pushes every closure it builds with `niks3 push --pin <host>`, one pin per host name,
retargeted on each push so the previous closure ages out normally. That is every host in
`ciMatrix` — all nine — on a push to master. Pinned closures are exempt from the 14-day GC
window, and object GC walks reachability from surviving closures, so everything beneath a
pinned toplevel survives too.

What that buys is that current closures on master can never age out from under deployers.
What actually expires is un-pinned material — chiefly the derivations raider auto-uploads
via its post-build hook, which is most of the bucket's growth. If it grows past
expectations, shorten `olderThan` rather than disabling auto-upload; the pins are what
make a shorter window safe.

One consequence worth knowing before you touch basestar: it is in CI's push path.
Deploying or rebooting it during a `build.yml` run fails that run's push. The job goes red
and that revision stays unpinned until it is re-run; `just deploy @tier1` is unaffected, because
phase 1 finishes every push before phase 2 activates anything, and niks3 is socket-activated
so connections queue across its own restart rather than being refused.

**There is no fallback binary cache.** A path missing from `cache.arsfeld.dev`
falls through to `cache.nixos.org` and then to a local rebuild. CI's `niks3 push --pin <host>`
ensures closures for current master revisions are always cached. Treat the pins as
load-bearing, not as an optimization.

attic, the previous cache, is retired; the record is
`docs/superpowers/specs/2026-09-06-attic-retirement-design.md`. What still matters:

- Hosts not deployed past `4d4290b` still list it as a substituter, so
  `modules/hosts/basestar/services/attic-tombstone.nix` answers `attic.arsfeld.dev` with
  **410**. **A non-200 is what makes a retired cache fail safe:** Nix accepts an empty 200 as
  a valid `nix-cache-info`, never disables the substituter, and then fails lookups with `NAR
  info file '<hash>.narinfo' is corrupt: StorePath missing` instead of building locally.
- Keep the tombstone until all nine hosts have deployed past `4d4290b`, then delete it. The
  `*.arsfeld.dev` wildcard vhost, where traefik answers 404, is the backstop underneath it.
- `attic.arsfeld.dev` still *resolves*, through the zone's proxied `*.arsfeld.dev` wildcard
  CNAME. A `dig` that answers is not evidence that a record survived; count records in the zone.

### Kubernetes (k3s on basestar)

basestar runs a single-node k3s server. No other host does, and galactica's 37
`media.services` declarations are not going anywhere. The cluster exists as a second,
cheaper way onto one host: an image that never entered this flake, running at a hostname,
in seconds rather than the commit plus nine-host CI build plus deploy that `media.services`
costs.

**It is deliberately not wired into `media.services`.** A Kubernetes backend for
`media.containers` was tried and removed because of the coupling (`0f23f9d`), so do not
build a bridge between them. `media.services.<name>` is the only way to declare a service;
putting something in the cluster is a separate act with its own lane.
The module is `modules/hosts/basestar/k3s.nix`, configured from
`modules/hosts/basestar/configuration.nix` under `constellation.k3s`.

Caddy keeps `:80` and `:443`. traefik is the in-cluster ingress controller, reached at a
**pinned ClusterIP** — `constellation.k3s.ingressAddress`, `10.43.0.80` — which one Caddy
wildcard vhost per entry in `constellation.k3s.domains` proxies to over plain HTTP inside
the node. Caddy holds TLS; traefik terminates nothing. Because the wildcard CNAME and the
wildcard ACME certificate both already existed, **a new app needs no DNS record, no
certificate, no firewall rule and no Caddy change — only an Ingress.** A new *domain* costs
exactly one entry in `constellation.k3s.domains`, which generates the cert and the vhost
together: the price is per domain, never per app. Exact hostnames still beat wildcards in
Caddy, so every explicit vhost (blog, planka, siyuan, niks3, gatus, the apex, the attic
tombstone) keeps winning untouched, and migrating one into the cluster later is: delete its
nix vhost, add an Ingress.

**Why a ClusterIP and not a NodePort or a hostPort.** Both were tried on this host, and
neither can work — which is worth knowing before someone reaches for the obvious thing a
third time. A NodePort on `127.0.0.1` is impossible because kube-proxy runs in nftables
mode, chosen so the proxier does not share the nftables ruleset with fail2ban and
`nixos-fw`, and that proxier deliberately excludes loopback from NodePort matching — an
intentional break from the iptables proxier, and not something `nodePortAddresses` can
override. Check the effect rather than the syntax: in `nft list table ip kube-proxy` the
`nodeport-ips` set holds the node's real address (`10.0.0.33`) and never a loopback one.
kube-proxy re-programs this rule in more than one shape across versions — it has already
been seen both as a negated `127.0.0.0/8` prefix and as set membership — so a grep for
particular rule text will rot while the behaviour holds. A `hostPort`
with `hostIP: 127.0.0.1` is impossible because traefik's chart feeds that `hostIP` into
traefik's own `--entryPoints.web.address` as well as into the pod spec, so traefik binds
loopback *inside its own netns*, where the CNI portmap DNAT aimed at the pod's real address
cannot reach it. Dropping `hostIP` does work — and binds `0.0.0.0`, which is the trap:
`constellation.common` trusts `tailscale0` fleet-wide, and **a trusted interface bypasses
`allowedTCPPorts` entirely**, so that variant leaves the ingress reachable unauthenticated
from every tailnet peer, straight past Caddy. A ClusterIP is the only candidate that is not
an address on any interface at all. It exists solely as a kube-proxy nftables rule in this
node's own network namespace: nothing off-box has a route to it and no host port is bound
anywhere. The isolation is a property of the address rather than of a firewall rule, which
is what lets it hold without one.

**Pinning the address is only half of it — the Service must also be `type: ClusterIP`.**
The chart's default is `LoadBalancer`, and pinning
`service.spec.clusterIP` does nothing to stop that type from *also* allocating NodePorts
(80:31575, 443:31396 on the node address). The host firewall does not gate those. kube-proxy
DNATs a NodePort at prerouting, so the packet is forwarded and never enters `inet nixos-fw
input`, and `networking.firewall.filterForward = false` leaves the forward hook at policy
accept with no `nixos-fw forward` chain — `allowedTCPPorts` is not in that path at all.
Only Oracle's security list stood in front of them. The latent half was worse: the Service
is `ipFamilyPolicy: PreferDualStack`, basestar's public IPv6 is already in `nft list set ip6
kube-proxy nodeport-ips`, and OCI's v6 ingress rule is `::/0` for all protocols, so ever
switching k3s to dual-stack would have put traefik on the public internet past both Caddy
and the firewall with no change to any file. `type: ClusterIP` allocates no node port to
leak. Both keys go under `service.spec` — the chart passes that through verbatim, which is
why a top-level `service.type` is a silently dead key.

**Anything exposed through an Ingress is public on the internet.** The wildcard vhost
carries no `forward_auth` — the exact inverse of galactica's gateway, where Authelia is the
default and `bypassAuth = true` is the exception. Auth is each app's own problem, or a
traefik middleware. Decide it before writing the Ingress, not after.

Two lanes write to the same cluster, and it does not care which one an object arrived
through. **Lane A** is `modules/hosts/basestar/k8s/`: plain Nix attrsets (with a `mkApp` helper for
the Namespace/Deployment/Service/Ingress quartet) feeding `services.k3s.manifests`, applied
at activation — the home for the platform layer and for apps that have settled. It sits
in basestar's own directory and not in a shared feature on purpose, because these
manifests belong to one host in the fleet. **Lane B** is `just k8s::apply <path>`
from raider, with `just k8s::k` as a kubectl passthrough and `just k8s::kubeconfig` to fetch
credentials; it applies `--server-side --validate=strict`, which is what makes untyped
attrsets safe — the API server rejects a typo'd field instead of ignoring it. Iterate in
Lane B, promote to Lane A. The lanes are not symmetric, and the asymmetry is all in
cleanup: an object applied with `just k8s::apply` is invisible to
`k3s-manifest-reconcile` forever — it has no manifest file and no state-file entry — so
removing one is a manual `just k8s::k delete -f <path>` and nothing will ever remind you.
Promoting an app from Lane B to Lane A moves it from server-side apply to k3s's wrangler
objectset, which means two owners for the same objects, so delete the Lane B copy *before*
declaring it in nix rather than after. And there are no `delete` or `diff` recipes — `k8s`
has only `kubeconfig`, `k` and `apply`, so anything else goes through the `k` passthrough.
**Secrets go through `constellation.k3s.secrets`, never
`services.k3s.manifests`** — that content is rendered into the nix store by
`pkgs.formats.yaml.generate`, and the store is world-readable. The option builds the Secret
at activation from a path on disk, normally a sops-nix one under `/run/secrets`.

**Deleting a manifest from nix does not delete it from the cluster,** and nothing anywhere
reports it. Two gaps compound: `services.k3s.manifests` is realized as systemd-tmpfiles
`L+` rules, which create and replace but never remove, so the symlink outlives the
attribute; and k3s leaves an AddOn's resources running when its file disappears
(k3s-io/k3s#1971). `k3s-manifest-reconcile` closes both, and two facts about how are
load-bearing. First, **deleting the AddOn deletes nothing.** k3s tracks an AddOn's objects
with `objectset.rio.cattle.io/owner-*` annotations rather than ownerReferences, so
Kubernetes GC has nothing to cascade on — measured here: `kubectl delete addon whoami`
succeeded and left the Namespace, Deployment, Service, Ingress and pod running and serving
200. So the unit deletes from the *old manifest file*, which is on disk precisely because
tmpfiles never removed it; the second half of the bug is what makes the fix possible.
Second, it diffs against a state file rather than against the directory, because k3s writes
its own packaged manifests into that same directory (coredns, traefik, local-storage, ccm,
and more) — "delete everything not declared in nix" would delete coredns. A consequence:
renaming a manifest attribute is a real operation with real consequences, not a cosmetic
edit, and `traefik-clusterip` in particular must never be renamed. The module says why at
length, next to the recovery steps.

**PV data is backed up but does not restore itself.** basestar's backup plan excludes only
`agent/containerd` (re-pullable layers) and `server/db` (a torn copy of a live sqlite is
worse than none), so everything under `/var/lib/rancher/k3s/storage` is already in the
rustic repo with no extra configuration — that half is true and needs nothing. The other
half is that local-path names each directory `pvc-<uid>_<namespace>_<claim>`, and the uid
is the *PersistentVolumeClaim's* uid, minted fresh by the API server. Rebuild the cluster
and the restored bytes sit in a directory no new claim will ever look at, silently: the
workload comes up on an empty volume rather than failing. So, after restoring the
directory, either rename it or bind it by hand:

```bash
# a) rename to the new uid — simplest, and what to reach for first.
#    Create the PVC (usually by deploying the app), scale its workload to 0, then:
kubectl -n <ns> get pvc <claim> -o jsonpath='{.metadata.uid}'
mv /var/lib/rancher/k3s/storage/pvc-<olduid>_<ns>_<claim> \
   /var/lib/rancher/k3s/storage/pvc-<newuid>_<ns>_<claim>
# scale back up.

# b) or hand-write a PV over the restored directory and let the claim bind to it:
#    kind: PersistentVolume with storageClassName: local-path,
#    persistentVolumeReclaimPolicy: Retain, local.path: <restored dir>,
#    nodeAffinity pinned to basestar, and a claimRef naming <ns>/<claim>.
#    Use this when the directory must keep its name, or to restore a copy
#    alongside the live volume.
```

`/var/lib/rancher/k3s/storage` does not exist yet — no PVC has been created. This is
written before the first one on purpose; it is much cheaper to read here than to derive
during a restore.

k3s is pinned to `pkgs.k3s_1_35`, and must stay pinned to *some* explicit attribute rather
than the floating `pkgs.k3s`. Kubernetes does not support skipping minor versions on
upgrade, and a routine `nix flake update` moves every input at once — unpinned,
it can carry the cluster a minor version, or two, with nobody reading the diff. A
Kubernetes upgrade should be a deliberate one-line commit.

### Pantheon tiling (pantheon-paper)

PaperWM-style scrolling tiling inside Pantheon, keeping Wingpanel, the dock and the
multitasking view: each workspace on the primary monitor is a horizontal strip of
columns that scrolls to follow focus. It is a Gala plugin in its own repo,
`arsfeld/pantheon-paper` (Vala), pinned as `packages/pantheon-paper` and installed by
`modules/desktop/pantheon-paper.nix` on every Pantheon host
(`constellation.desktop.paper.enable`, default on). Spec
`docs/superpowers/specs/2026-11-12-pantheon-paper-design.md`, plan
`docs/superpowers/plans/2026-11-12-pantheon-paper.md`. Keys: Super+arrows focus,
Super+Shift+arrows move, Super+R width, Super+M full width, Super+I/U slurp/barf,
Super+C centre, Super+Shift+F float; Super+scroll pans, and so does dragging a
titlebar sideways; pulling the window 100 px up or down instead drops it into a column.
The strip keeps a `margin` (20 px) from each screen edge, where the next column peeks in
(parked windows are lowered nearest-first, so the one peeking is the one beyond); resting
the pointer at a screen edge (not one bordering another monitor) previews the hidden
window, and clicking the peeking strip focuses it (spec
`docs/superpowers/specs/2026-11-14-pantheon-paper-edge-peek-design.md`). The focused tiled window has an accent-colour
ring (`src/FocusRing.vala`, a child of the window's actor, so it rides the scroll animation; the demo log prints it
as `|| ring:`, and the edge preview as `|| preview:`), kept inside the work area, so where a column meets the panel or a screen edge it covers the window's own edge. Workspace switching moves to Ctrl+Super+←/→ (replacing
half-screen tiling); the module says what else it changes, and why.
`just pantheon::paper-keys-check [host]` fails on any clash in a built system.
It is also a `.deb` for elementary OS 8 in arsfeld/pantheon-extras, so it builds against
**Mutter 46 too**: a Mutter call that differs between 46 and 48 goes in the plugin's
`src/Compat.vala`, never inline, and the plugin's CI (built, installed and loaded in
elementary's own gala) fails otherwise. The Debian package moves Pantheon's keys with
`debian/pantheon-paper.gschema.override`, mirroring this module's dconf; change both
together. **Check
Pantheon's keys with `XDG_CURRENT_DESKTOP=Pantheon`:** elementary's defaults are
desktop-specific overrides, and a plain `gsettings` shows GNOME's (Super+←/→ switch
workspaces in Pantheon, not tile), which is how the first version shipped a clash.

The same package carries a **Wingpanel indicator** and a **Tiling page in System
Settings** (a Switchboard plug), which the module adds through
`extraWingpanelIndicators` and `extraSwitchboardPlugs`; spec
`docs/superpowers/specs/2026-11-14-pantheon-paper-indicator-design.md`. The indicator's
icon shows tiling on, off for this workspace, or off; its popover has switches for
Tiling, Tile this workspace and Float "<window>", Gap and Margin sliders, Animate, Focus ring, a Shortcuts
list, Add rule for "<app>"… and Tiling Settings…. The page (`settings://paper`, also
`/rules` and `/shortcuts`) edits layout, app rules and shortcuts, with a clash prompt
on rebinding. Settings live in `io.github.arsfeld.paper` (enabled, gap, margin, width presets,
default width, animate, focus ring, edge preview, app rules; the plugin reads them live). Live session state
(tile this workspace, float the focused window, the focused app, running apps) is the
plugin's D-Bus interface `io.github.arsfeld.Paper` at `/io/github/arsfeld/Paper`; with
no owner the indicator greys its live switches out. Both run in their own processes,
so a crash restarts Wingpanel or closes Settings and never ends the session; they are
checked by hand on raider after a deploy. **"Focused" on the bus is the last focused
*normal* window**: measured, opening a Wingpanel popover moves Mutter's focus to
Wingpanel (a DOCK window), and the bus ignores it, so the popover names the app.

**Games float, and run as Wayland clients.** The plugin never tiles `steam_app_*`,
`*.exe` or `gamescope` windows (an app rule still wins), and floats any window that keeps
resizing itself back from its column. Steam's environment sets `PROTON_ENABLE_WAYLAND=1`
(`modules/gaming.nix`, honoured by GE-Proton only) and Gala's
`move-fullscreened-workspace` is off (`modules/desktop/desktop.nix`). Each fixes something
measured with Forza Horizon 6 on 2026-11-23 under X11: tiled, it jumped between its own
size and the column's; Wine kept it "maximized", so Gala held it below the top bar and the
picture was offset; and Gala moved only Wine's black fullscreen backdrop to a new
workspace, leaving the game behind, where Wine minimized it. Under Wayland the window was
3413 px wide on a 3440 px monitor, so Wine never asked for fullscreen and the top bar
stayed over it; that remained unexplained. On blackbird
`constellation.gaming.waylandByDefault` makes this apply to every Windows game: each Steam
start (never while Steam runs) sets GE-Proton as the global default and as the tool of each
game with a Proton prefix, because Steam prefers Valve's per-game pin over its global default.
A tool chosen by hand in a game's Compatibility settings is kept, which is how to opt one out.
**An X11 game that is busy during an Alt+Tab could become impossible to focus** (Age of
Empires IV, 2026-12-30): Gala asked it to take focus with time 0, and its late answer took X
focus behind Mutter's back. `modules/desktop/pantheon-gala/` patches that; switching to a
different window and back clears it on an unpatched Gala. Separately, the Steam overlay
(`gameoverlayui`) once leaked shared memory until `/dev/shm` was full, after which
`steamwebhelper` crashed every 10 s with SIGBUS and stole focus each time it restarted:
if a game turns black or Steam crash-loops, check `df -h /dev/shm` first.

Gala loads plugins only at startup, so **a new build needs a logout and login**, and a
crash in the plugin ends the session. Never test a change by logging in with it.
Test it in a private headless Gala instead, from the plugin checkout:

```bash
just pantheon::paper-shell bash -c 'meson setup build; ninja -C build && meson test -C build'
just pantheon::paper-run build PAPER_DEMO=4 PAPER_DEMO_WAIT=1   # 4 demo windows, scripted steps
just pantheon::paper-shot out.png                                # capture it
just pantheon::paper-inject key:super+r scrollsuper:2            # real input, private bus only
just pantheon::paper-stop
```

`paper-run` starts a Gala built to load plugins from `/tmp/paper-gala-plugins`, on its own
D-Bus session with in-memory GSettings (Pantheon's overrides included, run as
`XDG_CURRENT_DESKTOP=Pantheon`) and a 1920x1080 virtual monitor (`PAPER_MONITORS=2` adds
one to the right), so the live session is never touched. `PAPER_DEMO_FIXED=<n>` and
`PAPER_DEMO_WIDE=<n>` make demo window n not resizable, or at least 1100 px wide.
`PAPER_X11=1` keeps XWayland and makes the demo windows X11 clients, and
`PAPER_DEMO_UNDECORATED=<n>` drops window n's decorations: **an undecorated X11 window
(Steam's main window) never gets Mutter's `shown`**, which fires only for a window that
starts hidden, so the plugin adopts windows on `shown` or the actor's first frame,
whichever comes first. `G_MESSAGES_DEBUG=pantheon-paper` in Gala's environment logs why
each window is or is not tiled (on a host: a drop-in on `io.elementary.gala@wayland.service`). `PAPER_DEMO`, `PAPER_DEMO_KEYS`, `PAPER_DEMO_MOUSE` and
`PAPER_DEMO_IDLE` select scripted step lists, and `PAPER_DEMO_SETTINGS` and
`PAPER_DEMO_TOGGLE` select ones that write settings and switch tiling off and on from inside
Gala: its GSettings backend is in-memory, so a `gsettings set` from outside never reaches
it. D-Bus does: `gdbus` on the address in `/tmp/paper-gala.bus`
(`DBUS_SESSION_BUS_ADDRESS=$(< /tmp/paper-gala.bus) gdbus call --session …`). Every list's steps log `paper-demo: at <i> <name>`
with every window's real frame, which is the text to assert on. `paper-inject` drives
Mutter's RemoteDesktop API on the private bus (keys, scroll, relative motion, button
holds); it must never run against the live session. **Never put the literal headless
command line in a shell command of your own:** `paper-stop` matches it with `pkill -f`
and kills that shell too.

Traps found building it, each fixed and commented in the plugin:
- **Drop windows on `unmanaging`, not `unmanaged`.** Mutter focuses another window
  part-way through unmanaging one; a relayout from that focus change moved the dying
  window and Gala segfaulted in `meta_window_update_monitor`.
- **Windows move as user ops** (`move_resize_frame (true, …)`): Mutter clamps any other
  move fully on screen, and keeps 75 px of a user-op window visible, hence the 75 px
  parked sliver.
- **Gala moves a fullscreen window to a workspace of its own** and back, so the plugin's
  saved slot carries its workspace.
- **Super+scroll is a stage action in the capture phase**, as Gala's own is; a
  `Clutter.Event.add_filter` runs after Mutter's and never sees client-bound events.
  Each wheel click arrives twice (discrete and emulated smooth); the echo is swallowed.
- **A missing GSettings schema aborts the process**, which here is the session: the plugin
  looks its schema up first and runs without keys if absent. The module installs it
  through `services.desktopManager.pantheon.extraGSettingsOverridePackages`, the
  directory Gala actually reads.
- **A window that keeps a size it was not asked for** (not resizable, size increments)
  is left at it once asked for that exact size over a second ago: re-asking re-armed
  the recheck timer and relaid out every strip once a second, forever.
- **Nothing may cross onto an adjoining monitor.** With Pantheon's
  workspaces-only-on-primary, Mutter makes a window whose majority is on another monitor
  sticky, synchronously inside the move, and it fell out of its strip; columns that would
  cross such an edge are parked inside it and lowered.
- Gala itself segfaults on SIGTERM at shutdown (`gala_background_container_finalize`);
  the core dumps `paper-stop` leaves are that, not the plugin.

### Cylon Bot (ESP32 session board)

A Waveshare ESP32-S3 AMOLED 1.75C (SKU 33691, round 466×466, touch, speaker, microphone) that shows every Claude
Code session across the fleet and answers Claude's multiple-choice questions with a tap. Design:
`docs/superpowers/specs/2026-11-09-cylon-bot-design.md`; plan:
`docs/superpowers/plans/2026-11-09-cylon-bot.md`; hook behaviour measured on Claude Code 2.1.319:
`docs/superpowers/specs/2026-11-09-cylon-bot-hook-findings.md`. Phase 1 (status + answering) is
built; phase 2 is being built in steps: step 1 of 3, the creature's voice (hold the avatar and talk, a spoken
reply), is deployed and working on the board, with a few checks left (see "The creature's voice path"); delegation
to sessions and check-ins are later plans. The firmware
was rewritten from C and LVGL to Rust and Slint (spec `docs/superpowers/specs/2026-11-09-cylon-bot-rust-design.md`,
plan `docs/superpowers/plans/2026-11-09-cylon-bot-rust.md`, what the board measured before committing to it
and the parity run `docs/superpowers/specs/2026-11-09-cylon-bot-rust-probe-findings.md`).

```
hooks on every host --HTTPS--> cylon-bot-bridge (galactica) <--wss-- board (firmware/cylon-bot)
```

- **Hooks.** `cylon-bot-hook` (`packages/cylon-bot-hook`) forwards `SessionStart`,
  `UserPromptSubmit`, `Notification`, `Stop`, `StopFailure`, `SessionEnd` as one-way events, and a
  `PermissionRequest` hook on the question tool (`AskUserQuestion`) holds the request open until the
  board answers. `cylon-bot-install-hooks` merges them into `~/.claude/settings.json` from
  home-manager (Linux only; that file is user state Claude Code also writes, so nix does not own it).
  Hooks never block a session, with one exception: while a board is connected, the held
  `PermissionRequest` hook (`cylon-bot-hook ask`) waits on the bridge for up to 60 s
  (`BRIDGE_ASK_TIMEOUT_SECS`) for a tap, and what the terminal shows during that wait has not been
  measured (see the approvals bullet below). Every other failure exits 0 with no output, and a failed
  connection pauses attempts for a minute. No board, no answer, or a timeout all fall through to the
  normal terminal prompt.
- **Bridge.** `packages/cylon-bot-bridge` (Rust, axum), `modules/hosts/galactica/services/cylon-bot.nix`,
  `media.services.cylon-bot` with `bypassAuth`. **Public and token-gated:** the board and the hooks
  both use `https://cylon-bot.arsfeld.one`, reachable from any network, so the bearer tokens are
  the only gate (256-bit, constant-time compare, 500 ms delay on a failed attempt). Approving a
  question is authority over a session, so treat the tokens as credentials. Sessions, questions and
  feeds are in memory: after a bridge restart the board shows no sessions until each one next emits an event. What
  must survive a restart is on disk: `StateDirectory = "cylon-bot"` (`/var/lib/cylon-bot`) holds `timers.json`
  and `hermes-session`.
- **Session feed and tool approvals** (spec `docs/superpowers/specs/2026-11-09-cylon-bot-feed-design.md`).
  The hook also sends `PreToolUse`, `PostToolUse` and `PostToolUseFailure` as feed entries, plus prompt
  and reply entries from `UserPromptSubmit` and `Stop`; `cylon-bot-install-hooks` registers them. Entries
  go to `/v1/feed` (host token; its own endpoint, never touches the registry or held questions; 64 KiB body
  limit). The board sends `watch`/`unwatch` for one session; the bridge replies with `history`, then streams
  `entry` (protocol version 2). Each session has an in-memory ring buffer of 200 entries; a `history` holds
  the newest 50 that fit in 48 KiB of JSON, oldest dropped first, because the board silently discards any
  frame over 64 KiB. A sweep every 60 s drops feeds whose session is gone. Tool **output is never sent**.
  The detail page shows the feed (at most 50 entries on the board, newest at the bottom, tap a row to
  expand, auto-follows).
  - **Scrubbing is partial.** Prompts (cut to 2 KB) and replies (4 KB) reach the bridge and the board exactly
    as typed or written, **unscrubbed**: anything sensitive in a prompt or in Claude's reply goes out in the
    clear. Only tool-call text (the feed's tool lines and the approval summaries) is scrubbed, best-effort:
    `Authorization` headers, `Bearer` tokens, and `NAME=value` or JSON/YAML `"name": value` pairs where the
    name contains TOKEN, SECRET, PASSWORD, PASSWD or KEY (quoted values too; the value is redacted and the
    key kept). Known gaps: `--password x`, `curl -u user:pass`, credentials embedded in URLs, escaped quotes
    inside quoted values, list values.
  - **Tool approvals are opt-in.** By default the installer registers the `PermissionRequest` hook for the
    question tool only (matcher `AskUserQuestion`). `CYLON_BOT_APPROVALS=1 cylon-bot-install-hooks`
    registers it for every tool (no matcher), so the board can also allow or deny tool calls; re-running with
    or without the variable swaps one form for the other and leaves other hooks alone. They are off because,
    while a board is connected, a held approval can keep the terminal prompt waiting for up to the 60 s bridge
    hold (`BRIDGE_ASK_TIMEOUT_SECS`) unless the board answers it, and whether the terminal dialog is visible
    during the hold has not been measured. The home-manager activation (`home/home.nix`) runs the installer
    with no variable, so each switch puts the question-only form back: for approvals to survive one, the
    variable has to reach that activation, and nothing sets it today.
  - **What reaches the board as an approval.** An approval reuses the question wire format (one question,
    labels `Allow`/`Deny`): only an exact `Allow` allows, only an exact `Deny` denies, anything else falls
    through to the terminal. It is sent only when its whole text, `<tool>: <summary>`, fits the 160 bytes the
    board displays (`APPROVAL_TEXT_MAX` in `cylon-bot-proto`, used by the bridge and the firmware). A longer
    command, or a tool with no summary (MCP tools, say), gets an immediate 204 from the bridge and is approved
    at the terminal, so nobody taps Allow on something they could not read to the end. For Edit, MultiEdit,
    Write and NotebookEdit the summary is the file path and nothing of the content. The bridge holds an
    approval for 60 s, then falls through to the terminal prompt. The board ignores taps on a question for
    500 ms after a different one takes over the screen (400 ms after an answer), so a tap meant for the list
    or the feed cannot answer what just appeared.
  - **Deploy order: galactica (the bridge) before any host's hooks.** An older bridge has no `/v1/feed`, and
    (with approvals on, while a board is connected) reads an approval for a tool as a question with no
    questions and holds it for the full 60 s.
- **Secrets.** `cylon-bot-host-token` in `common.yaml` (declared for every host in
  `modules/base/cylon-bot.nix`, 0400 for arosenfeld, read by the hooks from `/run/secrets`);
  `cylon-bot-device-token` in `galactica.yaml` and `raider.yaml` (same value: the bridge checks it,
  the firmware embeds it); `cylon-bot-wifi-networks` in `raider.yaml`, a list of `{ssid, pass}` (empty pass:
  open). The board scans and tries the networks it hears, strongest first, then the rest in list order (hidden ones
  never answer a scan); add one with `sops set --value-stdin secrets/sops/raider.yaml '["cylon-bot-wifi-networks"][N]'`
  and a `{"ssid":…,"pass":…}` object (sops cannot set a whole list at once), then `just board creds`, build, flash. A `restartUnits` entry
  for a unit that does not exist on a host fails that host's whole activation (it did, on raider):
  keep `restartUnits` in the galactica module, not the base one.
- **Firmware.** `firmware/cylon-bot`, Rust on `esp-idf-svc` (ESP-IDF 5.5.4 from the `nixpkgs-esp-dev` input,
  Espressif's Xtensa Rust fork from the `esp-rs-nix` input) with Slint's software renderer. Three parts:
  - `packages/cylon-bot-proto`: the wire types and the board's `Model` (sessions, questions, answers), shared
    with the bridge. `nix build .#cylon-bot-proto` runs its tests.
  - `ui/` (`cylon-bot-ui`): the Slint screens (`ui/*.slint`), the `Controller` that turns messages and taps into
    screen properties, the touch tracker (taps and the swipe-right back gesture), power (dim, wake, drift) and the
    link helpers. It builds and tests on the host, including headless renders of the real screens.
  - `app/`: the ESP binary (a separate Cargo package with its own lock file and target). `net.rs` is Wi-Fi, SNTP
    and the websocket; `platform.rs` is Slint on the panel; `display.rs` wraps `components/board_display`, a small C
    component that owns the panel (CO5300 over QSPI), touch (CST9217) and speaker.
  Everything goes through `just board`: `backup` (full 32 MiB flash, do this before flashing anything), `restore`
  (puts the stock Waveshare demo back, tested), `creds` (writes the gitignored `app/credentials.env` from sops),
  `build`, `flash`, `monitor`, `test` (the proto crate), `preview` (renders every screen to
  `firmware/cylon-bot/preview/*.png` with the same renderer, no board needed). Host tests of the screens:
  `nix develop .#firmware -c bash -c 'cd firmware/cylon-bot && cargo test -p cylon-bot-ui'`. The Wi-Fi password
  and token are compiled into the image in the clear (no flash encryption), so whoever holds the board can read them.
  The ESP32-S3 is 2.4 GHz only. Captive-portal networks are not supported.
- **The screens.** Home is the avatar (`Presence`: a Cylon Centurion head, one pre-rendered sprite from
  `ui/ui/images/centurion.svg` via `scripts/render-centurion.sh`, whose red eye sweeps the visor; the eye is always
  red and the mood is in its motion, and the eye's clip box must match the slot in the SVG) inside a ring of arcs, one
  per session in its state's colour, the waiting one pulsing. Tapping the avatar opens the session list, a wheel of
  big round rows whose badges follow the screen's curve; tapping a row (or an arc) opens the session. A waiting
  question takes over the screen: the question pinned at the top and its options on the same wheel (`wheel.slint`), with Done and "on computer" as the last rows. Swipe right goes back a level. On home only, swipe up or down sets the speaker volume (chime and replies, 10 to
  100 in steps of 10, default 80, kept in NVS under `board/volume`); elsewhere vertical drags scroll, so the touch
  tracker takes them as swipes only while `set_vertical_swipes` is on. The screen dims 30 s after the last touch or bridge
  message and the picture shifts a few pixels each minute, against AMOLED burn-in.
- **Firmware traps, nearly all hit during bring-up.**
  - **A stroked `Path` fits its viewbox inside the element minus the stroke width**, so a thickly stroked arc draws
    shrunk unless its element is grown by the stroke. The command arcs do this, so their boxes are larger than the
    segment and must stay static (see the comment in `ui/ui/home.slint`). A filling tick ring re-dirties all its ticks
    each frame (bounded, about 36 boxes under 40x40), not only the one that lights; unmeasured on the board.
  - Slint: the device build must not enable its `std` feature (it pulls in `memmap2`, which does not build for
    ESP-IDF); the feature set is in `ui/Cargo.toml` and `app/Cargo.toml` and must match. `Path` support then needs a
    one-line local patch to `i-slint-core`, made by `firmware/cylon-bot/scripts/vendor-slint.sh` into the
    gitignored `vendor/` (`just board build` and `preview` run it). Re-check both patches at every Slint bump.
  - **Slint 1.18.1 drew a `Path` over its whole clip, not the frame's dirty region**, so with the board's reused
    framebuffer a `Path` beside anything that repainted redrew itself over the items above it, which that frame did
    not redraw: the menu icons and labels vanished a few seconds after opening, next to a pulsing session arc. The
    previews and most host tests render whole buffers and cannot see it. `patches/i-slint-renderer-software-path-dirty-region.patch`
    (applied by the same script) blends the path's mask only over the dirty spans, and
    `ui/tests/partial.rs` checks that a partial repaint leaves exactly what a full render draws. Host
    tests do enable `std` (a dev-dependency) so parallel tests each get their own platform.
  - **Never `render_by_line`.** In Slint 1.18 the line-by-line renderer silently skips every `Path` (its source says
    so), and the previews and host tests render whole buffers, so they never showed it: until 2026-11-10 the board
    drew no rim arcs, command arcs, icons or ticks at all, only text and images. The board repaints its PSRAM
    framebuffer with `render` through `cylon_bot_ui::frame::paint`, and `ui/tests/partial.rs` runs that exact
    path (reused buffer, partial repaints) on the host.
  - **Drawing a `Path` needs ~37 KB of stack.** zeno, Slint's rasterizer, keeps two large fixed arrays on the stack.
    The UI runs on the main task, whose stack was 16 KB: the first arc overflowed into the heap and the next
    `malloc` hung until the interrupt watchdog fired (`Interrupt wdt timeout on CPU0` in `xPortEnterCriticalTimeout`
    under `multi_heap_malloc_impl`), so the board froze and rebooted. `CONFIG_ESP_MAIN_TASK_STACK_SIZE` is now 48 KB
    (internal RAM, about 52 KB left free with everything up); the `heap:` line logs `ui_stack_min_free` (about
    11.6 KB measured).
  - **Damage regions decide the frame rate.** A `Path` with an animated property repaints its whole box every frame,
    even when hidden: each rim arc has its own tight box (`rim::arc_segment`) and animated items that can be absent are
    created with `if` or kept in a separate model. A rounded rectangle cannot hold a gradient and a gradient `Path`
    fill renders flat, so the avatar's glow is a pre-rendered sprite tinted with `colorize`, used at its native size
    (scaling costs about 20 ms a frame). Fades use colour alpha, not `opacity`.
  - **Every Slint font size embeds the full glyph set**, so a new large size costs a lot of flash: the 96 px volume number cost ~3.5 MB and pushed the image past the old 6 MiB partition (the factory partition is now 12M in `app/partitions.csv`). Prefer an existing size.
  - **Glyphs.** The compiler embeds only ASCII and the characters it can see in `.slint` string literals, for the
    sizes used. `ui/glyphs.slint` lists Latin-1 and Latin Extended-A so accented names render; Sora has no Greek, CJK
    or emoji, which draw as blanks (the answer key is still the exact text). The font family must be a literal.
  - The Waveshare BSP package cannot be used: it depends on LVGL, and the component manager then fails inside
    `esp-idf-sys` with `MissingKconfigError: LV_USE_FREETYPE`, with no place to seed it. `board_display` carries a
    trimmed copy of the BSP code it needs (pins, QSPI init, brightness, touch, speaker).
  - `esp-idf-sys` does not notice changes to the C component, `sdkconfig.defaults`, `partitions.csv` or the Cargo
    metadata; `just board build` cleans it when any of them is newer than the last build. It also ignores
    `CONFIG_PARTITION_TABLE_*`, so `just board flash` passes `partitions.csv` to espflash.
  - `esp-idf-hal` links the legacy I2C driver and the new one aborts at start: `sdkconfig.defaults` sets
    `CONFIG_I2C_SKIP_LEGACY_CONFLICT_CHECK=y`.
  - Internal RAM is the scarce resource. `sdkconfig.defaults` reserves a 64 KB internal pool for the panel's DMA and
    moves mbedTLS and Wi-Fi/lwIP to PSRAM; a `heap:` line every 30 s in the log shows the margin (about 100 KB free
    with Wi-Fi, TLS and the UI up). The panel is pushed in two alternating 16-row strips with the non-blocking
    `bd_draw` and one `bd_wait` per frame (the completion semaphore must be a counting one). The pixel clock is the
    BSP's 40 MHz; 80 MHz measured faster but was never checked by eye.
  - The websocket uses the C `esp_websocket_client` API directly: the Rust wrapper hands over each chunk of a
    fragmented message without its offset and fails on a chunk that splits a UTF-8 character, so large `question`
    messages could not be reassembled. SNTP is started once the network is up (started earlier it waits a long time
    before retrying).
  - **A touch release carries no coordinates** (the controller reports a stale (0, 0) once the finger is up), so
    `ui::touch::TouchTracker` replays the last touched position on release; without it no tap ever registered.
  - **Never `cp -p` a file the build watches** (`app/credentials.env`): the old mtime means Cargo does not rebuild
    and the board keeps the previous values.
  - A new tracked dev-shell attribute means `nix flake update` also moves `nixpkgs-esp-dev` and
    `esp-rs-nix`; the IDF `rev`/`sha256` override in `modules/flake/dev.nix` may need re-hashing.
- **The creature's voice path** (step 1 of 3; spec `docs/superpowers/specs/2026-11-10-cylon-bot-creature-design.md`,
  plan `docs/superpowers/plans/2026-11-10-cylon-bot-creature-voice.md`). Hold the avatar to talk; the reply is
  spoken by a persistent Hermes assistant (DeepSeek) and the avatar shows moods (`listening`, `thinking`,
  `speaking`, `alert`, `offline`, `idle`). **Deployed and flashed; speech is transcribed exactly end to end**: see
  the unverified list at the end of this bullet.
  - **Flow.** board mic --PCM--> bridge --whisper.cpp (STT)--> Hermes (`/v1/runs`, streamed) --sentences--> Piper
    (TTS) --Centurion effect--> board speaker. The effect (`src/voice/cylon.rs`, wrapping Piper in `main.rs`) stretches
    each sentence 1.15x, ring-modulates it at 70 Hz and flanges it; tune its constants by ear with
    `cargo run --example cylon-wav in.wav out.wav`. The persona in `SOUL.md` talks like a Centurion too. Code: `packages/cylon-bot-bridge/src/voice/{speech,backends,pipeline}.rs`
    (sentence splitting, the three HTTP backends, the per-utterance pipeline), `src/config.rs` (env), and the
    reader/writer/voice tasks in `src/board.rs`; on the board `ui/src/audio.rs` (playback queue),
    `app/src/{mic,speaker}.rs` and the mic/speaker API in `app/components/board_display/board_display.c`.
  - **Protocol (`PROTOCOL_VERSION` 5).** Board to bridge: `voice_start`, `voice_end`, `cancel`, `new_session` (each with
    `utterance`). Bridge to board: `creature {mood}`, `transcript`, `reply_text`, `speak_start {utterance,
    sample_rate}`, `speak_end`, and since protocol 4 `reminder` (a due timer or reminder, spoken as its own line) and
    since 5 `session_reset` (fixtures `creature.json` etc. in `tests/fixtures/board/`; `new_session.json` is
    client to bridge, so the `BoardMsg` round-trip test skips it and a separate test round-trips it as `ClientMsg`). Audio is binary
    websocket frames: a 4-byte little-endian utterance id, then 16-bit mono PCM. Uplink is 16 kHz, at most 30 s
    (`MAX_UTTERANCE_BYTES` 960 000); downlink is at `speak_start.sample_rate` (22 050 Hz, Piper's voice) in frames
    of at most 32 KiB (`DOWNLINK_CHUNK_MAX`) because the board drops any frame over 64 KiB. An unknown mood parses
    as `idle`.
  - **Bridge behaviour.** Voice is on only when all four of `BRIDGE_STT_URL`, `BRIDGE_TTS_URL`, `BRIDGE_HERMES_URL`,
    `BRIDGE_HERMES_KEY_FILE` are set; otherwise the bridge greets the board with the `offline` mood (also what a failed backend shows) and approvals are unaffected. With
    them set, an unreadable or empty key file is a startup error. Optional: `BRIDGE_HERMES_SESSION` (default
    `creature`) and `BRIDGE_REPLY_TIMEOUT_SECS` (default 60). `speak_end` follows `speak_start`, best effort: the
    bridge gives it up after a 5 s `CONTROL_WAIT` if the board stops reading. The uplink
    is bounded (256 KiB of queued audio, 64 control messages; excess is dropped and logged as `voice: uplink dropped
    N frames`, at most one line per second, counts only; one websocket message is capped at 128 KiB) and `on_client` never blocks the reader, so a slow backend cannot stall approvals or pings. The
    bridge synthesizes faster than real time, so `speak_end` and the `idle` mood arrive before the speaker has
    finished; the firmware holds the idle mood back while audio drains (`idle_deferred` in the controller). Replies
    go only to the socket that spoke. At most 10 utterances a minute **per websocket connection**: a second socket
    or a reconnect gets a fresh budget, and a bridge-wide limiter is not implemented, so a leaked device token can
    open many sockets. A refused `voice_start` (no backends, or over the limit) is answered again on that
    utterance's `voice_end` (or `cancel`) with the refused mood (`offline` or `idle`), since the board shows
    thinking from its release; the firmware also refuses to start a hold while the creature is `offline`. Logs carry lengths and timings only, never
    speech or reply text: `voice: utt=<id> bytes=<n> stt_ms=.. first_delta_ms=.. first_audio_ms=.. total_ms=..`,
    plus one `voice: utt=<id> stage=<stt|brain|tts> error=<unavailable|timeout|rejected>` line per backend
    failure (`journalctl -u cylon-bot`).
  - **Services** (`modules/hosts/galactica/services/cylon-bot-voice.nix`, all loopback, no firewall change):
    `whisper-server` (whisper.cpp, `ggml-base.en`, port 18081, 8 threads), `piper-server` (Piper
    `en_US-lessac-medium`, 18082), `hermes-agent` (the `hermes-agent` flake input's NixOS module, 18642). All three
    run at Nice 10 and CPU/IO weight 20 with a `MemoryMax` (2G, 1G, 2G) so voice cannot starve the media stack; no
    `CPUQuota`. `cylon-bot` is ordered after and `wants` them, never requires: approvals work with them down.
    whisper and piper come from `pkgs.unstable` (stable's piper has no `/synthesize`); Piper's HTTP server has no
    executable in nixpkgs, so `piperHttp` seds the entry point in `.piper-wrapped`, which a nixpkgs update can
    break. The model and voice are `fetchurl`s with pinned hashes.
  - **Secrets.** `hermes-api-key` (new, `galactica.yaml`): the bridge reads it as a credential (`hermes-key`) and
    Hermes gets it as `API_SERVER_KEY`. The DeepSeek key is reused from `hermes-env`, **only through a generated
    env file** (`ExecStartPre` greps `DEEPSEEK_API_KEY` out of the credential into a 0700 runtime dir), because
    `hermes-env` also holds `TELEGRAM_BOT_TOKEN`, and giving that to this Hermes would enable a Telegram platform
    with its default toolsets.
  - **Hermes traps (measured in the research gates).** The creature has Hermes' core tools:
    `platform_toolsets = { api_server = ["hermes-api-server"]; cron = ["hermes-cron"]; }`. Set both: a job created
    through the API's cron endpoint runs with the cron toolsets, not the API's. Set them explicitly, too: the module
    deep-merges `settings` into the config.yaml already on disk, so a key left out keeps its old value. After any
    bump of the `hermes-agent` input (`nix flake update` moves it) check `GET /v1/toolsets` still lists what you
    expect (MCP toolsets are not listed there; see "Creature tools"). Run continuity is the `session_id` **body** field of
    `/v1/runs`; `X-Hermes-Session-Id` works only on `/v1/chat/completions`. There is one gateway per host, and
    galactica's older container (`services/hermes.nix`) is `enable = false` since 2026-10-25 for a Brotli CVE in
    pages the agent browses: do not re-enable it expecting it to be the creature. The persona is
    `services/_creature/SOUL.md`, installed as `SOUL.md` in Hermes's home.
  - **Firmware traps.** The microphone is an ES7210 (I2C 0x40 on the shared bus with the touch and codec, data in
    GPIO 10); MIC1 and MIC2 are both selected and averaged in software, and the 36 dB gain is set after the
    codec opens (open re-applies the stored 0 dB). The ES8311 speaker and the ES7210 share one I2S clock, so
    capture, playback and the chimes are strictly sequential behind a mutex in `board_display.c`, and a rate change
    (16 kHz capture and chime, 22 050 Hz reply) reopens the channel. **MCLK is GPIO 16** (the 1.75C BSP
    `waveshare/esp32_s3_touch_amoled_1_75c`, its Arduino `pin_config.h` and the schematic agree); 42 is the
    non-C 1.75 board's pin, and on it the ES7210 still ACKs, logs "Unmuted" and streams pure zeros (whisper hears
    `[BLANK_AUDIO]`), while the speaker keeps working. The rest of `board_display.c`'s pin map came from the
    non-C BSP too (LCD reset 39 and touch reset 40, against 1 and 2 in the 1.75C BSP) and works as it is.
    **The uplink is sent from its own thread** (`mic-up` in `app/src/mic.rs`): a websocket write measured
    230-340 ms, the I2S DMA buffer holds about 90 ms, and sending from the capture loop dropped up to half the
    audio, which whisper turned into garbled text. Each capture logs `signal: min max rms zeros max_send_ms`
    (levels only). At 24 dB speech peaked near -35 dBFS over a floor near -80 dBFS and short phrases were misheard;
    at 36 dB it measures RMS 250-330 with peaks near -20 dBFS. The codec also clicks as it powers up (one chunk at
    up to 7576 RMS), so the first 200 ms after open are read and dropped (`POWER_ON_CHUNKS`).
    The microphone opens on touch-down on the avatar (`Capture::preroll`, a 1 s ring that sends nothing) and the
    ring goes out first once the hold is accepted, so the 450 ms before recognition is kept; a tap discards it
    without waiting (`abandon`). Not while the creature speaks: the speaker holds the clock until the hold stops it.
    A long press (450 ms, within 20 px) is only a hold if the app accepts it: `controller.hold_started` returning true leads to `TouchTracker::accept_hold`; otherwise the
    lift still clicks, so a slow tap on Allow is never swallowed. The playback queue holds 1 MiB and drops the
    excess.
  - **Verified on the board (2026-11-10):** live samples on both mics (L/R correlation 0.88), the gain, I2S rate
    switching between capture and the spoken reply, an audible reply, and exact transcripts end to end.
    **Still unverified:** which MIC channel is which, the heap margin during a hold (78 KB internal free just
    after one), a tap stopping speech within 1 s, chime pitch after a reply, reassembly of 32 KiB frames, and volume. The target is
    a median of 5 s from release to first spoken word. Check them with `just board monitor`.
- **Creature tools** (spec `docs/superpowers/specs/2026-11-10-cylon-bot-creature-capabilities-design.md`; implemented
  2026-11-10, board acceptance pending). Hermes keeps its core toolsets (`3abd1c01`: web, terminal, files, memory) and
  gains one MCP server, the bridge's `cylon-bot` under `mcp_servers` in its settings: timers, weather, and Home
  Assistant's own tools for the house, which the bridge proxies. **Hermes never holds the HA token:** it has a
  terminal, so with the token a prompt injection could curl HA's REST API and call any service (`lock.unlock`,
  Alarmo); HA has no per-entity permissions, and Assist exposure limits only the Assist and MCP APIs. The token is in
  the bridge's DynamicUser credentials alone.
  - **Bridge endpoint.** `127.0.0.1:8591` (`BRIDGE_MCP_LISTEN`), JSON-RPC over HTTP, bearer token
    `cylon-bot-mcp-token` (`BRIDGE_MCP_TOKEN_FILE`); its own results are capped at 3000 bytes. Tools: `set_timer`,
    `list_timers`, `cancel_timer`, and, only when both `BRIDGE_HA_URL` and `BRIDGE_HA_TOKEN_FILE` are set,
    `weather_forecast` (HA `weather.get_forecasts` for `weather.forecast_home`) plus HA's MCP tools, proxied
    (`src/mcp/ha.rs`): the bridge does `initialize` and `tools/list` against HA's `/api/mcp` lazily, caches the list
    (an unreachable HA leaves only the local tools and is asked again on the next list), lists HA's tools with their
    own names, descriptions and schemas minus `HassCancelAllTimers`, and forwards their calls. Proxied results are
    capped at 16 KiB (`UPSTREAM_TEXT_MAX`; `GetLiveContext` measured 7.6 KB). An HA failure answers the tool error
    "Home Assistant is unavailable right now.", never a JSON-RPC error, which would make Hermes drop the server. Code:
    `packages/cylon-bot-bridge/src/mcp/{mod,timers,weather,ha}.rs` and `src/timers.rs`.
  - **Timers.** Persisted in `/var/lib/cylon-bot/timers.json` (`StateDirectory`): at most 20, at most 30 days
    ahead, in America/Toronto; a time in the spring-forward gap is refused and a fall-back overlap takes the earlier
    instant. When one is due the bridge itself speaks "Reminder. <label>." through Piper, with no Hermes call, and sends
    `reminder {id,label,due}`. Its speech uses a bridge-owned utterance id >= 0x8000_0000 and waits while the creature is
    busy (hold, refused hold, reply) and until the board has played the audio already sent (the bridge sends faster than
    real time, so it keeps `audio_until` per socket). With no board connected it waits and is delivered on connect up
    to 60 minutes late; after that the scheduler drops it and logs `timer: dropped id=<id> late_s=<n>`. Only a socket
    that heard a frame from its board (a pong counts) within two pings plus 10 s claims one, because behind
    Cloudflare a socket whose board vanished stays open for minutes; a timer it passes over is announced again within
    60 s. A reminder is removed from the file before it is sent, so a socket that dies at that moment loses it. **Why not Hermes cron:** `api_server` is a
    non-push origin, so cron output never reaches the board. The board shows a reminder on the reply card, sticky until
    tapped, and returns home from the list or detail; a tap cancels the bridge's utterance id.
  - **Hermes wiring.** The header token is a `${CYLON_BOT_MCP_TOKEN}` placeholder that Hermes interpolates from
    its env file (the `ExecStartPre` writer), never in the store. Hermes used to reach HA's MCP server directly, and the
    module's merge into `config.yaml` cannot delete keys, so `mcp_servers.homeassistant.enabled = false` switches the
    stale entry off until that file is cleaned by hand. MCP toolsets are enabled
    automatically next to `hermes-api-server`; naming one in `platform_toolsets` would turn that list into an
    allowlist. **`GET /v1/toolsets` does not list MCP toolsets.** After a `hermes-agent` bump check
    `/var/lib/hermes-creature/.hermes/logs/agent.log` for `MCP server 'cylon-bot' (HTTP): registered N tool(s)`, N
    including HA's tools. Hermes lists a server's tools when it connects, so if HA was down at that moment the
    creature lacks HA's tools until `hermes-agent` restarts (the bridge cannot announce a changed list). A
    server that is down at start is retried and re-probed every 300 s. `tools.tool_search.enabled = "off"`: tool search
    defers every MCP tool behind a search round trip, and measured, the creature then used curl for the weather and
    needed 6 model calls for a house question; off costs about 5,900 prompt tokens a turn, mostly cached.
  - **Home Assistant.** `mcp_server` is in `extraComponents` and the integration was added in the UI. The token belongs
    to a non-admin `creature` user (`hermes-creature-ha-token` in `galactica.yaml`, read only by the bridge). What the creature can control is HA's Assist exposure list, and HA's default (expose new entities)
    exposed climate, sensors, binary sensors, 2 lights, todo and 11 switches; the `switch` domain is being bulk
    unexposed because it holds the Eufy camera "Enabled" switches and the water heater. **Never expose locks,
    Alarmo, cameras or their switches, or the heat pump master switch.** HA's tools are HassTurnOn/Off,
    HassLightSet, HassClimateSetTemperature, HassBroadcast, the list tools, GetDateTime and GetLiveContext (current
    state only, no forecast; hence `weather_forecast`). `HassCancelAllTimers` is excluded (`EXCLUDED` in `ha.rs`) because
    it cancels HA's own timers.
  - **Risk.** Page text from Hermes' own `web_extract` reaches an agent that can change exposed devices. If that
    proves too loose, the fallback is an Allow/Deny board card for state-changing home calls. `3abd1c01` already gave
    the same agent a terminal on galactica, a larger blast radius that is outside this work.
  - **Deploy order:** galactica (the bridge) before flashing the board. An old board ignores `reminder`; a new board
    against an old bridge never sees one.
- **The command arcs** (spec `docs/superpowers/specs/2026-11-10-cylon-bot-commands-design.md`, plan
  `docs/superpowers/plans/2026-11-10-cylon-bot-commands.md`). A swipe down from the top 60 px of home opens four
  arcs in the top third of the rim, VOL / LINK / POWER / PURGE (29 degrees each; the ring's inner radius drops to 150 while they are open);
  swipes that start lower keep changing volume. Swipe up or right, a tap on the avatar, 10 s without touch, or a
  question closes them; taps on the labels work. **Volume page:** 24 ticks, - / + go through the same path as the swipe
  (stored in NVS, preview chime), and taps on it do not cancel speech. **Link page:** RSSI bars (lit at -55, -67, -75,
  -85 dBm), SSID, IP, bridge, voice and uptime, read on the board with `esp_wifi_sta_get_ap_info` and the `WIFI_STA_DEF`
  netif every 2 s. **Purge page:** hold 1.5 s (36-tick ring); inert while the bridge is unlinked or a purge is pending
  (`PURGING`), and a voice hold ends the wait. It sends `new_session`; the bridge sets Hermes' session id to
  `<base>-<unix secs>`, saved atomically in `$STATE_DIRECTORY/hermes-session` (a saved file wins over a changed
  `BRIDGE_HERMES_SESSION`; delete it to go back), always acks `session_reset`, and speaks "Memory purged. By your
  command." through the reminder line queue, so it is never interleaved with a reply (after a failed synthesis it
  sends idle instead). A purge counts toward the 10 utterances a minute. Only the conversation is cleared, not
  Hermes' long-term memory. Against an older bridge the board falls back to idle after 10 s. **Not yet checked on
  the board:** the IP byte order, the readings, and the cost of the Wi-Fi read on the UI thread. **Deploy order:**
  galactica (the bridge) before flashing; volume and link work against any bridge.
- **Battery.** An AXP2101 power chip at I2C 0x34 on the shared bus (chip id 0x4A; register map from XPowersLib,
  as Waveshare's examples use it; its interrupt goes through the IO expander, so it is polled). `bd_battery_read` in
  `board_display.c` switches on battery detection, the voltage reading and the fuel gauge on first use and changes
  nothing else, charging settings included; a chip that does not answer is probed once and never again. The UI loop
  reads it every 30 s (`battery::REFRESH`), every 2 s while the power page is open, and logs `battery: present usb
  charging percent mv`. The **power page** (POWER on the command menu, `PowerPage` in `ui/ui/link.slint`, built like the
  link page) shows a four-cell icon (one cell per started quarter, `battery::cells`) with a bolt while charging, the
  charge as a big number, and SOURCE (BATTERY or USB), STATE (DISCHARGING, LOW, CRITICAL, CHARGING, FULL, NOT CHARGING,
  NO BATTERY) and VOLTAGE rows, all from `view::battery_view`. It needs no bridge. On battery at 15% or less home shows a red glyph
  above the avatar (hidden while the volume pill or the menu has that band) and chimes once; at 5% it chimes once
  more; the warnings re-arm at 20% or on USB power (`ui/src/battery.rs`, host-tested). A warning that falls while
  the creature speaks or a hold records gets no chime, since the chime cannot have the clock then; the glyph still
  shows. **Verified on the board (2026-11-10):** the 1.75C has it at 0x34 (only the non-C board's docs said so); full on
  USB it reads `present=1 usb=1 charging=0 percent=100 mv=4183`. **Not yet checked:** the gauge as it drains, and the
  charging bit while it charges.
- **Power** (spec `docs/superpowers/specs/2026-11-11-cylon-bot-power-design.md`, plan
  `docs/superpowers/plans/2026-11-11-cylon-bot-power.md`, findings `docs/superpowers/specs/2026-11-11-cylon-bot-power-findings.md`;
  implemented 2026-11-11, **nothing measured on the board yet**). Three states in `ui/src/power.rs`: Bright (70) for 30 s
  after a touch, a wake event or activity, Dim (8) for 2 min more, then Dark: panel off (`bd_panel_power`, DCS
  0x28/0x10, back on with 0x11, 120 ms, 0x29), nothing drawn, touch polled every 50 ms, still online. **Only wake
  events light a dark panel**: exactly what chimes (a new question or approval, a session going to waiting, a reminder),
  `speak_start`, a battery warning and the link coming back (`Controller::take_wake`). Every other message is activity,
  which keeps a lit panel lit but never lights a dark one, since busy sessions send it every few seconds. The touch that
  lights a dark panel is dropped up to its lift (`touch::WakeGate`), so it cannot answer the question that woke it. On
  battery only, after 10 min Dark with no question waiting (`current_ask` while the link is up) and no audio playing or recording, the board
  deep-sleeps (`sleep::deep_sleep`: websocket close frame, Wi-Fi off, amp off, ext1 any-low on GPIO 11 touch INT and
  GPIO 0 BOOT); a failed battery read counts as USB. It refuses (and retries every 5 s) while a wake pin is already low, since an any-low wake would fire at once, and keeps the RTC peripheral domain on so the wake pins' pull-ups work. Waking is a reboot (`wake: touch|boot|reset|other`, with `after N s asleep` for an ext1 wake, in the log);
  the RTC keeps the time, so it should not wait for SNTP. While it sleeps the bridge treats it as unplugged: questions go
  to the terminal, reminders wait up to 60 minutes. `CONFIG_PM_ENABLE` scales the CPU 80-240 MHz with tickless idle;
  `sleep::Awake` holds full speed and no-light-sleep in every state but Dark (capture, playback and drawing only happen
  lit). Wi-Fi is `WIFI_PS_MIN_MODEM`, not max (latency on answers and voice). Automatic light sleep is
  `sleep::LIGHT_SLEEP`, **false until the gate in the findings file passes**. Unverified: whether the CST9217 asserts
  its interrupt in deep sleep (GPIO 11 wake), all drain numbers, and the eye sweep's smoothness with the paced loop.
- **Debugging a board you cannot see.** Render the screens with `just board preview`, or write a host test: the `ui`
  tests render the real scene headlessly and send real pointer events at real coordinates. The bridge URL, NTP
  server and a DNS override are `CB_URL`, `CB_NTP`, `CB_DNS` lines in `app/credentials.env` (that is how the
  bad-certificate and blocked-NTP cases were tested). The board always validates the server certificate and does not
  connect until its clock is set.
- **The two sides share fixtures.** `packages/cylon-bot-bridge/tests/fixtures/board/*.json` is the wire format:
  the bridge's `tests/wire.rs` pins its output to them and the `cylon-bot-proto` tests parse every one of them.
  Change the protocol in the proto crate, the fixtures and both test files together.

### PIA exit slots (galactica)

`constellation.piaExits.slots` (2) Tailscale exit nodes on galactica, each a PIA WireGuard
tunnel in a VPN-Confinement namespace `piax<n>` plus a userspace tailscaled. The country is
chosen in Home Assistant: `select.pia_exit_<n>` ("PIA exit <n>"). Status entities are
`sensor.pia_exit_<n>_{state,ip,country,node}`, `binary_sensor.pia_exit_<n>_working` and
`sensor.pia_exits`. They are shown in the "VPN exits" section of the UI-managed Home
dashboard's Home view (a picker and a status card per slot; the dashboard lives in
`/var/lib/hass/.storage/lovelace.dashboard_home`, not in nix, so a new slot needs its cards
added there by hand). Module `modules/hosts/galactica/services/pia-exits.nix`, Rust in
`packages/pia/src/exits/`; spec `docs/superpowers/specs/2026-11-16-pia-exit-nodes-design.md`,
plan `docs/superpowers/plans/2026-11-16-pia-exit-nodes.md`.

- **Control.** `pia-exits.service` on `127.0.0.1:8592` (`GET /status`, `POST /slots/<n>`
  `{"option": "<label>"}`) is what HA talks to. The choice is a region file,
  `/var/lib/pia-exits/slot-<n>`; each slot's units hang off `pia-exit-<n>.target`, which
  nothing else starts. If the service is down, slots keep running and HA shows the entities
  unavailable.
- **`state`:** `off` (no region), `starting` (region set or changed under 2 minutes ago and
  not yet up), `up`, `degraded` (namespace active but a check fails, or the last egress
  lookup failed so "working" is unproven), `down` (a country is set but `piax<n>.service`, the tunnel, is not active).
- **A device follows its slot, not a country.** Clients remember the node ID, and the node
  is renamed `pia-<region id>` on each change, so a phone set to the slot moves countries
  with it. Do not rename slot nodes by hand in the admin console: a manual name wins and the
  automatic rename stops.
- **Cost.** Every slot that is not Off is one PIA connection, and the account cap is
  1 Transmission plus the slots. Changing `slots` adds or removes units; a removed slot
  leaves an offline node in the admin console to delete by hand.
- **Tailnet ACL** needs `autoApprovers.exitNode: ["tag:service"]` (done; the ACL lives
  outside this repo). "Approved" is `0.0.0.0/0` in the slot's `Self.AllowedIPs`, since
  `PrimaryRoutes` is null for exit routes.
- **Measured 2026-11-16** (raider as client; blackbird was offline): egress BR from slot 1
  on `br-so`; `tailscale ping pia-br-so` is direct via the PIA server's address (~295 ms),
  not DERP; MagicDNS is answered and the resolver seen outside is PIA's, but plain UDP/53 to
  other resolvers (a device hard-coding 8.8.8.8) is dropped inside the namespace by
  VPN-Confinement's `dns-fw` chain, so such devices cannot resolve over a slot (DoH/DoT are
  unaffected). Kill switch: stopping `piax1.service` made client traffic time out, never
  leak, and the per-slot watchdog restarted the namespace within ~30 s, so a stopped slot
  heals itself. A country switch (BR, US New York, BR) moved the client in ~40 s each with
  its exit-node setting untouched.
- **Debugging.** On galactica: `curl -s 127.0.0.1:8592/status | jq`;
  `tailscale --socket=/run/tailscale-piax<n>/tailscaled.sock status`;
  `journalctl -u pia-exits -u pia-connect-x<n> -u tailscale-piax<n>-up`.

### Galactica dashboard (dradis)

`https://galactica.bat-boa.ts.net/` (tailnet only, no login) shows problems first, then pools
and disks, system load, every service, activity, backups and jobs. Rust and Svelte in
`packages/dradis`, module `modules/hosts/galactica/services/dradis.nix`. Glance at
`home.arsfeld.one` stays; both take titles, categories and icons from `_service-catalog.nix`.

- **Services appear by themselves**, generated from the gateway and container options. A
  service whose unit has another name needs an entry in `unitNames`.
- **The rules for a problem** are `packages/dradis/src/problems.rs`; a source that cannot be
  read is itself a problem, so "All clear" is never a blind spot. Services on raider only
  show as offline.
- **Root readings** (podman, btrfs, `backup-status`, the VPN counters) come from the
  `dradis-collect-fast` and `dradis-collect-backups` timers through `/run/dradis`; the web
  daemon is unprivileged.
- **The vhost refuses non-tailnet addresses**, because galactica's firewall is off and Caddy
  listens on the LAN.
- `cd packages/dradis/ui && VITE_MOCK=1 npm run dev` shows it with sample data;
  `curl 127.0.0.1:8593/api/snapshot | jq .problems` on galactica shows what it sees.

### Games (galactica)

`https://games.arsfeld.one` is an installable homepage for browser games made as Claude
artifacts (Rillwork, Huefall, Wishfall) or for it (Tidebloom, an idle coral reef; Lodestar, a star-placing logic puzzle, folder and save key `catchwork`; Sunholm, an island town builder; Hairpin, grip racing; Westbound, an arcade race round the world after the setting sun; Tilewright, number pictures in glazed tiles; Cloverleaf, drawing roads for a growing city; Trestle, building bridges and driving over them; Branchline, building a railway and making it pay; Stillhour, an isometric role-playing game; Wildbell, a 3D adventure about befriending 150 creatures; Pokébell, a copy of Wildbell with Pokémon assets; Moonhare, a 3D platformer on little planets; Cotton Candy Unicorn, catching clouds for small children, folder `unicorn`, drawings made by `tools/unicorn-art.cjs`; Nintendo DS, a browser emulator running ds-anywhere's melonDS WASM core with ROMs kept on the device; Gen1Recomp, a LÖVE desktop remake of the Game Boy and Game Boy Color Pokémon games; Pokémon Emerald, its decompilation compiled to WebAssembly and played with no emulator).
**Anyone can play**; signing in (Authelia, through `/login`) is optional and keeps progress on
the server. Package `packages/games`, module
`modules/hosts/galactica/services/games.nix`. Games are copied in unchanged under `library/`;
`web/sync.js`, injected into each page, mirrors the game's one localStorage key to
`/var/lib/games/<login>/<game>.json`, so progress follows the login across browsers. A guest's
save stays in their browser and joins the account when they sign in (`settleSave` in
`web/games.js`). The server trusts `Remote-User`, so the vhost strips `Remote-*` from every
request before asking Authelia: keep that first. Writes carry a revision, and a save made
elsewhere in between is merged by the game's rule in
`web/games.js`. The homepage puts recently played games on top (`playedAt`), across browsers for
whoever is signed in. It has two views, a list with a
one-line description of each game and a launcher of icons (`web/art/<game>-icon.webp`); each browser remembers its choice.
How to add or update a game is at the top of `packages/games/package.nix`.
**Slow screens:** `web/pace.js`, in every page, tells the 3D games how sharp to draw, and gives up pixels and shadow detail only where
frames come late (Alex's Teclast T50 Plus, a Mali-G57, starts there). A new 3D game must use it (`Pace.dpr`, `on`, `tick`; the list is at
its top) instead of reading `devicePixelRatio`. How each game ran is in `/var/lib/games/.pace.jsonl` on galactica: frame times in ms (`p50`,
`p95`), `script` ms a frame, pixel ratio and graphics chip, never who played. `script` well under `p50` means the graphics chip is the slow part.
Rillwork's look (every level a page of an inventor's notebook) is `library/rillwork/notebook.js`; its rules and levels are in its `index.html`.
Lodestar's puzzles (`library/catchwork/js/puzzles.js`) are generated and each has exactly one
answer; `js/logic.js` holds the solver, so check any new puzzle with `Logic` before adding it.
Sunholm's rules (`library/sunholm/js/sim.js`) run without a page, so balance changes can be tried
from Node; an island's shape comes from its seed, so changing `world.js` breaks towns already built.
Westbound (`library/westbound/`) is wholly original, so keep other racers' names, cars and tunes out of it. Races are `js/data.js`, each road grown from its seed by `js/track.js`,
so changing that file changes every road; rules (`js/sim.js`) run without a page and `js/bot.js` drives them, so balance can be measured from Node. The look of each place is `js/places.js`, tunes
`js/songs.js`. Saves go by place and race number and by car id, so only add at the end and never rename a car.
Hairpin's circuits (`library/hairpin/js/tracks.js`) are rings of corners from which the road, scenery,
rivals' line and star times are all worked out; saves are keyed by event number, so never reorder them.
How fast its rivals are, and what a result pays, is `js/rules.js`; with `js/sim.js` it runs from Node, so balance can be measured.

Tilewright's pictures (`library/tilewright/js/pictures.js`) are text, one letter a square, where a capital is
a square to fill. `test_tilewright.mjs` fails if one needs guessing; saves go by position, so never reorder them.
Cloverleaf's rules (`library/cloverleaf/js/sim.js`) run without a page, and `js/bot.js` plays them, so balance
can be measured from Node. A city's land is worked out from `js/cities.js` and a save holds tile numbers, so changing a city's
shape breaks games under way there, and Marlow Bend's also breaks the title screen (`js/demo.js`, two saved cities).
Trestle's rules (`library/trestle/js/sim.js`) run without a page. Star goals and hints (`js/plans.js`) are found by
`packages/games/tools/trestle-solve.mjs`: re-run it for any crossing you change (`node tools/trestle-solve.mjs 17`), and for
all of them after changing the physics. Saves go by position in `js/levels.js`, so never reorder the crossings.
Wishfall (`library/wishfall/`) has five boards to a world. A new world needs an entry in `SKIES` and `COMPANIONS`, five
`LEVELS` (`js/levels.js`), five `FIGURES`, and one each in `TONES` and `HOME` (`js/art.js`), `PAINT` and `SKY_CALL` (`js/gl.js`),
`THEMES` (`js/audio.js`) and `BG` (`js/ui.js`), all in the same order, plus the board count in `web/games.js`. Saves go by position, so only
add at the end; the daily board's pool grows on a fixed future date (`dailyLevel`), so a board already played never changes.
Branchline's rules (`library/branchline/js/sim.js`, routes in `js/rail.js`) run without a page, and `js/bot.js` plays them, so balance can
be measured from Node. Regions, prices and engines are `js/data.js`. The player lays the track and stations (Build mode in `js/main.js`); the
map owns track, and a line only joins two stations and finds its own way over it. Signals are worked out from the track (`signals()` in `js/sim.js`), one train to a block,
so more junctions mean more waiting; a link is single or double track (`n.two`, drawn by `arm()` in `js/view.js`), and single track has no signals: one train has all of it up to the next station or double stretch, and `space()` caps a line's trains so they never lock up. Short gaps and missing curves are laid for the player (`hook`, `ease`). Nobody manages roads: `js/roads.js` works out every street, road, level crossing and house round the track after each change, and `js/cars.js` drives on them. How many trains a line runs is capped (`room()`: stations' sizes, length and track), so carrying more comes from bigger stations, newer engines or passing places (`more()`), and a line buys a train only if the forecast says it pays (`worthIt()`). A line has any number of stops (`l.stops`, one `l.legs` entry between neighbours). Upgrading a station always works: `js/grow.js` moves the track and houses in its way. Track over other track needs 4 levels between them (`rail.find`); a plan that runs into other track offers a bridge (`crossing()` in `js/main.js`, `sim.hop`). A plan that climbs offers a tunnel with its price and the days it saves (`hill()` there, `sim.bore`); plain plans never dig by themselves. Goals have no deadline, on purpose. In the panels only white raised things can be tapped (`.row` opens, `.row.do` acts and shows its price); facts lie flat under an `h3` (`sec()` in `js/main.js`). One finger pans in Build mode: track is a plan (`mode.way`) until Build is tapped, and track to remove is marked first. A save holds tiles and place numbers, and the land is worked out from
the region, so changing a region's `land` or `places`, or `js/land.js`, breaks railways there and the title's (`js/demo.js`, a saved one).
Stillhour's story is `library/stillhour/js/story.js` (`STEPS` drives the goals; a save holds the step number, so only
add steps at the end), places `js/maps.js`, numbers `js/data.js`; the battle rules (`js/fight.js`) run without a page.
Wildbell (`library/wildbell/`) is wholly original: its 150 kith, people, tunes and region are its own, so keep other games' names and designs out of it.
Kith, moves and items are `js/data.js`, where they live `js/wild.js`, trainers and talk `js/cast.js`, story scenes `js/scenes.js`, tunes `js/songs.js`; battles
(`js/battle.js`) run without a page. Their bodies are sculpted from `js/looks.js`, and the songbook's pictures are baked from them: after changing one run
`node tools/wildbell-icons.cjs`. The land is `js/region.js`, baked into `world/*.bin`: after changing it run `node tools/wildbell-bake.mjs`, both from `packages/games`. Saves go by
kith id, trainer id and flag name, so never rename one. An `Actor` is thenable, so never `await` one; await its `ready`.
Pokébell (`library/pokebell/`) is Wildbell reborn in Kanto: the same engine, bell story and sculpted looks, but its 150 creatures are Kanto's, Bulbasaur to Mewtwo, and its land is Gen 1 Kanto — Pallet, Viridian, Pewter, Cerulean, Vermilion, Celadon, Lavender, Fuchsia, Saffron and Cinnabar, the numbered routes, Mt. Moon, Rock Tunnel, Victory Road, Seafoam Islands, Cerulean Cave, Safari Zone, Silph Co., Power Plant and the Indigo Plateau, with all eight Gym Leaders (Brock, Misty, Lt. Surge, Erika, Koga, Sabrina, Blaine and Giovanni). Its land is `js/region.js`, baked into `world/*.bin` by `tools/pokebell-bake.mjs`; its Pokémon data is `js/data.js`, people and Gym Leaders `js/cast.js`, story `js/scenes.js`. Their names, types (`ELEMENTS` relabelled Normal to Poison over the same eleven buckets), base stats, evolutions, Pokédex text, Pokémon move names and Poké Ball/Berry/Potion items are in `js/data.js`; the songbook pictures and homepage art are built from PokeAPI official artwork by `tools/pokebell-art.py` (needs Pillow). Its 3D bodies are Wildbell's sculpted looks reassigned to the Pokémon each matches in type and shape, so `js/looks.js` keys are Pokémon ids. Its people are not: `js/figure.js` draws them as anime figures (rings of points, hair in clumps, eyes from `folkTex` in `js/look.js`, two flat tones and an ink outline near the camera); keep them original designs. Kanto opens in story order: `js/gates.js` says which flag opens each road, cave and Gym, bars the roads, and caps wild levels at the next Gym Leader's; `test_pokebell.mjs` walks the map step by step and fails if a place opens early or a goal can't be reached. Keep Pokémon's names and designs out of Wildbell itself.
Moonhare (`library/moonhare/`) is wholly original too, so keep other games' names, characters and levels out of it. Its rules (`js/sim.js`, `js/hero.js`) run without a
page, and `js/bot.js` plays them: `test_moonhare.mjs` fails if a level can't be won or its swift bell can't be reached. Levels are `js/levels/*.js`, their swift times
`js/levels/pars.js`, tunes `js/songs.js`. Models are sculpted in `tools/moonhare/` and baked into `models.bin`. Saves go by level id, so never rename one.
Cotton Candy Unicorn is for a small child: nothing to read, no way to lose. Its prizes and friends are `items` and `pals` in
`tools/unicorn-art.cjs`; a save names them (`have`, `wear`, `friends`), so never rename one.
The DS emulator (`library/nds/`) lists the shared `.nds` ROMs in `/var/lib/games/roms` on galactica (copied there on
the host, not from nix; served at `/api/nds/roms` and `/nds/roms/<name>`), still allows a local ROM or optional BIOS
from the visitor's device, and keeps one `.sav` per game code per user in `nds.v1` (gzipped when possible). Fast resume
saves gzipped melonDS savestates every 20 s and on pause/stop/leave: per login and game in IndexedDB, plus on the server
at `/api/nds/state/<code>` (`/var/lib/games/<login>/.nds-resume/`); "Start fresh" clears one. `vendor/` holds the
ds-anywhere melonDS WASM core (GPL-3.0), rebuilt from source with savestate bindings; its README lists the source commit
and `vendor/patches/` the changes. The core reserves 1 GiB of WebAssembly memory, so it is a desktop-class browser feature.

Gen1Recomp (`packages/games/gen1recomp/`, see its README) is built from the upstream source, not vendored. Its launcher is
proprietary, so `package.nix` deletes it from the fetched source before that reaches the public cache: keep that when updating.
Shared `.gb`/`.gbc` cartridges in `/var/lib/games/roms` on galactica are listed with their SHA-1 at
`/api/gen1recomp/roms` and served at `/gen1recomp/roms/<name>`; the launcher offers any that match a
supported USA revision. Players can still add their own cartridge file, which stays in their browser
(IndexedDB) and never reaches the server; only saves do.
**Never put a cartridge file, or anything extracted from one, in this repo or the nix store.**
Pokémon Emerald (`library/emerald/`) is pokeemerald-wasm: the pret/pokeemerald decompilation compiled
straight to WebAssembly, with no ROM or emulator; `packages/pokeemerald` builds it from the pinned source
(no upstream license, and it embeds Emerald's game data; see `library/emerald/README.md`). Its 128 KiB
flash save lives in `emerald.v1` as `{flash, at}` (base64) and merges by the higher save counter;
progress shows badges and play time. The wasm reserves 256 MiB of linear memory. `js/app.js` is the
upstream frontend adapted to the site's single-key save and title screen.

### Codeman (agent dashboard on raider)

`https://codeman.arsfeld.one` starts and shows agent sessions (Claude Code, Antigravity
`agy`, a plain shell, ...) running on raider, each in its own tmux session, from any
browser, including machines off the tailnet. Codeman is upstream's (github.com/Ark0N/Codeman),
packaged as `packages/codeman` and bumped by `just update-packages` (its tags are
`codeman@X.Y.Z`). Spec `docs/superpowers/specs/2026-11-21-codeman-dashboard-design.md`.

```
Cloudflare -> galactica cloudflared -> Caddy + Authelia (one_factor)
  -> raider.bat-boa.ts.net:8443 (tailscale serve --tcp) -> Codeman 127.0.0.1:8594 -> tmux -L codeman
```

- **It is a public shell with no permission prompts.** Claude sessions run with Codeman's
  default `--dangerously-skip-permissions`, as arosenfeld, in your real checkouts and
  credentials. In a browser you log in to Authelia only. Codeman's own login (`admin` /
  `CODEMAN_PASSWORD`, `codeman-env` in `raider.yaml`) is still on, because any tailnet
  peer reaches :8443 directly, past Authelia; galactica's Caddy sends it on the public
  path from `codeman-caddy-env` in `galactica.yaml` (`CODEMAN_BASIC_AUTH`, base64 of
  `admin:<password>`). **Change the two secrets together**, then run
  `systemctl --user restart codeman` on raider yourself: the unit text does not change
  with the secret, and sops-nix cannot restart user units. A mismatch shows up as a
  browser login prompt behind Authelia, and every client reaches Codeman from 127.0.0.1,
  so its 10-failure lockout (15 min) locks out everyone at once.
- **The password is kept out of agent sessions** by a one-line patch in
  `packages/codeman/package.nix` (upstream passes the server's whole environment to tmux).
  So `codeman agent` run inside a session gets 401 unless given the password.
- **Codeman stays on loopback.** raider's firewall is off, so any other bind is on the LAN,
  and Codeman's hook endpoints skip its login only for loopback clients that also present
  the hook secret.
- **The tailnet hop is `tailscale serve --tcp`, not `--http`.** An HTTP serve handler routes
  on Host and answers 404 for anything but raider's own names, and the gateway cannot
  rewrite Host. `codeman.arsfeld.one` is in `CODEMAN_ALLOWED_HOSTS`; `*.ts.net` is trusted
  by Codeman already.
- **Sessions survive a restart of the unit, not a reboot.** `systemctl --user restart codeman`
  (and any deploy that changes it) keeps the tmux server because the unit has
  `KillMode=process`; without it the restart killed every session. A reboot of raider ends them.
- The unit's PATH starts with `~/.nix-profile/bin`, where home-manager puts `claude` and
  `agy`; there is no `/etc/profiles/per-user/arosenfeld` on raider.
- **The tmux server outlives the unit, so it keeps what it started with.** Panes take
  their environment from the server, and a Codeman bump can bring a newer tmux than the
  one still running. After changing the unit's PATH or environment, or a tmux upgrade that
  breaks listing sessions, run `tmux -L codeman kill-server` (this ends every session) or
  reboot.
- Debugging: `systemctl --user status codeman`, `journalctl --user -u codeman`,
  `tmux -L codeman ls`, `tailscale serve status`; on galactica the vhost is
  `codeman.arsfeld.one` in Caddy.

### T3 Code (agent sessions on raider and galactica)

One T3 Code server per host, each covering every project folder on it. raider's
(`modules/hosts/raider/t3code.nix`) is on the tailnet and public behind Authelia at
`t3code.arsfeld.one`. galactica's (`modules/hosts/galactica/services/t3code-server.nix`) is
**tailnet only**, `https://galactica.bat-boa.ts.net:3773`; keep it that way, since a session
there is a shell with passwordless sudo. It is a system unit (`systemctl status t3code`)
capped at 8 GB for the server and all its agents, so restarting it ends running agents. Pair a
device with `t3code-pair --label <name>` on the host. Agents use the login in `~/.claude`.

### Testing Changes
```bash
nix build .#nixosConfigurations.<hostname>.config.system.build.toplevel
```

**A new file or directory is invisible to `nix build` until it is `git add`ed.** Flakes see
only tracked files, so a build that fails with `No such file or directory` or `attribute
missing` for something plainly sitting on disk is almost always this. `git add -N <path>`
is enough to make it visible without committing. It bit twice in one afternoon during the
k3s work; expect it whenever a change introduces a new directory rather than editing an
existing file.

### Secret Management

```bash
nix develop -c sops secrets/sops/<hostname>.yaml    # Create/edit host secrets
nix develop -c sops --decrypt secrets/sops/basestar.yaml  # View decrypted
nix develop -c sops updatekeys -y secrets/sops/<file>.yaml  # Rewrap after a recipient change
nix develop -c sops rotate -i secrets/sops/<file>.yaml      # New data key (after removing a recipient)
```

**Every recipient is a post-quantum hybrid age key** (ML-KEM-768 + X25519, `age1pq1…`),
since 2026-12-05. This repo is public, so its ciphertext can be stored now and decrypted
the day X25519 falls, and a file is only as strong as its weakest recipient: never add a
classic `age1…` recipient. Your key is the `AGE-SECRET-KEY-PQ-1` line in
`~/.config/sops/age/keys.txt` on raider, and it is the **only** recipient of
`infra.yaml`, `apt.yaml` and `cylon-link-hostkey.yaml`: lose it and those are gone.
Each host's key is `/var/lib/sops-nix/key-pq.txt`, minted on first activation by
`modules/base/sops.nix` (hybrid keys cannot be derived from the ed25519 host key, so
ssh-to-age no longer applies); the module explains how to add a host. Hosts that were
offline at the switch (blackbird, raspi3, r2s, octopi, cylon-link, router) are
recipients of nothing until re-added: deploy once, add the recipient, `updatekeys`,
deploy again. `updatekeys` alone keeps the old data key, which git history still holds
wrapped to the removed recipient, so follow a removal with `sops rotate -i`.

Configured via `.sops.yaml`. sops-nix is part of the `base` feature, so every host has it. Use standard `sops.secrets` options. Common/shared secrets: `config.constellation.sops.commonSopsFile`.

### Infrastructure (OpenTofu via terranix)

The Oracle Cloud tenancy behind basestar and the three in-use Cloudflare DNS
zones (`arsfeld.dev`, `arsfeld.one`, `rosenfeld.one`) are managed as code under
`infra/`, written as terranix Nix modules rather than HCL. 52 resources are
under management: 46 `cloudflare_dns_record` plus 6 Oracle resources (VCN,
internet gateway, default route table, default security list, subnet,
instance).

```bash
just tf plan      # anything tofu accepts: plan, apply, state list, ...
just tf apply
```

`just tf` rebuilds `config.tf.json` from `.#infra-config`, links it into the
gitignored `infra/.work`, decrypts `secrets/sops/infra.yaml` into the
environment, and runs an OpenTofu resolved from `.#tofu` — never from PATH,
because the ambient `tofu` carries no provider mirror and would fetch
providers from the registry instead.

For running `tofu` or `oci` directly instead of through `just tf` — ad-hoc
`state list`, `oci compute instance get`, and the like — use `nix develop
.#infra`. Both tools live in that shell rather than `devShells.default`
because CI enters the default shell on every host it builds and never
touches either one; keeping them out saves it roughly 1.2 GiB of closure it
would otherwise pull for nothing.

Things worth knowing before touching it:

- **Everything here was imported, not created.** The `import` blocks are kept
  after adoption rather than deleted: they are the record of which real
  object each resource adopted, and they make rebuilding lost state an apply
  rather than an archaeology exercise.
- **The VCN's route table and security list are its implicit defaults, not
  independent objects.** Oracle creates a default route table, security
  list, and DHCP options set alongside every VCN and doesn't support
  destroying them separately from it, so they're adopted as
  `oci_core_default_route_table` and `oci_core_default_security_list`,
  addressed by `manage_default_resource_id` rather than `vcn_id`. The
  generic `oci_core_route_table`/`oci_core_security_list` types model a
  create/destroy lifecycle Oracle doesn't support for these — use the
  `default_*` types only for the one object Oracle created automatically; a
  *second* route table or security list on this VCN would need the generic
  types instead.
- **`ingress_security_rules` is a set, not a list, as far as the provider is
  concerned.** A duplicate rule in the Nix produces zero diff — `tofu plan`
  reports `No changes.` whether the file declares 25 rules or 26. This isn't
  theoretical: the live list once genuinely held a duplicate
  `51821-51830/udp` rule (both real, both transcribed faithfully from
  discovery), an unrelated apply collapsed the pair to one on Oracle's side,
  and `infra/oci/network.nix` kept asserting a rule count that no longer
  matched reality until someone counted rules by hand and noticed. **A clean
  plan is not proof the rule count in the file matches the rule count on the
  wire** — this is the single least obvious trap in the whole system. If a
  rule count matters, count it directly against `oci network security-list
  get`, don't infer it from `tofu plan`.
- **The instance, VCN, and subnet carry `prevent_destroy`.** A plan that
  would delete basestar fails to generate. `just tf plan -destroy` erroring
  out naming `prevent_destroy` is the expected behaviour, not a bug.
- **The instance ignores `source_details`.** basestar was infected onto a
  stock Oracle image years ago; Oracle retires image OCIDs on its own
  schedule, and an unguarded configuration would read that retirement as
  "replace the machine".
- **basestar's public IP, `168.138.71.109`, is ephemeral, not reserved.**
  There's no `oci_core_public_ip` resource anywhere in `infra/` — the VNIC
  just carries the address via `assign_public_ip`. This one address is the
  content of five managed A records across all three zones — the `arsfeld.dev`
  apex (proxied), plus `niks3.arsfeld.dev`, `seed.arsfeld.dev`,
  `mail.arsfeld.one` and the `rosenfeld.one` apex (all grey-cloud). Losing it
  breaks CI's cache push, the seed node and mail routing for both domains at
  once.

  Two things about that are easy to get backwards (both checked against
  Oracle's documentation):

  - **Stop/start does not change it.** Oracle: "When you stop an instance, its
    ephemeral public IPs remain assigned to the instance." The address is lost
    when the *instance* goes away — termination, or a VNIC delete/recreate —
    not on a reboot or a stop. The `prevent_destroy` guard on the instance is
    therefore already the main mitigation.
  - **Reserving cannot keep this address.** Oracle: "After you create a given
    public IP object, you can't change which type it is" — an ephemeral public
    IP cannot be converted to a reserved one with the same value. Reserving
    means allocating a *new* address, unassigning the ephemeral, assigning the
    reserved one, and updating all five A records: a planned cutover with four
    unproxied records to propagate, not a free hardening step. That is why it
    was left undone, and the reason is the cutover cost, not oversight.
- **`oci_core_default_dhcp_options` exists on the VCN but is deliberately
  left unmanaged.** Its OCID is recorded in a comment in
  `infra/oci/network.nix` for whoever eventually adopts it.
- **Nothing here is zone-authoritative.** The config declares 46 individual
  `cloudflare_dns_record` resources, not a resource type that owns the zone
  as a whole, so OpenTofu only ever touches records present in its config or
  state — it cannot see, let alone delete, a record created out-of-band (say,
  by adding a tunnel hostname in the Zero Trust dashboard). The real hazards
  run the other way: the zone files silently stop being a complete picture
  of the zone, and if a dashboard change touches a name that *is* managed,
  the next apply reverts it. Add new hostnames to
  `infra/dns/arsfeld-one.nix` instead, or import them afterwards.
- **Committing to `infra/` stages a real infrastructure change for whoever
  next runs `just tf apply` — not necessarily you.** This already happened
  once: a concurrent session committed a new UDP ingress rule (iroh relay
  discovery) to `network.nix`, and a later, unrelated task's apply picked it
  up and pushed it live with no apply record of its own beyond that task's.
  There's no review gate between a commit landing and an apply picking it
  up — read what a plan actually names before applying it, not just its
  summary line.
- **State lives in the R2 bucket `tfstate`**, with locking via conditional
  PUT. Never add an R2 lifecycle rule to it — R2 has no object versioning
  (Cloudflare's S3-compatibility table lists `GetBucketVersioning` as
  unimplemented), so a deleted or corrupted state object has no earlier
  version to fall back to. The actual recovery path is the one this design
  already built: the retained `import` blocks make state lost outright
  rebuildable with a plan and an apply, not an archaeology exercise.
- **`secrets/sops/infra.yaml` has only the user key as a recipient.** No host
  reads it; OpenTofu runs from a workstation.
- Provider versions come from nixpkgs, not from `required_providers`. There
  is deliberately no version constraint in the Nix — the plugin mirror is
  the pin.
- **The `_N` suffixes on sibling records (same name, multiple values, e.g.
  `mx_arsfeld_one_1`/`_2`) are frozen ordinals from an ASCII sort of
  `content` at import time, not indices to keep in sync.** Inserting a new
  record that would sort earlier does not renumber the existing ones —
  doing that by hand would change resource addresses, which OpenTofu reads
  as destroy-and-create. Give a newly added sibling the next unused number
  regardless of where it would sort.

### Available Hosts
- **galactica** - Main server: media services, databases, backups. Hosts internal services on `*.arsfeld.one` via cloudflared tunnel (wildcard ingress)
- **basestar** - Public-facing server (BSG Cylon Basestar): hosts services on `*.arsfeld.dev` (blog, plausible, planka, siyuan), and the fleet's only k3s cluster
- **raider** - Desktop workstation: Pantheon, gaming, development
- **router** - Home router: gets the `base` features every host has and imports `podman`; the rest of its configuration lives in `modules/hosts/router/`
- **r2s** - ARM-based router (NanoPi R2S)
- **raspi3** - Raspberry Pi 3
- **blackbird** - ASUS ROG Zephyrus G14 laptop (BSG Blackbird — custom stealth ship)
- **pegasus** - Secondary server (BSG Battlestar Pegasus)
- **octopi** - OctoPrint device
- **cylon-link** - Valve Steam Link (armv7l, 512 MB): always-on helper. Cross-compiled on raider, excluded from CI, boots through Valve's firmware and kexec
- **macbook-air**, **macbook-pro** - Macs, nix-darwin (`darwinConfigurations`), not NixOS: see "Macs (nix-darwin)"

### Host Tiers

Hosts are grouped into deployment tiers by the `tier` key of each host's declaration, `modules/hosts/<name>.nix`; `modules/flake/hosts.nix` collects them into the `tiers` flake output:

- **tier1** - `galactica`, `basestar`, `raider`. Always on, should always be deployed. Deploy the whole tier with `just deploy @tier1`.

To add or change a tier, set `tier` in the host's `modules/hosts/<name>.nix`; the `@tier` selectors in the justfile and the README table follow from it. The CI build matrix (`.github/workflows/build.yml`) is derived from the `ciMatrix` flake output (every host except those declared with `ci = false`, with auto-detected platform) — it is not tier-gated.

For hardware specs (CPU, RAM, disks), see [HARDWARE.md](HARDWARE.md).

### cylon-link (Valve Steam Link)

A 2015 Steam Link running NixOS: one Cortex-A9 core, 512 MB of RAM, a
29 GB USB stick. Design: `docs/superpowers/specs/2026-09-16-cylon-link-design.md`.

**It is cross-compiled on raider and never built by CI.** `nixpkgs.buildPlatform`
is x86_64, so every derivation is an x86_64 job: `just deploy cylon-link` works
unchanged, and `ci = false` in `modules/hosts/cylon-link.nix` keeps it out of
`ciMatrix`. nixpkgs caches nothing for armv7l, so a nixpkgs bump rebuilds its
closure on raider; the kernel alone took 21 minutes there. A native build on
basestar is possible but was abandoned after 86 minutes without finishing the
toolchain. The device itself has `max-jobs = 0`. Evaluating its toplevel builds that
cross toolchain (import-from-derivation), so even `nix eval` on it is a long build, and
`nix flake check`, which evaluates every host plus the `cylon-link-config` check, should
not be run locally. CI's `checks.yml` builds the `cylon-link-config` check, but skips
evaluating this host because it is not x86_64.

**Its kernel is `multi_v7_defconfig` plus an explicit list, and nothing else
exists.** `autoModules = false` keeps the build short, so an option the
defconfig does not set is not a module waiting to be loaded; it was never
built. The symptom is `modprobe: FATAL: Module X not found`. That cost two
rounds during bring-up. The Berlin reset controller (`reset-berlin`) is a
module the USB PHY defers on, and the initrd did not carry it, so the stick
never appeared and the first boot hung silently before mounting root. And the
defconfig has no netfilter and no TUN at all, so neither tailscaled nor the
nftables firewall could start. Both are now in `modules/hosts/cylon-link/hardware.nix`.
Anything new in the fleet that needs kernel support (a netfilter expression, a
tunnel type) has to be added to that `structuredExtraConfig` list too. One known
gap: without `NF_CONNTRACK_MARK`, tailscaled shows a health warning about
connmark rules, which matter only for exit nodes and subnet routes.

**There is no reboot.** The mainline kernel cannot restart this SoC. `just deploy`
is fine, but a kernel or initrd change needs `just boot cylon-link` (or a deploy)
and a power cycle, and `just reboot cylon-link` hangs the box until someone does
that. Until then the old kernel keeps loading its modules from `/run/booted-system`,
so a switch with a new kernel is safe.

**How it boots.** Valve's signed bootloader only loads its own Linux 3.8.13,
but that firmware runs `steamlink/factory_test/run.sh` from a USB stick at
power-on, from `CYLON_BOOT` (p1, ext3) mounted at `/mnt/disk`. That script
picks a staged generation and kexecs into nixpkgs' kernel, using a prebuilt
`kexec_load.ko` and a static musl `kexec`. NixOS binaries cannot run there:
nixpkgs' glibc needs Linux >= 3.10. NixOS lives on `CYLON_ROOT` (p2) and mounts
p1 at `/boot/steamlink`. `boot.loader.external` stages every switch as
`nixos/new`, and `cylon-link-boot-ok.service` promotes it to `nixos/good` once
Tailscale is up. Keep `run.sh` POSIX sh with no externals beyond `sync`, `insmod`
and `fts-set`; `checks.x86_64-linux.cylon-link-boot` tests it. A power cycle
reaches the network in about 90 seconds. The first boot of a flashed stick takes
about 3.5 minutes, because it grows `CYLON_ROOT` and registers the store before
networking starts, and `ext4lazyinit` keeps the stick busy for a while after.

**When a generation fails.** Each entry is tried once. A new generation that
never reaches Tailscale costs one extra power cycle and the box comes back on
`good`. If `good` fails too, or there is no `good` yet, the stock firmware stays
up with SSH (`root`, Valve's default password `steamlink123`, not yet changed)
and the stick mounted at `/mnt/disk`. `touch /boot/steamlink/steamlink/rescue`
from NixOS forces that on the next power cycle. Delete the file to go back.
Nothing is visible while it fails: there is no video under the mainline kernel
and no serial console without opening the case. The fastest diagnosis is to
move the stick to raider. `dumpe2fs -h` on `CYLON_ROOT` shows its mount count
and last mount point, which tell you whether the initrd ever got as far as
mounting root, and a `tried-*` marker on `CYLON_BOOT` shows that `run.sh`
reached kexec. Its timestamp is 1970, because the firmware has no clock at that
point.

**Tailscale works differently on this host.**
- **Login is by hand.** The shared `tailscale-key` is the OAuth client `tsnsrv`
  uses to mint `tag:service` nodes, so it cannot log in a host. After a reflash,
  run `tailscale up --hostname=cylon-link --advertise-tags=tag:server` over LAN
  SSH and approve the URL. `tag:server` is what every host carries and what the
  ACL keys on.
- **Tailscale SSH is off.** Port 22 on `tailscale0` is OpenSSH (with raider's
  key). On this one core, tailscaled's SSH server drops the exit status of fast
  commands on multiplexed connections: 6 of 20 over `ControlMaster=auto`, against
  0 of 20 on galactica. nixos-rebuild multiplexes, and it reads a lost status in
  its `test -f …/nixos-version` check as "your NixOS configuration path seems to
  be missing essential files". That message is therefore not about the store.
- **tailscaled runs in nftables mode** (`TS_DEBUG_FIREWALL_MODE`). Its default,
  iptables, is nixpkgs' nf_tables-backed iptables, whose `MARK` and `MASQUERADE`
  targets need xtables modules this kernel does not build.

**Reinstall or recover** with `just flash-cylon-link /dev/disk/by-id/usb-…` from
raider. It erases the stick. The SSH host key comes from
`secrets/sops/cylon-link-hostkey.yaml`, so the host keeps its SSH identity. It
does not keep a sops identity: sops recipients are post-quantum keys minted on
the host (see "Secret Management"), and cylon-link is currently a recipient of
nothing, so its `common.yaml` secrets fail to decrypt until it is re-added.
Tailscale sees a new node: log it in as above and delete the old one in the
admin console.

### Macs (nix-darwin)

`macbook-air` (M1) and `macbook-pro` (M2 Pro) are `configurations.darwin.<name>` in
`modules/hosts/macbook-*.nix`, turned into `darwinConfigurations` by
`modules/flake/darwin.nix`. Everything they share is the `flake.modules.darwin.mac` feature
in `modules/darwin/`: Homebrew taps, brews, casks and App Store apps, `system.defaults`
taken from the Air, Touch ID sudo, fish. home-manager runs `home/home.nix` through the same
`homeManagerModulesFor` the NixOS hosts use, plus `macHomeModule` (`modules/flake/lib.nix`).
The standalone `legacyPackages.<system>.homeConfigurations.arosenfeld` still evaluates, but
nothing switches it any more.

- **They run Determinate Nix**, through `inputs.determinate.darwinModules.default`, which
  sets `nix.enable = false`: nix-darwin must never manage `/etc/nix/nix.conf` there.
- **Switch on the Mac itself:** `sudo darwin-rebuild switch --refresh --flake github:arsfeld/nixos#<name>`
  (push first; without `--refresh` Nix may reuse a cached copy of the repo for up to an hour). A launchd daemon (`modules/darwin/auto-update.nix`) does the same every
  Sunday 10:00 and logs to `/var/log/darwin-auto-update.log`. They are in neither `ciMatrix`
  nor `just deploy`; raider can evaluate them (`nix eval
  .#darwinConfigurations.<name>.system.drvPath`) but not build them.
- **`homebrew.onActivation.cleanup = "none"`**: the lists add, never remove. Keep it that way: `"uninstall"`
  also runs `mas uninstall` on every App Store app missing from `masApps`, which moved Xcode to the Trash
  on the Pro. An app already
  installed outside brew makes its cask fail with "already an App at"; adopt it once with
  `brew install --cask --adopt <cask>`. `masApps` needs an App Store sign-in first.
- Bootstrap a new Mac: install Determinate Nix, move the installer's comment-only
  `/etc/nix/nix.custom.conf` to `nix.custom.conf.before-nix-darwin` (Determinate's darwin
  module owns that file and activation aborts on it), then
  `sudo nix run github:nix-darwin/nix-darwin/nix-darwin-26.11#darwin-rebuild -- switch --refresh --flake github:arsfeld/nixos#<name>`, then
  `chsh -s /run/current-system/sw/bin/fish`.

## Architecture Overview

### Flake Structure

`flake.nix` hands `modules/` to **import-tree**, and the flake is assembled with
**flake-parts** from what it loads. The flake plumbing lives in `modules/flake/`:
- **`lib.nix`** - Core utilities: `mkLinuxSystem`, overlays, `baseModules`, `homeManagerModules`. Loads `packages/<name>/package.nix` with `lib.packagesFromDirectoryRecursive` (the nixpkgs by-name layout; other files in a package directory are ignored).
- **`hosts.nix`** - Declares the `configurations.nixos` option and turns each entry into `nixosConfigurations.<name>`; also emits `hosts`, `tiers`, `ciMatrix` and the `unstableHosts`/`lightHosts`/`ciExcludedHosts` lists.
- **`deploy.nix`** - `deployTargets`: each host's system closure, the attribute `just deploy` builds
- **`checks.nix`** - Flake checks (NixOS VM tests, the media guards, the heating policy, cylon-link's boot script and config)
- **`dev.nix`** - Development shells, formatter, git hooks, custom packages
- **`images.nix`** - System image generators (SD cards, kexec, installer ISO)
- **`infra.nix`** - `infra-config` (terranix) and the pinned `tofu`
- **`systems.nix`** - Supported systems; imports flake-parts' `flake.modules` option
- **`nixos-modules.nix`** - Exports the features as `nixosModules`, for discovery only

A host is `configurations.nixos.<name>`, with five keys: `module` (its NixOS
configuration), `nixpkgs` (`"stable"` or `"unstable"`, which also picks the matching
home-manager), `homeManager` (whether it gets home-manager and `home/home.nix`), `tier`
(for `just deploy @<tier>`) and `ci` (membership of `ciMatrix`).

### Module Auto-Discovery

Every `.nix` file under `modules/` is a flake-parts module, loaded by import-tree, except
paths containing `/_` (helpers, tests, raw data, a whole `_dir/`). Code **more than one
host uses** is a feature, `flake.modules.nixos.<feature>`, and a host turns it on by
importing it in its declaration (`module.imports = [features.podman …]`, with
`features = config.flake.modules.nixos` bound from the flake-parts `config`). Several
files may contribute to one feature (`media`, `base`); each contribution carries a `key`,
`"modules/<path without .nix>"`, so the module system de-duplicates it. `base` is added
to every host by `mkLinuxSystem` and is never listed.

**Code only one host uses lives with that host, in `modules/hosts/<host>/`, and being
there is what turns it on** — each file is a flake-parts module defining
`configurations.nixos.<host>.module`, so adding a file is enough and there is no `imports`
list to edit. The host's declaration (tier, nixpkgs, features) is `modules/hosts/<host>.nix`
beside that directory. No `enable` flag unless the host genuinely toggles it (pegasus's
`media-sync` and galactica's `vpn-exit-nodes` do; both are configured with `enable =
false`). Options that carry values keep their `constellation.*` names even when the module
is host-local (`constellation.k3s.domains`, `constellation.pia.consumers`, …). A shared
module must never read a host-local option: it would fail to evaluate on every other host.
When a module gains its second user, move it out of the host's directory into
`modules/<feature>.nix` as `flake.modules.nixos.<feature>`, and import it from both hosts.

### Packages from nixpkgs-unstable

Take them from `pkgs.unstable` — an overlay in `modules/flake/lib.nix` that
instantiates nixpkgs-unstable once per package set, inheriting the host's
nixpkgs config. Never `import inputs.nixpkgs*` inside a module, host file or
Home Manager config: each such import is another full nixpkgs evaluation per
host, carries its own idea of `allowUnfree`, and never sees our overlays.

### Features (`flake.modules.nixos.*`)

Opt-in modules that hosts compose by importing them; `nix eval --json .#nixosModules
--apply builtins.attrNames` lists them.

| Feature | Files | Purpose |
|---------|-------|---------|
| `base` | `modules/base/` | On every host: Nix flakes, caches, SSH, Tailscale, Avahi (`common.nix`); users, SSH keys, sudo (`users.nix`); sops-nix (`sops.nix`); outgoing mail (`email.nix`, read by `systemd-email-notify.nix`); cloudflared, caddy-security |
| `media` | `modules/media/` | `media.services`, its lowering targets, the gateway and `media.config` |
| `podman` | `modules/podman.nix` | Container runtime |
| `tsnsrv` | `modules/tsnsrv.nix` | Tailscale service nodes |
| `backrest` | `modules/backup/backrest.nix` | restic backups via Backrest; imports `backup-notify` and `backup-status` |
| `backup-notify` / `backup-status` | `modules/backup/` | Backup notification and status helpers, imported by `backrest` and used by galactica's `rustic` |
| `backup-summary` | `modules/backup/backup-summary.nix` | Weekly fleet backup summary |
| `netdata-client` | `modules/netdata-client.nix` | Netdata agent |
| `forgejo-runner` | `modules/forgejo-runner.nix` | Forgejo Actions runner |
| `gradient-worker` | `modules/gradient-worker.nix` | Gradient CI worker; the server is galactica's `services/gradient.nix` (gradient.arsfeld.one), remote workers are listed in `modules/_gradient.nix` |
| `virtualization` | `modules/virtualization.nix` | KVM/libvirt |
| `development` | `modules/development.nix` | Dev tools (Docker, Node, Python, Go, Rust, …) |
| `desktop` | `modules/desktop/desktop.nix` | Desktop environment (`variant` selects GNOME etc.); imports `pantheon-dock` (the dock with folder stacks, zoom and sharp icons, from the `extras` branch of the arsfeld/elementary-dock fork, pinned as `packages/elementary-dock-extras`; plus an AppCenter patch), `pantheon-gala` (Gala with a patch that keeps busy X11 games focusable), `pantheon-gamemode`, `pantheon-control-center` (one Wingpanel popover for Wi-Fi, Bluetooth, power mode and other switches, brightness, volume, media and session, like macOS' Control Center; hides elementary's Quick Settings icon; `packages/wingpanel-indicator-control-center`), `pantheon-terminal` (elementary Terminal on libghostty-vt via libghostty-gtk; arsfeld/libghostty-gtk and the `libghostty-gtk` branch of the arsfeld/elementary-terminal fork live in their own repos and are pinned in `packages/`; both forks also publish `.deb`s to the arsfeld/pantheon-extras repo (arsfeld.github.io/pantheon-extras) for elementary OS), `pantheon-tailscale` (Wingpanel Tailscale indicator; grants `--operator=arosenfeld`), `pantheon-power` (power use, sensors, busiest apps and battery health in the battery icon's popover; also a `.deb`; has its own CLAUDE.md), `pantheon-stats` (Stats: processor, memory and network in the top bar, each with the widgets chosen in its app; `packages/pantheon-stats`, also a `.deb`; has its own CLAUDE.md), `pantheon-greeter` (LightDM's greeter, which is both login and lock screen, as a Wayland session that turns the monitor off after 60 s idle; changes show only after a reboot), `pantheon-search` (Spotlight-like launcher with clipboard history on Super+Space and Super+V, in place of the Applications menu; `packages/pantheon-search`, also a `.deb`; has its own CLAUDE.md) and `pantheon-paper` (PaperWM-style scrolling tiling, a Gala plugin from arsfeld/pantheon-paper, with a Wingpanel indicator and a Tiling page in System Settings; see "Pantheon tiling") |
| `gaming` | `modules/gaming.nix` | Gaming environment |
| `check-stock` | `modules/check-stock.nix` | Stock availability monitor |
| `tmpfs` | `modules/tmpfs.nix` | `/tmp` on tmpfs (50% of RAM); hosts with 16 GB+ only. First activation is safest as `just boot` + reboot, since mounting over a live `/tmp` hides its sockets |
| `blocky` | `modules/blocky.nix` | Blocky DNS (no host imports it) |

Host-local modules (see the rule above), under `modules/hosts/`: galactica —
`backup/rustic.nix`, and under `services/` `pia`, `opencloud`, `home-assistant`,
`tablet-sync`, `vpn-exit-nodes`, `immich-pixel-sync/`, `immich-screenshots/` (archives alex's screenshots, and photos taken as notes, such as labels, documents and whiteboards, told by their CLIP embedding, in Immich; runs before each hourly `immich-pixel-sync`), `plab/` (plab is a Rust daemon in `packages/plab`, with its Svelte app in `packages/plab/ui`; daily auto-tagging embeds scene sprites on a Modal endpoint, `just plab::embed-deploy` deploys it, `plab autotag --dry-run` previews a run, and removing a scene's `auto-tagged` tag re-queues it), `media-apps`, `media-automation`,
`media-streaming`, `home-apps`, `network-tools`, `cylon-bot-voice`, `pia-exits`, `mailflow` (+ `_mailflow/setup.py`, which configures MailFlow through its API: webmail.arsfeld.one; mail.arsfeld.one is basestar's mail record), `dradis` (the host dashboard, see above), `mailflow-ui` (our own Svelte UI over MailFlow's API, `packages/mailflow-ui`, served by Caddy at webmail.arsfeld.one/next/ on MailFlow's origin so it shares its session; `VITE_MOCK=1 npm run dev` previews it on sample data, `scripts/shots.mjs` screenshots it); basestar — `k3s.nix`, `sites/`, `tailscale-exit-node.nix`;
raider — `docker.nix`, `project-vms.nix`, `codeman.nix`; pegasus — `media-sync.nix`.

### Media Configuration Variables (`modules/media/config.nix`)

Shared variables consumed by media services via `config.media.config`:
- `configDir` = `/var/data` - Service config/data directory
- `storageDir` = `/mnt/storage` - Large media files (**galactica host only**, not available on basestar)
- `dataDir` = `/mnt/storage` - Primary data directory
- `puid`/`pgid` = `5000` - UID/GID for all media services
- `user`/`group` = `"media"` - Service user
- `domain` = `"arsfeld.one"` - Primary domain
- `tsDomain` = `"bat-boa.ts.net"` - Tailscale domain

### Service and Network Architecture

#### `media.services.<name>` is the only way to declare a service
All service declarations on galactica/basestar go through the `media.services.<name>` option defined in `modules/media/services.nix`. It lowers into `media.containers.<name>` for containers (which auto-populates `media.gateway.services.<name>`) and/or `media.gateway.services.<name>` for native/gateway-only services. `media.gateway.services` and `media.containers` are lowering targets, and writing either by hand fails evaluation: an assertion in `modules/media/services.nix` rejects a definition from any file outside `modules/media/` and names the file. `checks.x86_64-linux.media-lower-layers-guarded` proves the assertion still fires. Reading them (glance, auth, pegasus, `podman.nix`) is fine. `virtualisation.oci-containers.containers` is **not** guarded. Writing it directly still bypasses the standardized PUID/PGID/TZ env, the auto-tmpfiles config dir, the gateway entry and image-watching, so don't do it for a new service. Five modules still do, as known exceptions that `media.services` cannot express without changing their units: basestar's `planka`, `siyuan` and `iroh-relay` (own `*.arsfeld.dev` vhosts; iroh-relay needs host networking) and galactica's `isponsorblock` and `vpn-exit-nodes` (both disabled). `modules/tsnsrv.nix` writes it for its sidecars, which is legitimate.

```nix
{config, lib, ...}: {
  media.services.myapp = {
    port = 8080; # required for containers; optional for gateway-only (auto-assigned)
    image = "ghcr.io/.../myapp"; # defaults to ghcr.io/linuxserver/<name>
    bypassAuth = true; # skip Authelia
    tailscaleExposed = true; # creates a *.bat-boa.ts.net node via tsnsrv
    cors = true; # enable CORS
    funnel = true; # public via Tailscale Funnel
    insecureTls = true; # backend has self-signed cert
    host = "192.168.15.1"; # gateway-host override (e.g. VPN namespace IP)
    container = {
      # omit for gateway-only services
      exposePort = 38080; # host port (defaults to nameToPort <name>)
      mediaVolumes = true; # mount /media + /files
      configDir = "/config"; # default; set null to skip the auto config-dir mount
      cmd = ["worker" "run"]; # container command
      devices = ["/dev/dri:/dev/dri"];
      network = "ai"; # podman network
      environment = {FOO = "bar";};
      environmentFiles = [config.sops.secrets.foo.path];
      volumes = ["/host:/container"];
      extraOptions = ["--add-host=host.containers.internal:host-gateway"];
      hardening.caps = ["DAC_OVERRIDE"]; # added back after --cap-drop=ALL (here: root writing a media-owned config dir); default: s6 set for linuxserver images, none otherwise
      # hardening.enable = false;    # opt out, with a comment saying why
    };
    watchImage = true; # poll registry & restart on new image
    database.postgres = true; # provision + auto-wire a local postgres db/role (trust auth)
  };
}
```

Set `database.postgres = true` (or `database.postgres = {name = "otherdb";}`) to auto-provision a local PostgreSQL database + role for the service, reachable from the container over the podman bridge with passwordless trust auth. It adds the db/role, the `pg_hba` trust line, systemd ordering after `postgresql.service`, and injects `DATABASE_URL`/`PG*` into the container env — no sops secret, `ALTER USER`, or manual `pg_hba` needed. MySQL/MariaDB auto-provisioning is not yet supported (services needing it keep their manual setup).

Every `media.services` container runs with `--cap-drop=ALL`, `--security-opt=no-new-privileges` and only the capabilities in `container.hardening.caps`: linuxserver images default to `CHOWN DAC_OVERRIDE FOWNER SETUID SETGID KILL` (s6 starts as root and drops to PUID/PGID; `media.config.linuxserverCaps` holds that list, so extend it with `++` rather than restating it), everything else to none. Privileged containers are skipped. The containers that write `virtualisation.oci-containers` directly are not hardened: basestar's `planka`, `siyuan` and `iroh-relay`, and galactica's `isponsorblock` and `vpn-exit-nodes` (both disabled). A new image that fails to start with `Operation not permitted` needs its caps listed. The commoner failure is quieter: a non-linuxserver image that runs as root over its media-owned (5000) config dir hits `Permission denied`/EACCES or "attempt to write a readonly database" and needs `DAC_OVERRIDE` (usually with `FOWNER`). It may stay up and only fail writes, so check `podman logs`, not just HTTP. A binary with file capabilities fails exec under `no-new-privileges` unless that cap is listed (filebrowser). Design: `docs/superpowers/specs/2026-10-25-container-hardening-design.md`.

The `media.services` settings (`bypassAuth`, `cors`, `funnel`, `insecureTls`) are forwarded to `media.gateway.services.<name>.settings`. `tailscaleExposed` and `host` are caller-only and don't have container equivalents.

For containers without a gateway entry (e.g. headscale-ui, qdrant), set `container.extraOptions = ["--publish=HOST:CONTAINER"]` and leave `port = null`. `media.services` then registers the container without auto-creating a gateway service.

#### Container Module (`modules/media/containers.nix`)
Backs `media.containers.*`. Auto-creates the matching `media.gateway.services.<name>` entry when `listenPort != null`, mounts `${configDir}/<name>:<container.configDir>`, sets PUID/PGID/TZ from `media.config`, and wires image-watching when `watchImage = true`.

**Volume path rules:**
- Use `${vars.storageDir}` for media, `${vars.configDir}` for config

#### Gateway (`modules/media/gateway.nix`)
Caddy reverse proxy consuming service definitions. Generates TLS configs, error pages, tsnsrv integration.

#### DNS & Routing
- `*.arsfeld.one` — internal services hosted on **galactica**, routed via Cloudflare → galactica's cloudflared tunnel (wildcard ingress)
- `*.arsfeld.dev` — public services hosted on **basestar** (blog, plausible, planka, siyuan). Explicit vhosts win; anything unclaimed falls through the wildcard vhost into k3s (see "Kubernetes (k3s on basestar)"), so a hostname served by an Ingress needs no entry here
- `*.bat-boa.ts.net` — Tailscale-only access (or public via Funnel)

### Remote Builders
`basestar` (aarch64-linux) serves as remote builder. When in `nix develop`, aarch64 packages build on basestar automatically via `nix-builders.conf`.

### Directory Structure
- `modules/` - Every file a flake-parts module, loaded by import-tree (paths with `/_` excepted)
  - `flake/` - Flake plumbing (lib, hosts, deploy, checks, dev, images, infra, systems, nixos-modules)
  - `hosts/` - Per-machine configs: `<host>.nix` declares the host, `<host>/` holds its configuration
  - `base/` - The feature every host gets
  - `media/` - Media stack (config, gateway, containers, services)
  - `backup/`, `desktop/`, `*.nix` - The other features
- `packages/` - Custom Nix derivations, one `<name>/package.nix` each (auto-loaded)
- `home/` - Home Manager config (`home.nix` for user `arosenfeld`)
- `secrets/` - Encrypted secrets (`sops/*.yaml` managed by sops-nix)
- `just/` - Justfile submodules (blog, secrets, docs, k8s, eufy, pantheon, board, plab)

## Host & Container Conventions

These are standing preferences — follow them, and push back rather than violate them:

- **No per-app firewall rules.** Never add `networking.firewall.interfaces.<x>.allowedTCPPorts` or per-service allow rules in service modules. Hosts rely on the host firewall's base allowlist (`22/80/443`) plus the upstream OCI/cloud firewall for external access. `media.services` is the contract for a service — keep firewall plumbing out of service files.
- **Container → host services:** trust the container bridge once at the host level (`networking.firewall.trustedInterfaces = ["podman0"]`), not individual ports. Containers reach host services via `host.containers.internal` (podman).
- **Keep fail2ban.** Don't disable the host firewall to work around container networking — fail2ban depends on it. Find another way.
- **No host networking for containers.** Don't use `--network=host` (the existing `planka.nix` usage is a mistake, not a pattern to copy). Do not add it to a new service. These already use it and are not a pattern to copy either: Plex and Stash (galactica and pegasus), mydia and FlareSolverr (pegasus), and basestar's `iroh-relay`, whose QUIC address discovery has to see real client addresses. mydia on galactica (`media-apps.nix`) uses it deliberately: its remote access (iroh) needs the host's IPv6, UPnP/PCP and a single NAT for direct connections, and its built-in VPN runs in its own network namespace inside the container, so it never touches host networking.
- **Prefer the system PostgreSQL** with a dedicated database/role (see `planka.nix`) over a containerized/custom postgres unless absolutely necessary.
- **Container backend is podman** on galactica/pegasus/basestar (basestar migrated from docker 2026-06-27). Rootful (`sudo podman ps`; units `podman-<name>`). Use `config.virtualisation.oci-containers.backend` / `${backend}-<name>` — never hardcode a runtime.
- **Don't over-engineer.** Reach for the simplest thing that works; avoid speculative plumbing.

## Adding New Services

Always declare services with `media.services.<name>` (see "Service and Network Architecture" above). The pattern below applies to both containers and native NixOS services — only the `container` attr differs.

### `*.arsfeld.one` services (on galactica)

1. Create a service file in `modules/hosts/galactica/services/`, defining `configurations.nixos.galactica.module`. There is no `imports` list to edit: import-tree loads it.
2. Define the service with `media.services.<name>`.
3. Galactica's wildcard cloudflared tunnel routes traffic automatically; the gateway entry is created by `media.services`.

### `*.arsfeld.dev` services (on basestar)
1. Create a service file in `modules/hosts/basestar/services/` the same way.
2. Use `media.services.<name>` the same way; basestar uses dedicated Caddy vhosts for `arsfeld.dev` subdomains.

basestar has a second option the other hosts do not: an Ingress in its k3s cluster, which
needs no nix change beyond the manifest itself. That is the cheaper path for an upstream
image at a hostname; `media.services` is still the right one for anything wanting
standardized PUID/PGID, gateway registration or image watching. See "Kubernetes (k3s on
basestar)" for the trade, and note that an Ingress is public by default.

## Commit Message Format

Conventional commits required: `<type>(<scope>): <subject>`

**Types**: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`
**Scopes**: hostname (`raider`, `galactica`, `basestar`), or `secrets`, `modules`, `home`

Never mention Claude in commit messages or author.

## CI/CD (.github/workflows/)

- **build.yml** - Builds every host in `ciMatrix` (all nine) and pushes each closure to niks3 with `--pin <host>` on push to master
- **checks.yml** - Evaluates every x86_64-linux host and builds `checks.x86_64-linux` (including the VM tests) on every push to master and PR; it does not run `nix flake check`, and it gates nothing downstream
- **format.yml** - Checks formatting with alejandra (fails if unformatted, run `just fmt` locally)
- **installer-iso.yml** - Builds the installer ISO, on manual dispatch only
