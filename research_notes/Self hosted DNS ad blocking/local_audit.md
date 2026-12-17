# Local audit: existing DNS building blocks and host constraints (galactica, basestar)

Audit date 2026-12-13, read-only. "Sources" are repo paths (relative to `/home/arosenfeld/Code/nixos`), git commits, or read-only commands run on the live hosts over Tailscale SSH (`ssh -o BatchMode=yes root@<host>.bat-boa.ts.net`) or `nix eval` against the flake at HEAD `b3804180`.

## 1. modules/blocky.nix (feature `flake.modules.nixos.blocky`): what it does, who imports it, does it still evaluate

### Takeaway
A dormant, stale Blocky feature that no host imports. It still evaluates cleanly (blocky 0.37.0) but carries 2023-24 assumptions that are wrong today: a Redis cache on basestar that no longer exists, an `arsfeld.one` mapping to an old LAN IP, and a deprecated `blackLists` key. Treat it as a template to rewrite rather than something to switch on.

### Cited Findings
- Header comment: Blocky with Steven Black's hosts list, a Redis cache "for persistence", custom DNS mappings, Prometheus metrics, and Tailscale `.ts.net` rewrites. — [modules/blocky.nix](file:///home/arosenfeld/Code/nixos/modules/blocky.nix)
- Options: `blocky.enable`, plus `blocky.lanAuthoritative.{enable, upstream (default "127.0.0.1:5353"), zones (default ["lan"])}`, which forwards LAN zones to a local authoritative server such as BIND for DDNS. — [modules/blocky.nix](file:///home/arosenfeld/Code/nixos/modules/blocky.nix)
- When enabled it:
  - declares `media.services.dns = { port = nameToPort "dns"; bypassAuth = true; }`, so the admin/HTTP port goes through the gateway with Authelia skipped;
  - sets `services.blocky.settings`:
    - `upstreams.groups.default = ["1.1.1.2" "1.0.0.2"]` (Cloudflare's malware-filtering resolvers);
    - `ports.http = ":<nameToPort dns>"`, with no `ports.dns`, so Blocky's default port 53 applies;
    - `redis.address = "100.66.38.77:6378"` (basestar's tailnet IP) with `required = false`;
    - `caching.minTime = "5m"` and `caching.prefetching = true`;
    - `customDNS.mapping."arsfeld.one" = mkDefault "192.168.1.5"`;
    - `conditional.rewrite.lan = "bat-boa.ts.net"` and `conditional.mapping."ts.net" = "100.100.100.100"`;
    - `bootstrapDns = "tcp+udp:1.1.1.1"`;
    - `blocking.blackLists.ads = [StevenBlack hosts]` and `clientGroupsBlock.default = ["ads"]`;
    - `queryLog.type = "none"` and Prometheus on `/metrics`;
  - also declares `services.redis.servers.blocky` with `enable = false`. — [modules/blocky.nix](file:///home/arosenfeld/Code/nixos/modules/blocky.nix)
- No host imports it. CLAUDE.md's feature table says "Blocky DNS (no host imports it)", and `modules/hosts/galactica.nix` and `modules/hosts/basestar.nix` list neither `features.blocky` nor any other DNS feature. — [CLAUDE.md](file:///home/arosenfeld/Code/nixos/CLAUDE.md), [modules/hosts/galactica.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica.nix), [modules/hosts/basestar.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/basestar.nix)
- It still evaluates. `galactica.extendModules { modules = [nixosModules.blocky {blocky.enable = true;}]; }` returned:
  - zero failed assertions and zero warnings;
  - `ExecStart = …/blocky-0.37.0/bin/blocky --config …/config.yaml`;
  - a gateway entry `dns` on port 64137 (the `nameToPort "dns"` hash). — `nix eval --impure` at HEAD (command run during this audit)
- Leftovers elsewhere:
  - basestar still has the 2024 lines that used to host the Redis master, commented out: `#services.redis.servers.blocky.bind = "100.66.38.77"; …port = 6378`. — [modules/hosts/basestar/configuration.nix:191-193](file:///home/arosenfeld/Code/nixos/modules/hosts/basestar/configuration.nix)
  - galactica still sets `services.redis.servers.blocky.slaveOf = { ip = "100.66.38.77"; port = 6378; }`, which is inert because that server is never enabled. — [modules/hosts/galactica/services/infra.nix:134-137](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/services/infra.nix)
- Git history of the file. All of these are moves and refactors; none changes behaviour:

  | Commit | Date | Change |
  |---|---|---|
  | `88a129d4` | 2025-03-14 | "[refactor] Remove profiles": the profile became `modules/blocky.nix` with `blocky.enable` |
  | `0f23f9d2` | | refactor |
  | `bb6f6d92` | | "declare gateway-only services through media.services" |
  | `577fc710` | | import-tree |
  | `6485c9e1` | 2026-10-31 | "tsnsrv, media, check-stock and blocky as importable features" |

  — `git log --oneline -- modules/blocky.nix`
- In the verification table of commit `973d6ae9`, the `@blocky` row shows "." (not imported) for every host. — `git show 973d6ae9`

### Inferences
- Several settings are stale, so enabling the module as-is would be wrong:
  - **Redis cache:** basestar's Redis master is commented out, so the cache would just fail to connect. It does not block startup, because `required = false`.
  - **`arsfeld.one` mapping:** `192.168.1.5` is the old router-era LAN address. The LAN is now 192.168.68.0/22 (see Q5).
  - **No DNS port set:** Blocky would try to bind 53 on all addresses, and on galactica that collides with systemd-resolved's stub and aardvark-dns (see Q4).
- `blocking.blackLists` is the pre-0.24 key name; current Blocky uses `denylists`. The router config already uses `denylists`. Whether 0.37 still accepts the old key was not verified (see Gaps).

### Gaps
- Not verified whether Blocky 0.37.0 still accepts `blackLists` or rejects it at runtime. Evaluation passes because `settings` is freeform YAML. Checking needs a test run or the upstream changelog.

## 2. The old router's Blocky setup (modules/hosts/router/services/dns.nix)

### Takeaway
The most complete and most recent DNS configuration in the repo, last really changed in 2025. It ran Blocky on port 53 with four categories of blocklists, rewrote `*.arsfeld.one` to galactica's tailnet IP, and forwarded `bat-boa.ts.net` to MagicDNS. The router has been decommissioned since 2026-11-11, but its code is kept on purpose.

### Cited Findings
- Sets `services.resolved.enable = false` "to free up port 53". — [modules/hosts/router/services/dns.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/router/services/dns.nix)
- Ports and upstreams:
  - `ports.dns = 53` and `ports.http = 4000`;
  - `bootstrapDns` to 9.9.9.9 and 1.1.1.1 by IP;
  - `connectIPVersion = "v4"`;
  - upstreams Quad9 (9.9.9.9) and Cloudflare (1.1.1.1), plain DNS. — same file
- `customDNS`:
  - `customTTL = "1h"` and `filterUnmappedTypes = true`;
  - `router(.lan)` → `.1`, `galactica(.lan)` → `.5`;
  - **`"arsfeld.one"` and `"*.arsfeld.one"` → `100.118.254.136`** (galactica's tailnet IP). — same file
- Conditional forwarding: `bat-boa.ts.net` and `100.in-addr.arpa` → `100.100.100.100` (Tailscale MagicDNS). — same file
- Denylists by group:

  | Group | Lists |
  |---|---|
  | ads | StevenBlack, someonewhocares zero, bigdargon hostsVN |
  | tracking | WindowsSpyBlocker spy, frogeye first-party trackers, neodevhost |
  | telemetry | WindowsSpyBlocker spy, Perflyst android-tracking and AmazonFireTV, easyprivacy, firebog Prigent-Ads |
  | malware | URLhaus hostfile, notrack-malware |

  `clientGroupsBlock.default` turns on all four groups, and Prometheus `/metrics` is enabled. — same file
- systemd ordering: `after = network-online.target nftables.service` plus `ExecStartPre = sleep 5`. — same file
- Related router files:
  - [kea-dhcp.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/router/services/kea-dhcp.nix) is DHCP, and holds galactica's MAC reservation, which galactica's `networking.interfaces.br0.macAddress` comment refers to.
  - `_dnsmasq-dhcp.nix` is a hidden, unused alternative.
  - `_dashboards/parts/dns-panels.json` holds the Grafana DNS panels.
  - `monitoring.nix` and `alerting.nix` reference Blocky metrics. — `grep -rl blocky modules`
- Router status: decommissioned "for now" since 2026-11-11. CI still builds it, nobody deploys it, and its code is not to be deleted. — user memory `project_router_decommissioned.md`

### Inferences
- `100.118.254.136` is still galactica's tailnet IP (confirmed live, Q5), so the `*.arsfeld.one` → tailnet rewrite pattern would carry over unchanged to a new resolver.
- The router's list set and conditional-forwarding block are the closest thing to a ready-made config for galactica or basestar. The only router-specific parts are the `.lan` names and `routerIp`.

### Gaps
- None of the commit messages say why the router itself was retired beyond "for now", so I did not establish whether DNS quality played a part.

## 3. History of past DNS experiments (git log)

### Takeaway
The repo has gone around the ad-blocking DNS loop several times since 2022:
- AdGuard Home on r2s, on "oracle" (today's basestar), on "micro", on raspi3 and on "storage" (today's galactica);
- NextDNS in 2023;
- Blocky with a shared Redis cache across storage and cloud in 2023-24, which crashed and was disabled in September 2024;
- router-hosted Blocky in 2025;
- since May 2026, Control D through Tailscale DNS.

No commit message says *why* AdGuard or Blocky were dropped, except that Blocky had crash fixes.

### Cited Findings
Timeline from `git log --all -i -E --grep='adguard|pihole|technitium|blocky|controld|nextdns'` and `git log -S`:

| Date | Commit | What happened |
|---|---|---|
| 2022-05-19 | `b8158bbc` | "Add adguard to r2s" |
| 2022-05-24 | `c1a284cc` | "Enable adguard in oracle"; oracle is the OCI host, later renamed cloud, then basestar |
| 2022-11-10 | `658a2f22` | "[r2s] Fix adguard config" |
| 2023-01-01 | `ec192131` | "[storage] Add nextdns"; `4f0775e1` touches nextdns on the G14 laptop, and `1b36b0db` (2023-09-04) updates it again |
| 2023-03-12 | `4e257ea5` | "[micro] Add blocky" |
| 2023-04-07 | `8dacd221` | "[storage] Add common blocky config" |
| 2023-04-07 | `2ad1e27c` | "[micro] Disable blocky, use adguard"; the same day, `5be38f3c` "[raspi3] Add adguard" |
| 2023-08-23 | `9e257ca8` | "[storage] Move adguard to storage" |
| 2023-08-24 | `f3fba7ea` | "[micro] Move DNS to external ip" |
| 2023-09-10 | `4c083a1b` | "[micro] Update adguard" |
| 2023-09-26 | `34328d76` | "[storage] Re-enable blocky" |
| 2023-12-10 | `969496e6` | "[storage] Add blocky metrics" |
| 2023-12-12 | `f86fa929` | "[cloud] Add blocky" |
| 2023-12-18 to 20 | `b544c57a`, `f7ecfea4`, `38fe28f0`, `e7678bed` | "Fix blocky", "Trying to fix Blocky crash", "Use latest version with crash fix" |
| 2024-02-07 | `03bc0dde` | "Use blocky 2.3 from nixpkgs" |
| 2024-02-27 | `006384a1` | "[blocky] Add redis" |
| 2024-09-02 | `fe0c5070` | **"[chore] Disable blocky"**: removes `blocky` from the `network` profile suite and comments out cloud's Redis/customDNS lines. No reason given. |
| 2024-11-17 | `254ee2d1` | "[chore] Rearrange storage services": deletes a `services.adguardhome = { enable = false; … bind_port = 3000; … }` block from storage, already disabled by then. The diff contains a bcrypt hash of the admin password in history. |
| 2025-07-15 | `c5fedc88` | last commit touching an `adguardhome` string (router "UPnP and Tailscale services, remove deprecated settings") |
| 2025-07 to 2025-08 | `95d88c77`, `38c4d61b`, `1a4756ce`, `c8ae423e` | router Blocky integrated with Caddy, metrics and DHCP; "Router fixed and optimizations" |
| 2026-05-17 | `7715a9d3` / `92598407` | "feat(modules): trust Control D blockpage CA in system store". Body: "Adds the Control D Blockpage CA X1 cert … so block pages render without TLS warnings when ControlD intercepts a request." |

- Pi-hole and Technitium: no commits match. — git log grep above.

### Inferences
- Older names map to current hosts:
  - "storage" is galactica (its `hosts/storage/services/*.nix` became galactica's services);
  - "cloud" and "oracle" are basestar;
  - "micro" is an older host no longer in the fleet.
- The 2023-24 Blocky deployment was a two-node design, galactica and basestar sharing a Redis cache over Tailscale. That is the shape of the dormant `modules/blocky.nix`.
- The 2024-12 Blocky crash churn plus the September 2024 disable suggest stability was a pain point. That is inference from commit subjects only.

### Gaps
- Commit messages carry almost no rationale. Which AdGuard Home was dropped for what reason, and why NextDNS was replaced by Control D, are not recorded in the repo.

## 4. modules/base/common.nix, Tailscale DNS, and what is on port 53 today

### Takeaway
Every host currently resolves through Tailscale MagicDNS. The tailnet's global resolver is a **Control D DoH endpoint**, which means the fleet already has hosted ad-blocking DNS, and common.nix trusts Control D's block-page CA for it.

Port 53 on the two hosts:
- **galactica:** systemd-resolved (127.0.0.53 and 127.0.0.54) and podman's aardvark-dns (10.88.0.1 and 10.89.0.1) already use it, but not on the LAN or tailnet addresses.
- **basestar:** no systemd-resolved, so port 53 is free on the host apart from aardvark-dns on 10.88.0.1. k3s CoreDNS lives on ClusterIP 10.43.0.10, not on a host port.

### Cited Findings
- common.nix:
  - `security.pki.certificateFiles = [./certs/controld-root-x1.pem]`;
  - `services.tailscale = { enable = true; extraSetFlags = ["--ssh"]; }`, with no `--accept-dns` flag, so the default (accept) applies;
  - `networking.nftables.enable = true`;
  - `networking.firewall = { checkReversePath = "loose"; trustedInterfaces = ["tailscale0"]; allowedTCPPorts = [22]; }`. — [modules/base/common.nix:112-115, 257-287](file:///home/arosenfeld/Code/nixos/modules/base/common.nix)
- Live, both hosts report `"CorpDNS": true` (`tailscale debug prefs`), meaning accept-dns is on. — live `tailscale debug prefs` on galactica and basestar
- Live on galactica, `tailscale dns status` shows:
  - MagicDNS on, suffix `bat-boa.ts.net`;
  - "Resolvers (in preference order): https://dns.controld.com/<profile-id>/galactica", where the profile id is redacted here and the path ends in a per-device name;
  - split DNS `ts.net.` → 199.247.155.53 and 2620:111:8007::53. — live `tailscale dns status` on galactica
- galactica:
  - systemd-resolved active, stub mode (`/etc/resolv.conf` → `nameserver 127.0.0.53`, search `bat-boa.ts.net`);
  - `tailscale0` link DNS is 100.100.100.100 and fd7a:115c:a1e0::53, domain `~.`, default route yes;
  - the DHCP-supplied DNS on `br0` is 192.168.68.1;
  - resolved fallback DNS is 1.1.1.1, 8.8.8.8, 9.9.9.9 and others. — live `resolvectl status`, `networkctl status br0`
- Port 53 listeners on galactica:
  - `systemd-resolve` on 127.0.0.53 and 127.0.0.54, UDP and TCP;
  - `aardvark-dns` on 10.88.0.1 and 10.89.0.1, UDP and TCP.

  Nothing listens on 192.168.68.76 or 100.118.254.136 port 53. — live `ss -lunp` / `ss -ltnp`
- galactica: `services.resolved.enable` evaluates `true`. basestar: `false`. — `nix eval` of `config.services.resolved.enable`
- basestar:
  - `/etc/resolv.conf` is written directly by tailscaled: `nameserver 100.100.100.100`, `fd7a:115c:a1e0::53`, search `bat-boa.ts.net`;
  - the config sets `networking.nameservers = ["1.1.1.1" "9.9.9.9"]`, commented "This should be overriden by tailscale at some point";
  - the only port 53 listener is `aardvark-dns` on 10.88.0.1;
  - other UDP listeners include avahi :5353, squid, hbbs (RustDesk), iroh-relay :7842, netflow, tsnsrv and Caddy :443/udp. — [modules/hosts/basestar/configuration.nix:210](file:///home/arosenfeld/Code/nixos/modules/hosts/basestar/configuration.nix), live `ss`
- basestar k3s: `kube-dns` is a ClusterIP Service at 10.43.0.10 on 53/UDP, 53/TCP and 9153/TCP. — live `k3s kubectl -n kube-system get svc kube-dns`
- Podman: `defaultNetwork.settings.dns_enabled = true`, which is what runs aardvark-dns on the bridge gateway addresses. — [modules/podman.nix:43](file:///home/arosenfeld/Code/nixos/modules/podman.nix)
- galactica runs a VPN-Confinement namespace named `pia` plus many anonymous netns, with `piax1-br`, `piax2-br`, `pia-br` and `wg-br` bridges at 192.168.101.5, 192.168.102.5, 192.168.16.5 and 192.168.15.5. VPN-Confinement drops plain UDP/53 to non-tunnel resolvers inside the namespaces. — live `ip -br addr`, `ip netns list`; CLAUDE.md "PIA exit slots"
- Other constraints:
  - basestar's gatus deliberately queries `tcp://8.8.8.8:53` to bypass MagicDNS, which would answer `*.arsfeld.one` with tailnet IPs. — [modules/hosts/basestar/services/gatus.nix:6-7,36](file:///home/arosenfeld/Code/nixos/modules/hosts/basestar/services/gatus.nix)
  - pegasus's FlareSolverr needs `--dns=1.1.1.1` because the host resolv.conf only points at MagicDNS. — [modules/hosts/pegasus/services/media.nix:178-189](file:///home/arosenfeld/Code/nixos/modules/hosts/pegasus/services/media.nix)

### Inferences
- **galactica.** A resolver could bind galactica's specific LAN and tailnet addresses (192.168.68.76 and 100.118.254.136) on port 53 alongside resolved and aardvark. Binding the wildcard `0.0.0.0:53` will likely fail with EADDRINUSE against those specific-address listeners, unless resolved's stub is disabled and aardvark is accounted for. The router config solved this by disabling resolved. Not tested.
- **basestar.** Binding 0.0.0.0:53 would only collide with aardvark-dns on 10.88.0.1, so binding specific addresses (the tailnet IP) is the safe choice. CoreDNS is not on a host port, so it does not conflict.
- **Bootstrap loop.** Both hosts resolve through MagicDNS, which forwards to Control D. If a new self-hosted resolver became the tailnet's global nameserver, the host serving it would resolve its own lookups through itself via 100.100.100.100. Its upstreams and blocklist downloads need bootstrap-by-IP (as the router config had) to avoid that circularity.

### Gaps
- The tailnet DNS settings (global nameservers, "Override local DNS", split DNS) live in the Tailscale admin console outside the repo. Only galactica's client view was captured.
- I did not check which Control D profile or filters are active, or what Control D costs.

## 5. Host addresses, firewalls and network exposure

### Takeaway
| Host | LAN | Tailnet | Host firewall |
|---|---|---|---|
| galactica | 192.168.68.76/22 (DHCP, `br0`) behind a TP-Link Deco mesh at 192.168.68.1 | 100.118.254.136 | **disabled** |
| basestar | 10.0.0.33/24 (OCI VCN) | 100.66.38.77 | 22/80/443 open, `tailscale0` and `podman0` trusted |

basestar is also a Tailscale exit node. Oracle's security list already allows port 53, including **UDP 53 from 0.0.0.0/0**.

### Cited Findings
- galactica:
  - `br0` 192.168.68.76/22 via DHCPv4 from 192.168.68.1, default route via 192.168.68.1;
  - `tailscale0` 100.118.254.136 and fd7a:115c:a1e0:ab12:4843:cd96:6276:fe88. — live `ip -br addr`, `ip route`, `tailscale ip`
- The 192.168.68.0/22 LAN is a TP-Link Deco mesh: HA config comments say "reserved on the Deco", and `home-assistant-tplink-deco` is installed. — [modules/hosts/galactica/services/home-assistant.nix:10,132,176-177](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/services/home-assistant.nix)
- galactica uses `networking.useNetworkd = true`, `useDHCP = false`, `br0` bridging `enp3s0` with DHCP, and the MAC pinned to `00:e0:4c:bb:00:e3` "to match router reservation". — [modules/hosts/galactica/hardware-configuration.nix:42-49](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/hardware-configuration.nix), [modules/hosts/galactica/configuration.nix:65-69](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/configuration.nix)
- galactica sets `networking.firewall.enable = false` and `services.tailscale.useRoutingFeatures = "server"`. — [modules/hosts/galactica/configuration.nix:65-67](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/configuration.nix)
- basestar:
  - `enp0s6` 10.0.0.33/24, `tailscale0` 100.66.38.77 and fd7a:115c:a1e0:ab12:4843:cd96:6242:264d;
  - flannel/cni 10.42.0.0/24;
  - advertises `0.0.0.0/0` and `::/0` (exit node). — live `ip -br addr`, `tailscale debug prefs`
- basestar's host firewall: `allowedTCPPorts = [22 80 443]`, `trustedInterfaces = ["podman0"]`, plus the fleet-wide `tailscale0` trust, plus fail2ban. — [modules/hosts/basestar/configuration.nix:200-217](file:///home/arosenfeld/Code/nixos/modules/hosts/basestar/configuration.nix)
- The OCI default security list already has:
  - TCP 53 from 100.64.0.0/10;
  - UDP 53 from 100.64.0.0/10 ("DNS UDP");
  - **UDP 53 from 0.0.0.0/0**;
  - "Ingress to allow all IPv6 traffic" from ::/0. — [infra/oci/network.nix ~lines 170-270](file:///home/arosenfeld/Code/nixos/infra/oci/network.nix)
- The CLAUDE.md k3s section warns that `tailscale0` is trusted fleet-wide and that "a trusted interface bypasses `allowedTCPPorts` entirely", so anything bound on 0.0.0.0 is reachable from every tailnet peer. — [CLAUDE.md](file:///home/arosenfeld/Code/nixos/CLAUDE.md)
- Host conventions: no per-app firewall rules; keep fail2ban; no `--network=host` containers; use `media.services` for anything with a web UI. — [CLAUDE.md "Host & Container Conventions"](file:///home/arosenfeld/Code/nixos/CLAUDE.md)

### Inferences
- **On basestar, reachability is decided by the host firewall.** Its firewall blocks UDP/TCP 53 on `enp0s6`, so a resolver bound there is reachable only over the tailnet. If someone ever opened 53 on the host firewall, the OCI list's UDP 53 from 0.0.0.0/0 would make it an open resolver on the internet. The same applies to anything on IPv6, given the "all IPv6 from ::/0" rule.
- **On galactica, reachability is decided by the bind address.** The firewall is off, so a resolver bound on 0.0.0.0 is reachable from the whole LAN and the whole tailnet with no further change. Restricting it means choosing the bind addresses, not adding firewall rules, which matches the "no per-app firewall rules" convention.
- **LAN clients and the Deco.** LAN clients would only use galactica if the Deco's DHCP hands out 192.168.68.76 as DNS. Whether the Deco allows a custom DNS server is outside the repo.
- **Admin UI routing.** An admin web UI would follow the existing pattern: `media.services.<name>` on galactica (Authelia by default, with `bypassAuth` optional), or a dedicated vhost or k3s Ingress on basestar. A k3s Ingress is public with no auth. DNS port 53 itself cannot go through Caddy or `media.services`; it has to be a host listener.

### Gaps
- Not checked: Deco DNS/DHCP configurability, and whether LAN devices currently use Tailscale or the Deco's DNS.
- I did not check basestar's IPv6 bind exposure beyond the OCI rule.

## 6. DNS-server NixOS modules and package versions in this flake's nixpkgs

### Takeaway
The flake pins nixpkgs `nixos-26.11` (stable) and `nixos-unstable`. Both ship the same versions of every candidate, and NixOS modules exist for AdGuard Home, Blocky, Technitium, Pi-hole FTL and web, Unbound, dnsproxy, CoreDNS and dnscrypt-proxy.

### Cited Findings
- Inputs: `nixpkgs.url = "github:nixos/nixpkgs/nixos-26.11"` and `nixpkgs-unstable.url = "github:nixos/nixpkgs/nixos-unstable"`. — [flake.nix:5-6](file:///home/arosenfeld/Code/nixos/flake.nix)
- Package versions from `nix eval --raw .#nixosConfigurations.galactica.pkgs.<pkg>.version`, identical for `pkgs.unstable.<pkg>`:

  | Package | Version |
  |---|---|
  | adguardhome | **1.0.0** |
  | blocky | 0.37.0 |
  | technitium-dns-server | 15.6.2 |
  | pihole-ftl | 6.9 |
  | unbound | 1.26.2 (stable only) |

  — `nix eval` (run during this audit)
- NixOS option existence on galactica's evaluated options. Present (`true`):
  - `services.adguardhome` with `.settings`; `services.adguardhome.mutableSettings` defaults to `true`;
  - `services.blocky`;
  - `services.technitium-dns-server`;
  - `services.pihole-ftl` and `services.pihole-web`;
  - `services.unbound`;
  - `services.dnsproxy`;
  - `services.coredns`;
  - `services.dnscrypt-proxy` and `services.dnscrypt-proxy2`. — `nix eval --impure` over `nixosConfigurations.galactica.options.services`

### Inferences
- Every major candidate is packaged with a native NixOS module, so none would need a container. That fits the repo's preference for nixpkgs over flakes and containers.
- AdGuard Home's `mutableSettings = true` default means the web UI can edit its config at runtime, which is in tension with declarative config. Pinning it would need `mutableSettings = false`.

### Gaps
- I did not read the module sources for each option set (for example, whether the technitium or pihole modules expose bind addresses or open firewall ports by default). That is a task for the module-comparison researcher.
- AdGuard Home at version 1.0.0 was observed in nixpkgs but not cross-checked against upstream release notes.

## 7. Home Assistant DNS integrations on galactica

### Takeaway
None. HA has no AdGuard, Pi-hole, NextDNS or other DNS integration, either in nix or in its UI-managed config entries.

### Cited Findings
- `grep -rniE "adguard|pi.?hole|dns"` over `modules/hosts/galactica/services/home-assistant*` returns no matches. `extraComponents` includes `default_config`, `met`, `esphome` and others, and `customComponents` includes `home-assistant-tplink-deco`. — [modules/hosts/galactica/services/home-assistant.nix:83-151](file:///home/arosenfeld/Code/nixos/modules/hosts/galactica/services/home-assistant.nix)
- Live, `/var/lib/hass/.storage/core.config_entries` contains no domain matching adguard, pi_hole, dns, nextdns or controld. — live `grep` on galactica
- No DNS service (blocky, adguard, unbound, dnsmasq) is running on galactica; only avahi-daemon is. Port 4000, which the router's Blocky used for HTTP, is taken on galactica by a `beam.smp` (Elixir) process. — live `systemctl list-units`, `ss -ltnp`

### Inferences
- HA ships core `adguard` and `pi_hole` integrations, which could be added via `extraComponents` if wanted. That is from general knowledge and was not verified in this repo's HA version.

### Gaps
- Whether the HA version on galactica still ships the `adguard` and `pi_hole` core integrations was not checked.
