# Run Blocky twice, unblock trackers on purpose

**Recommendation: replace Control D with Blocky on both galactica and basestar, built from one shared NixOS module, and list both tailnet IPs as Tailscale global nameservers with "Override local DNS" and "Use with exit node" turned on.** Tailscale sends every query to all custom nameservers at the same moment and takes the first answer, so the two instances must be byte-for-byte identical. A Nix module imported by both hosts guarantees that, which a UI-driven server cannot. Blocky is the only candidate whose whole config is a store file. Its API can pause blocking for a set time and for named list groups only (`/api/blocking/disable?duration=15m&groups=ads`). That fits the need to unblock Google Tag Manager or Google Analytics for a while without unblocking them for good. Two Blocky defaults would break that workflow if kept. Blocked answers carry a **6-hour TTL** unless `blockTTL` is lowered to a few seconds, and a pause applies only to the instance you call, so every unblock must hit both hosts. The repo already holds most of the config: the dormant `modules/blocky.nix` and the decommissioned router's Blocky setup, which already rewrites `*.arsfeld.one` to galactica's tailnet IP. Both carry stale settings to fix first, including an unauthenticated public API route. The original symptom, ads in Safari on iOS, is probably iCloud Private Relay going around network DNS rather than a weak blocklist. Fixing it means making the resolver tell iOS to switch Private Relay off.

## Tailscale races both resolvers, so they must agree

Tailscale's DNS forwarder (100.100.100.100, which runs inside each device's own tailscaled) does not query nameservers in order. Each configured resolver gets its own goroutine. Self-hosted IPs get no start delay; only well-known public providers do. **The first successful reply wins** ([forwarder.go](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)). Tailscale's docs say the same: it "can't guarantee the order you specify", and "mixing providers with different content restrictions can bypass explicit content filtering" ([Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)).

For a blocker, NXDOMAIN and 0.0.0.0 are ordinary successful answers. If galactica blocks `www.google-analytics.com` and basestar does not, the page loads on some requests and not others, depending on which reply arrives first. The same holds for the `*.arsfeld.one` rewrite and for any temporary pause.

The race also brings free redundancy. A dead resolver simply loses the race, so one host down costs nothing. A resolver that stays up but returns SERVFAIL or REFUSED (for example, because its upstream broke) can add up to about **2 s per query** on recent clients, which hold an error answer briefly in case a healthier resolver replies ([forwarder.go](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)).

Three more forwarder properties shape the design:

- **No cache, so TTLs pass through.** The forwarder keeps no response cache and passes upstream TTLs through unchanged. Only its own MagicDNS names get a fixed 5 s TTL ([tsdns.go](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/tsdns.go)). Whatever TTL Blocky sets is exactly what the client OS caches.
- **The resolver sees real client IPs.** Each device's tailscaled sends its query over WireGuard itself, so the resolver sees each client's own 100.x address. Pi-hole users report the same per-device attribution ([Pi-hole Discourse](https://discourse.pi-hole.net/t/how-to-show-tailscale-hostnames-in-pihole/80603)). That makes per-client rules keyed on tailnet IPs workable.
- **Plain DNS is the only option, and it is enough.** The admin console accepts only IP addresses for custom nameservers. A request to allow custom DoH URLs has been open since April 2025 ([tailscale#15724](https://github.com/tailscale/tailscale/issues/15724)). Plain DNS to 100.x:53 is already encrypted by WireGuard, so nothing is lost.

The nameservers must be **global, not split DNS**. A restricted nameserver only answers its own domain, so a split DNS entry cannot block ads. With "Override local DNS" on, devices ignore their local DNS and always use the global nameservers ([Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)). Optionally, add a split DNS route for `arsfeld.one` that points at the same two IPs. It keeps the fast local answer working on a device where Override is off.

Exit nodes need the third toggle. A device using an exit node "uses that exit node as its DNS resolver for all domains, regardless of your global or split DNS nameservers", unless the nameserver has **Use with exit node** enabled ([Tailscale: exit nodes](https://tailscale.com/docs/features/exit-nodes/use)). The fleet runs several exit nodes: galactica's PIA exit slots and basestar's own exit node. Without the toggle, a phone using a PIA slot gets no ad blocking at all. The toggle has a cost: DNS then leaves from galactica or basestar rather than from the exit country, so CDN steering follows the resolver's location.

The resolver hosts themselves must not use tailnet DNS. Tailscale's Pi-hole guide runs `tailscale up --accept-dns=false` on the DNS host ([Tailscale KB: Pi-hole](https://tailscale.com/kb/1114/pi-hole)). Both hosts currently accept tailnet DNS (`CorpDNS: true`). Once they became the tailnet's nameservers, their own lookups, including fetching blocklists, would go through MagicDNS back to themselves. So both hosts need `--accept-dns=false`, and Blocky needs upstreams and `bootstrapDns` given by IP, as the router config already does ([router dns.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/router/services/dns.nix)).

Override has a fleet-wide side effect. Every other host, including raider during a deploy, would resolve `cache.arsfeld.dev`, `niks3.arsfeld.dev` and github.com through these two resolvers. A bad list update hits both instances at once, so the redundancy does not help there. Allowlist the infrastructure domains.

## Blocky beats AdGuard Home on declarativeness

All four mainstream servers are maintained and packaged in the flake's nixpkgs 26.11, each with a NixOS module. They differ mainly in how much of their state lives outside Nix.

| | Blocky | AdGuard Home | Technitium | Pi-hole v6 |
|---|---|---|---|---|
| nixpkgs version (upstream latest) | 0.37.0 (0.38.0) | 1.0.0 (1.0.2) | 15.6.2 | FTL 6.9 |
| Config in Nix | All of it; the config file lives in the store | Only with `mutableSettings = false`; the default (`true`) merges in UI edits | None; the module has no settings option | `pihole.toml` and lists; groups and clients live in SQLite |
| Timed pause API | `duration` + `groups`, no auth | `duration` in ms, Basic auth | `minutes`, Bearer token | `timer` in seconds, session id |
| Blocked-answer TTL default | **6 h** | 10 s | 30 s in docs example (unconfirmed) | 2 s |
| Web UI | None (API, Prometheus) | Yes | Yes | Yes |
| Per-client answers for `*.arsfeld.one` | `clientMapping`, **needs 0.38** | `$dnsrewrite` + `$client` (unverified combination) | Split Horizon app (UI state) | No first-class support |

Sources for the table: [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/), [Blocky releases](https://github.com/0xERR0R/blocky/releases), [Blocky interfaces](https://0xerr0r.github.io/blocky/latest/interfaces/), [AdGuard Home openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml), [AdGuard Home config.go](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/internal/home/config.go), [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases), [Technitium APIDOCS](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md), [Pi-hole FTL config](https://docs.pi-hole.net/ftldns/configfile/), [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases), and the nixpkgs module sources under `nixos/modules/services/networking/`.

**Technitium and Pi-hole drop out.**

- **Technitium** is configured entirely through its UI and API. Its native clustering requires TLS to terminate on each node and does **not** support an HTTPS reverse proxy ([Technitium clustering](https://blog.technitium.com/2025/11/understanding-clustering-and-how-to.html)). That conflicts with galactica's Caddy and Authelia gateway.
- **Pi-hole** keeps groups in SQLite and loads its lists through its own web API at startup. It also needs a sidecar such as cloudflared for any encrypted upstream ([Pi-hole cloudflared guide](https://docs.pi-hole.net/guides/dns/cloudflared)).

**AdGuard Home is the serious runner-up.** It has the best dev-unblock tooling:

- a UI that shows which rule blocked a query;
- a native Home Assistant `adguard.pause_protection` action ([HA](https://www.home-assistant.io/actions/adguard.pause_protection/));
- a sane 10 s blocked TTL;
- domain-scoped exceptions like `@@||googletagmanager.com^`, which can be pushed through `/control/filtering/set_rules`.

Its weakness is the very thing the Tailscale race punishes. Runtime edits are per-instance state. With `mutableSettings = false`, the module copies the Nix config over the file on every restart ([nixpkgs adguardhome.nix](https://github.com/NixOS/nixpkgs/blob/nixos-26.11/nixos/modules/services/networking/adguardhome.nix)), so an edit made on one instance silently diverges from the other until someone restarts or repeats it. Upstream also announced that from 1.0 "minor releases may now include backward-incompatible changes" ([AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)), and the unattended weekly `nix flake update` would pull those in.

Blocky's trade-offs are real but bounded:

- **No UI.** Grafana panels already exist from the router era.
- **Unauthenticated API.** Bind it to the tailnet or loopback only.
- **Missing feature.** The LAN-versus-tailnet split answer for `*.arsfeld.one` needs `clientMapping`, which arrived in 0.38.0 on 4 Dec 2026 ([Blocky releases](https://github.com/0xERR0R/blocky/releases)) and is not yet in nixpkgs.
- **Past instability.** The repo's 2023–24 Blocky deployment had a run of crash-fix commits before it was disabled in September 2024. No commit message records why, and the code has had two years of releases since.

## The repo already has most of the config, plus four stale traps

**`modules/blocky.nix` still evaluates** (blocky 0.37.0, no assertion failures), but no host imports it. Four of its settings are wrong today:

- It points a Redis cache at basestar's tailnet IP, and that Redis server is commented out.
- It maps `arsfeld.one` to the router-era LAN address 192.168.1.5. The LAN is now 192.168.68.0/22 behind a TP-Link Deco.
- It uses the pre-0.24 `blackLists` key.
- It declares `media.services.dns` with **`bypassAuth = true`**, exposing Blocky's unauthenticated HTTP API through galactica's public gateway. On a resolver whose API can switch blocking off with a single GET, that is the one setting that must not carry over.

Neither this module nor the router's sets `blockTTL`, so both would hand out 6-hour blocked answers. ([modules/blocky.nix](file:///home/arosenfeld/Code/nixos/modules/blocky.nix))

**The router's config is the better starting point** ([router dns.nix](file:///home/arosenfeld/Code/nixos/modules/hosts/router/services/dns.nix)). It already has:

- `"*.arsfeld.one" → 100.118.254.136`, galactica's tailnet IP, which is still current;
- conditional forwarding of `bat-boa.ts.net` and `100.in-addr.arpa` to 100.100.100.100;
- upstreams and bootstrap DNS given by IP;
- denylist groups for ads, tracking, telemetry and malware.

Its ads group uses StevenBlack, which blocks GTM outright (see the next section), so swap it for a HaGeZi tier. The repo has also tried AdGuard Home on five hosts, NextDNS, and Control D since 2022. The lesson is not in the commit messages, but the churn argues for picking the option with the least runtime state.

### Host constraints

Port 53 is the main constraint, and it differs per host.

**galactica.** systemd-resolved holds 127.0.0.53 and 127.0.0.54, and podman's aardvark-dns holds 10.88.0.1 and 10.89.0.1. Nothing listens on 53 at the LAN address (192.168.68.76) or the tailnet address (100.118.254.136). The host firewall is **disabled**, so the bind address alone decides who can reach the resolver.

**basestar.** Port 53 is free apart from aardvark on 10.88.0.1. k3s CoreDNS is a ClusterIP and holds no host port. The host firewall allows only 22, 80 and 443 on the public interface, but the OCI security list already permits **UDP 53 from 0.0.0.0/0** ([infra/oci/network.nix](file:///home/arosenfeld/Code/nixos/infra/oci/network.nix)). The host firewall is therefore the only thing between a wildcard-bound resolver and an open resolver on the internet.

On both hosts, bind explicit addresses: tailnet plus LAN on galactica, tailnet only on basestar. That keeps exposure a property of the address, in line with the repo's "no per-app firewall rules" convention. A listener on a 100.x address fails if Blocky starts before tailscaled has configured tailscale0. Order the unit after tailscaled and let it retry, or set `net.ipv4.ip_nonlocal_bind = 1`; neither was tested here. As optional hardening, delete the OCI 0.0.0.0/0 UDP 53 rule through `just tf`.

**Home LAN devices** cannot reach 100.x addresses. They need the Deco to hand out 192.168.68.76 as DNS, and for them `*.arsfeld.one` must resolve to that LAN IP. Until Blocky 0.38's per-CIDR `clientMapping` reaches nixpkgs, or is pulled in with an `overrideAttrs`, LAN-only devices can fall through to the public Cloudflare answer. That is slower but still works through the tunnel. Only galactica sits on the LAN, so LAN DNS has a single point of failure. A public secondary on the Deco would leak ads, because clients use both servers.

## Unblocking GTM: one call, both hosts, a 5-second TTL

Which list you choose decides what a developer sees, and the lists differ more than their names suggest. The research team downloaded them on 2026-12-13 and checked each domain against them.

| Domain | HaGeZi Light / Normal | HaGeZi Pro | HaGeZi Pro++ | OISD big | StevenBlack |
|---|---|---|---|---|---|
| googletagmanager.com | allowed | allowed | **blocked** | allowed | **blocked** |
| www / region1.google-analytics.com | blocked | blocked | blocked | allowed | blocked |
| analytics.google.com | blocked | blocked | blocked | blocked | blocked |
| tagassistant.google.com | allowed | allowed | allowed | allowed | allowed |
| connect.facebook.net (Meta pixel) | allowed | allowed | allowed | allowed | allowed |
| cdn.segment.com | allowed | blocked | blocked | allowed | blocked |

Sources: [HaGeZi lists](https://github.com/hagezi/dns-blocklists) ([Pro++ file](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro.plus-onlydomains.txt)), [OISD big](https://big.oisd.nl/domainswild2), [StevenBlack hosts](https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts). Snapshot of 2026-12-13.

The common middle-tier outcome is the confusing one. On HaGeZi Light, Normal or Pro, `gtm.js` loads and GTM Preview shows tags firing. The GA4 hits to `region1.google-analytics.com/g/collect` are dropped, so nothing appears in DebugView. OISD ("Block. Don't break.") leaves both GTM and the GA4 collect hosts alone. Only Pro++ and StevenBlack break GTM itself. No list blocks the Meta pixel or Tag Assistant.

**Recommended lists:** HaGeZi Pro in an `ads` group, and the URLhaus and malware lists in a separate `malware` group. Then a pause of `groups=ads` restores GA while keeping malware protection on.

### Pause mechanisms on each server

All four servers can pause blocking for a set time and then re-enable it on their own:

- **Blocky:** `GET /api/blocking/disable?duration=15m&groups=ads`. Blocky is the only one that can limit a pause to named groups ([Blocky interfaces](https://0xerr0r.github.io/blocky/latest/interfaces/); confirmed in [blocking_resolver.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/resolver/blocking_resolver.go)).
- **AdGuard Home:** `POST /control/protection` with `{"enabled":false,"duration":900000}` (milliseconds).
- **Pi-hole:** `POST /api/dns/blocking` with `{"blocking":false,"timer":900}` (seconds) ([Pi-hole Discourse](https://discourse.pi-hole.net/t/api-call-in-v6-to-disable-pihole-for-a-short-time/70925)).
- **Technitium:** `GET /api/settings/temporaryDisableBlocking?minutes=15` ([Technitium APIDOCS](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md)).

**No server has an allowlist entry that expires by itself.** A domain-scoped temporary allow is always a script: add the rule, then remove it later, for example with `systemd-run --on-active=30m`. Running that on the server survives a sleeping laptop. Group granularity is a real limit for Blocky. HaGeZi bundles GA with ad domains, so pausing `ads` also lets ads through on every device for those 15 minutes. A permanent per-client alternative is a separate Blocky client group for raider's tailnet IP with the Google analytics domains allowlisted. That contradicts the "not permanently" requirement, but it is the cleanest option if analytics work becomes routine.

**The pause must reach both instances.** Blocky's pause state is in memory and per instance. The old design shared it through Redis ([Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/)). Pausing only galactica means basestar's blocked answer still wins some races. The simplest fix is a Home Assistant `rest_command`, or a small script, that calls both hosts' APIs over the tailnet. Blocky has no first-party HA integration.

### How long an unblock takes

The time an unblock takes is set by client caches, not by the server. Blocky decides blocking *before* consulting its own cache, so a pause takes effect on the server at once ([server.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/server/server.go)). The forwarder adds nothing, because it does not cache. A client that already got `0.0.0.0` keeps it for the blocked-answer TTL, and with Blocky's default `blockTTL` of 6 h, mDNSResponder and systemd-resolved honour that. **Set `blocking.blockTTL = "5s"`.** Pi-hole ships 2 s for exactly this reason: "large values may render whitelisting ineffective due to client-side caching of blocked queries" ([Pi-hole FTL config](https://docs.pi-hole.net/ftldns/configfile/)).

Chrome keeps host-cache entries for at least 60 s and reuses keep-alive sockets ([Chromium's DNS cache](https://textslashplain.com/2022/03/31/chromiums-dns-cache)). With a 5 s blocked TTL, a fresh tab works within about a minute. "Clear host cache" and "Flush socket pools" at `chrome://net-internals/#dns`, or `resolvectl flush-caches` and `dscacheutil -flushcache`, make it immediate. Re-blocking lags the other way: positive answers live for Google's upstream TTL.

Two layers sit outside DNS entirely. A browser with Secure DNS pointed at a public resolver bypasses the blocker, and uBlock Origin blocks independently of DNS. For GTM debugging itself, Tag Assistant (`tagassistant.google.com`) is on no list ([Google Tag Assistant help](https://support.google.com/tagassistant/answer/10042782)).

## Safari's ads point at Private Relay

Apple states that iCloud Private Relay protects "web browsing in Safari, DNS resolution queries, and insecure http app traffic". An unencrypted DNS server from the local network or manual settings "will not be used for iCloud Private Relay traffic". Only a custom *encrypted* DNS profile is honoured ([Apple, via NextDNS forum](https://help.nextdns.io/t/60y32cx/icloud-private-relay-custom-dns-settings-confused-about-apples-explanation)). That explains ads that appear in Safari and nowhere else.

Apple's supported off-switch is network-side. Answer NXDOMAIN or NODATA for `mask.icloud.com` and `mask-h2.icloud.com` (never a timeout), and iOS prompts the user to disable Private Relay for that network ([Apple Developer](https://developer.apple.com/support/prepare-your-network-for-icloud-private-relay/)). Put both names in a custom Blocky denylist. The cost is that Private Relay's IP hiding goes away while connected. Apple's documentation does not say whether iOS treats Tailscale's VPN-supplied DNS as "the network" for this signal, and one report found the NXDOMAIN trick did not stop every relayed flow ([Apple forums 722315](https://developer.apple.com/forums/thread/722315)). Verify it on a device.

Also remove leftover Control D or NextDNS encrypted-DNS profiles from Apple devices. While Tailscale is up, VPN DNS outranks them ([Apple forums 651248](https://developer.apple.com/forums/thread/651248)). When Tailscale is down, the profiles return, and blocking behaviour would then depend on connection state. After migration, the Control D block-page CA in `modules/base/common.nix` can go too.

## How to build it

Rewrite `modules/blocky.nix` as a shared feature imported by both hosts, starting from the router's settings. Each host passes only its bind addresses and its LAN mapping. A sketch, not run:

```nix
services.blocky.settings = {
  ports.dns  = [ "100.118.254.136:53" "192.168.68.76:53" ];   # basestar: [ "100.66.38.77:53" ]
  ports.http = [ "100.118.254.136:4000" "127.0.0.1:4000" ];   # tailnet/loopback only; no bypassAuth gateway; port 4000 is taken on galactica, pick another
  bootstrapDns = [ "tcp+udp:9.9.9.9" "tcp+udp:1.1.1.1" ];
  upstreams.groups.default = [ "https://dns.quad9.net/dns-query" "https://cloudflare-dns.com/dns-query" ];
  customDNS = { customTTL = "5m"; filterUnmappedTypes = true;
                mapping."arsfeld.one" = "100.118.254.136"; };          # covers *.arsfeld.one
  # Blocky >= 0.38: customDNS.clientMapping."192.168.68.0/22"."arsfeld.one" = "192.168.68.76";
  conditional.mapping = { "bat-boa.ts.net" = "100.100.100.100"; "100.in-addr.arpa" = "100.100.100.100"; };
  blocking = {
    blockTTL = "5s";
    denylists = { ads = [ hagezi-pro-wildcard ];  malware = [ urlhaus notrack-malware ];
                  relay = [ "mask.icloud.com\nmask-h2.icloud.com" ]; };
    allowlists.ads = [ "cache.arsfeld.dev\nniks3.arsfeld.dev\ngithub.com" ];
    clientGroupsBlock.default = [ "ads" "malware" "relay" ];
  };
  prometheus.enable = true;
};
services.tailscale.extraSetFlags = [ "--accept-dns=false" ];   # resolver hosts only
```

On the host side, galactica's own lookups also need a destination once it stops accepting tailnet DNS: point systemd-resolved at the local Blocky, or at upstream IPs.

In the Tailscale admin console, add 100.118.254.136 and 100.66.38.77 as global nameservers with Override and Use with exit node on, then remove Control D. Check that the tailnet policy lets every device reach udp/tcp 53 on both nodes. On the Deco, hand out 192.168.68.76 as DHCP DNS. Finally, add a `rest_command` in Home Assistant that calls `/api/blocking/disable?duration={{d}}&groups=ads` on both hosts.

## Conclusion

The Tailscale race turns "run two resolvers" from an HA nicety into a correctness requirement: any drift between the instances shows up as flaky blocking. That is what makes declarative config decisive here rather than a matter of taste. It also changes what "temporary unblock" means. The unblock has to be a fleet-wide action that hits both instances with a short blocked TTL, not a click in one server's UI. Blocky covers that with Nix and one HTTP call per host. AdGuard Home is the better choice only if a UI, domain-scoped exceptions and native Home Assistant controls matter more than keeping both instances provably identical.

The list choice matters as much as the server. HaGeZi Pro already lets GTM load and blocks GA4 collection. For many debugging sessions, Tag Assistant plus a 15-minute `ads` pause is enough, with no allowlist edits at all.

## Open questions to verify

1. Does iOS treat Tailscale's VPN DNS as "the network" for the `mask.icloud.com` NXDOMAIN signal, and does Safari then show fewer ads?
2. Does MagicDNS (100.100.100.100) still answer `*.bat-boa.ts.net` on galactica and basestar after `--accept-dns=false`? The `bat-boa.ts.net` conditional forward depends on it.
3. Can the Deco hand out a custom LAN DNS server, and is 192.168.68.76 reserved for galactica's MAC?
4. When will Blocky 0.38 (`clientMapping`) reach nixpkgs, and is an `overrideAttrs` worth it before then?
5. Does Blocky 0.37 still accept the old `blackLists` key, or does it fail at runtime? Renaming to `denylists` avoids the question.
6. Does the tailnet policy allow every device to reach port 53 on both nodes, and do the PIA exit slots honour "Use with exit node"?
