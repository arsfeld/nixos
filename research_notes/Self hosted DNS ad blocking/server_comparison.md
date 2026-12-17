# Self-hosted DNS ad-blocking servers for a NixOS homelab (state as of 2026-12-13)

Scope: AdGuard Home, Blocky, Technitium DNS Server, Pi-hole v6 (FTL), plus newer/alternative contenders. Local nixpkgs facts were read directly from the nixpkgs revision pinned by this repo's flake (`nixpkgs 26.11.20261203.dd3cfca`, store path `/nix/store/8pzpdfjsqyh9scmnn2irimk7iyfig9sr-source`) — cited below as "local nixpkgs" with the file path. Note: this repo already contains a `blocky` feature (`modules/blocky.nix`, `flake.modules.nixos.blocky`) that no host imports (per CLAUDE.md and the file itself).

## 1. Release / maintenance status (late 2026)

### Takeaway
All four main candidates are actively maintained with releases in Oct–Dec 2026. AdGuard Home hit 1.0 in Nov 2026 (same config schema as 0.107), Blocky is shipping frequent 0.3x releases including a DNSSEC security release, Technitium is on 15.6.x with clustering since v14 (Nov 2025), and Pi-hole FTL is on v6.9 with a steady stream of security fixes.

### Cited Findings
- AdGuard Home: v1.0.0 released 19 Nov 2026; v1.0.1 on 2 Dec; v1.0.2 (latest stable) on 7 Dec with a panic-related security fix (GHSA-8xv2-p3c9-j63f) and a fix for HTTPS upstreams with unset TLS handshake timeout; v1.1.0-b.2 pre-release 7 Dec; last 0.107.x was v0.107.80 (3 Nov) — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- AdGuard Home 1.0: redesigned, lighter web UI; "No migration needed: v1.0 keeps the same configuration schema as v0.107.x"; removed CLI flags `--host/-h`, `--port/-p`, `--no-etc-hosts`, `--no-mem-optimization`; new installs default to Cloudflare upstream instead of Quad9; from 1.0 "minor releases may now include backward-incompatible changes"; planned: self-diagnostics page, mass filter-list import, automatic TLS cert issuance — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- Blocky: v0.38.0 (4 Dec 2026) added per-client custom DNS (`clientMapping`) and DNSSEC fixes; v0.37.0 (21 Nov) was a security release for the built-in DNSSEC validator ("six of the seven fixes affect earlier releases"), added HTTPS/SVCB answers in customDNS zones and query-log client exclusions; v0.36.0 (9 Nov) added Redis reconnect, syslog, DoT pipelining — [Blocky releases](https://github.com/0xERR0R/blocky/releases)
- Technitium: v15.6 (3 Oct 2026), 15.6.1 (11 Oct), 15.6.2 (17 Oct, "fixed multiple config sync issues in clusters"); v14.0 (8 Nov 2025) introduced clustering; v15.0 (25 Apr 2026) added `Authorization: Bearer` API auth; several 2026 security fixes (session-token oracle, DoH/3 memory DoS in 15.5, DNSSEC validation bypass via out-of-bailiwick DS in 15.5) — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md), [Technitium releases](https://github.com/TechnitiumSoftware/DnsServer/releases)
- Pi-hole FTL: v6.9 (11 Nov 2026, latest) updates dnsmasq/SQLite/TRE regex, several high-severity security fixes, fix for MAC-less clients (e.g. WireGuard peers) staying in Default group; v6.8 (17 Oct); v6.7.1 (19 Sep) security release that made `webserver.advancedOpts` and `misc.dnsmasq_lines` non-changeable via API; v6.7 dnsmasq 2.93 — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases)
- Versions packaged in this repo's pinned nixpkgs (26.11, 2026-12-03): `adguardhome` 1.0.0 (lags 1.0.2), `blocky` 0.37.0 (lags 0.38.0), `technitium-dns-server` 15.6.2 (current), `pihole-ftl` 6.9 (current), `pihole` (web/scripts) 6.6, `dnsdist` 2.1.3, `unbound` 1.26.2, `coredns` 1.15.0, `hickory-dns` 0.26.4, `routedns` 0.86.0, `dnsproxy` 1.0.4 — local nixpkgs (`nix eval` of `inputs.nixpkgs.legacyPackages.x86_64-linux.<pkg>.version`)
- AdGuard Home nixpkgs package pins `schema_version = 34` in passthru — local nixpkgs `pkgs/by-name/ad/adguardhome/package.nix`

### Inferences
- AdGuard Home's new "minor releases may break" policy matters for NixOS: a weekly `nix flake update` could pull a breaking 1.x minor; the pinned `schema_version` in the module must track it.
- The Blocky 0.37 DNSSEC security release means anyone enabling `dnssec.validate` should be on ≥0.37 (nixpkgs is).

### Gaps
- Exact contributor counts / bus factor not assessed. Blocky is essentially a single-maintainer project (0xERR0R) — not verified with a source this session.

## 2. NixOS support and declarativeness

### Takeaway
All four have NixOS modules in nixpkgs. Blocky is fully declarative (config file in the store, no state). Pi-hole FTL's module is declarative for `pihole.toml` and lists, but gravity/groups/clients live in SQLite. AdGuard Home is declarative only with `mutableSettings = false` (default is `true`, which merges Nix settings into a mutable YAML). Technitium's module has no settings at all — configuration is entirely via its web UI/API and state directory.

### Cited Findings
- `services.blocky`: options are only `enable`, `package`, `enableConfigCheck` (default true, validates config at build time) and `settings` (freeform YAML); ExecStart is `blocky --config <store path>`, `DynamicUser = true`, `ProtectSystem = "strict"`; adds `AF_UNIX` only if `queryLog.type` is mysql/postgresql/timescale — local nixpkgs `nixos/modules/services/networking/blocky.nix`
- `services.adguardhome`: options `enable`, `package`, `openFirewall`, `allowDHCP`, `mutableSettings` (default **true**, "Allow changes made on the AdGuard Home web interface to persist between service restarts"), `host`/`port` (deprecated in favour of `settings.http.address`), `settings`, `extraArgs`. With `mutableSettings = true`, preStart runs `AdGuardHome --check-config` on the existing file ("has the side effect of modifying the file at rest"), then `yaml-merge` of the on-disk YAML with the Nix-generated one, plus a `sed` hack to fix `protection_disabled_until` timestamps mangled by yaml-merge. With `false`, the generated file is copied over `$STATE_DIRECTORY/AdGuardHome.yaml` on every start (chmod 600). Assertion requires `settings.dns.bootstrap_dns` unless mutable. Runs `DynamicUser`, `StateDirectory = AdGuardHome` — local nixpkgs `nixos/modules/services/networking/adguardhome.nix`
- AdGuard Home's own docs: "any changes to the file will be lost because the running program will overwrite them" — edit only while stopped; removing an entry resets it to default — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration) (page itself is marked outdated in favour of the KB)
- `services.technitium-dns-server`: options only `enable`, `package`, `openFirewall`, `firewallUDPPorts`, `firewallTCPPorts`; ExecStart `technitium-dns-server $STATE_DIRECTORY`, `DynamicUser`, `StateDirectory = technitium-dns-server`. No settings option — local nixpkgs `nixos/modules/services/networking/technitium-dns-server.nix`
- `services.pihole-ftl`: `settings` (TOML → `pihole.toml`), `lists` (list of `{url, type = block|allow, enabled, description}`), `useDnsmasqConfig` (imports `services.dnsmasq.settings`), `privacyLevel`, `openFirewallDNS/DHCP/Webserver`, `queryLogDeleter.{enable,age,interval}` (systemd timer pruning the SQLite query DB). Lists are loaded via a `pihole-ftl-setup` oneshot through the **web API**, so assertions require the webserver to be enabled and `webserver.api.cli_pw = true`. Web UI is a separate `services.pihole-web` module. FTL and dnsmasq cannot both be enabled — local nixpkgs `nixos/modules/services/networking/pihole-ftl.nix`, `pihole-ftl.md`, `nixos/modules/services/web-apps/pihole-web.nix`
- NixOS manual text for pihole: the `pihole` script "has been patched to remove the reinstallation, update, and Dnsmasq configuration commands. In NixOS, Pi-hole's configuration is immutable and must be done with NixOS options." — local nixpkgs `pihole-ftl.md`
- Pi-hole v6.8: invalid `pihole.toml` values are reset to defaults — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases)
- Third-party declarative tooling for Technitium exists, e.g. an Ansible collection with cluster/join modules — [effectivelywild Ansible collection](https://effectivelywild.github.io/ansible-collection-technitium-dns/collections/effectivelywild/technitium_dns/technitium_dns_set_cluster_options_module.html)

### Inferences
- Declarativeness ranking: Blocky (pure) > AdGuard Home with `mutableSettings = false` (pure at restart, but UI edits silently vanish on next restart, and querylog/stats state persists) > Pi-hole (toml + lists declarative; groups/clients/domain-rules are SQLite state in gravity.db unless scripted via API) > Technitium (fully imperative; would need an API-driven oneshot or Ansible-style tooling to be reproducible).
- AdGuard Home with `mutableSettings = true` is the worst of both worlds for a Nix repo: yaml-merge semantics mean Nix list values replace/merge unpredictably with UI state.
- Technitium's DynamicUser + state dir means its config lives in `/var/lib/private/technitium-dns-server`; back that up.

### Gaps
- Did not verify whether NixOS has a VM test for each module (likely for adguardhome/blocky/pihole; not checked).
- Did not check Discourse for user-reported quirks beyond what the module source shows.

## 3. Local rewrites, wildcard records, conditional forwarding, split-horizon

### Takeaway
All four can do wildcard local records and conditional forwarding. Native per-client answers (split-horizon, e.g. LAN vs Tailscale 100.64.0.0/10) are cleanest in Blocky (`customDNS.clientMapping`, new in 0.38) and Technitium (Split Horizon app); AdGuard Home can approximate it with `$dnsrewrite` + `$client` filter rules; Pi-hole has no first-class per-client answers.

### Cited Findings
- AdGuard Home `filtering.rewrites`: list of `{domain, answer}`; domain may be a wildcard `*.example.com`; answer is IP, CNAME, or `A`/`AAAA` to keep upstream records. 1.0 fixed rewrites with trailing dots; 1.0.1 fixed rejection of multiple rewrites for the same domain — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration); [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- AdGuard Home per-domain upstreams: `[/domain/]upstream` (several upstreams per line since v0.107.41), `[//]` for unqualified names, `#` = default servers, more specific domains win; `local_ptr_upstreams` + `private_networks` for private reverse DNS — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration)
- AdGuard filter syntax: `$client` restricts a rule to IP/CIDR/persistent-client name (`~` to negate); `$ctag` by client tag; `$dnsrewrite` rules take priority; modifiers combine with commas, so `||example.com^$client=192.168.0.0/24,dnsrewrite=1.2.3.4` fits the documented syntax, but the docs give no example of that combination — [AdGuard DNS filtering syntax](https://adguard-dns.io/kb/general/dns-filtering-syntax/)
- Blocky `customDNS`: `mapping` (name→IP with subdomain matching, i.e. `example.one` also answers `*.example.one`), `clientMapping` (per-client answers keyed by client name, IP or CIDR), `zone` (zone-file content: A, AAAA, CNAME, TXT, SRV, HTTPS, SVCB), `rewrite`, `customTTL`, `filterUnmappedTypes`; `conditional.mapping` for per-domain resolvers with `rewrite` and `fallbackUpstream` — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- Blocky also supports per-client **upstream** groups (`upstreams.groups` keyed by client name with wildcards, IP or CIDR; `default` required) — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- Technitium: is a full authoritative server (zones, catalog zones, DNSSEC signing); Split Horizon app gained domain-to-group mapping for address translation in 14.3; conditional forwarder zones (with option to disable DNSSEC validation as a negative trust anchor, 15.5) — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md)
- Pi-hole: no source found this session documenting per-client DNS answers; local DNS records and conditional forwarding are dnsmasq-based and can be set through `services.pihole-ftl.settings` / `useDnsmasqConfig` — local nixpkgs `pihole-ftl.md`

### Inferences
- For "`*.arsfeld.one` → galactica LAN IP for LAN clients, Tailscale IP for 100.64.0.0/10 clients", Blocky's `customDNS.clientMapping` keyed by CIDR is the most direct declarative fit (requires ≥0.38; nixpkgs has 0.37 — would need an override or wait). Technitium's Split Horizon app does it but via UI/API state. In Pi-hole, dnsmasq `address=/example.one/IP` gives wildcards (dnsmasq semantics) but not per-client answers without separate instances/listeners.

### Gaps
- Did not fetch Technitium Split Horizon app docs for exact syntax (network→address mapping by client CIDR is its documented purpose but unverified here).
- Did not confirm whether `$dnsrewrite` + `$client` actually works in AdGuard Home 1.0 (docs do not show the combination).

## 4. Per-client identification and per-group filtering

### Takeaway
Technitium (Advanced Blocking app: per-network and per-listener groups, each with its own lists) and Blocky (`clientGroupsBlock`) offer real per-group blocklists. Pi-hole has groups (clients → groups → lists) in its DB. AdGuard Home identifies clients best (IP, CIDR, MAC, ClientID via DoH path / DoT/DoQ SNI) but lacks per-client list subscriptions — only per-client on/off of filtering, blocked services, upstreams, and `$client`/`$ctag` custom rules.

### Cited Findings
- AdGuard Home client identification: IP, CIDR, MAC (only if it's the DHCP server), ClientID for DoH (URL path `/dns-query/<id>` or, since v0.108.0-b.18, subdomain), DoT/DoQ (SNI subdomain; needs wildcard cert); URL-path ClientID beats SNI ClientID — [AdGuard Home wiki: Clients](https://github.com/AdguardTeam/AdGuardHome/wiki/Clients)
- AdGuard Home `clients.persistent` fields: `ids`, `tags`, `upstreams`, `name`, `uid`, `use_global_settings`, `filtering_enabled`, `ignore_querylog`, `ignore_statistics` — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration); 1.0 change: "Use global settings" now covers Protection only; blocked services have own switch; upstream and cache settings always editable per client — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- AdGuard Home docs describe per-client blocking only via custom rules with `client`/`ctag` modifiers, not per-client list subscriptions — [AdGuard Home wiki: Clients](https://github.com/AdguardTeam/AdGuardHome/wiki/Clients); a `$client`-modifier bug was fixed in 0.107.69 (30 Oct 2025) — search summary of [AdGuard versions page](https://adguard.com/en/versions/home/release.html) (secondary)
- AdGuard Home ECS: `edns_client_subnet.{enabled,use_custom,custom_ip}` controls sending ECS upstream — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration)
- Blocky: `clientLookup` (rDNS `upstream`, `singleNameOrder`, static `clients` name→IP); `blocking.clientGroupsBlock` assigns denylist/allowlist groups to clients; a client with only allowlist groups enters exclusive allow mode; `schedules`/`listSchedules` time-gate groups; `ecs.useAsClient` (identify client by ECS) and `ecs.forward` — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- Technitium Advanced Blocking app: `networkGroupMap` (client IP/CIDR → group) and `localEndPointGroupMap` (listener IP, IP:port, or DoT/DoH hostname like `user1.dot.example.com` → group); each group has `enableBlocking`, `blockAsNxDomain`, `blockingAddresses`, `allowed`/`blocked`, `allowListUrls`/`blockListUrls`, `allowedRegex`/`blockedRegex`, `regexAllowListUrls`/`regexBlockListUrls`, `adblockListUrls`, `allowTxtBlockingReport`; per-list overrides possible — [Advanced Blocking dnsApp.config](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/Apps/AdvancedBlockingApp/dnsApp.config)
- Pi-hole: group membership by client; v6.9 fixed MAC-less clients (WireGuard peers) staying in Default group until list reload; v6.8 fixed group/list changes not reaching clients until reload; v6.7 re-resolves client groups on events — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases)

### Inferences
- Tailscale clients appear to a LAN DNS server as 100.x source IPs only if they query over the tailnet; all four can match on that CIDR. Pi-hole's WireGuard-peer group fix in 6.9 is directly relevant to Tailscale-style clients.
- Technitium's endpoint-based grouping (DoT/DoH hostname → group) is the closest analogue to AdGuard's ClientID but with real per-group lists.

### Gaps
- Precedence between IP, CIDR, MAC and ClientID in AdGuard Home is not documented on the wiki page.
- Did not confirm whether Technitium supports DoH URL-path client identification.

## 5. Encrypted upstreams, serving encrypted DNS, DNSSEC, recursion

### Takeaway
AdGuard Home has the broadest protocol coverage (DoH incl. HTTP/3, DoT, DoQ, DNSCrypt upstream and server). Blocky supports DoH/DoT/DoQ upstreams and serves DoT/DoH(+HTTP/3) with its own DNSSEC validator. Technitium is a full recursive + authoritative server with DoT/DoH/DoH3/DoQ. Pi-hole speaks no encrypted protocol itself — pair it with cloudflared/dnscrypt-proxy/Unbound.

### Cited Findings
- AdGuard Home upstreams: plain, `tcp://`, `tls://` (DoT), `https://` (DoH), `h3://`, `quic://` (DoQ), `sdns://` stamps (DNSCrypt/DoH); `use_http3_upstreams`; server-side DNSCrypt via `port_dnscrypt`/`dnscrypt_config_file`; `enable_dnssec` only sets the DO bit upstream (i.e. relies on upstream validation); `upstream_mode` = `load_balance` / `parallel` / `fastest_addr` — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration); serves DoH/DoT/DoQ (ClientID section) — [AdGuard Home wiki: Clients](https://github.com/AdguardTeam/AdGuardHome/wiki/Clients); DDR SVCB responses — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- Blocky upstreams: tcp+udp, `tcp-tls` (DoT), `https` (DoH), `quic` (DoQ), `sdns://` stamps; `bootstrapDns`; serves `ports.dns`, `ports.tls` (DoT), `ports.https` (DoH, `dohPath`), `http3.enable` (DoH/3), `proxyProtocol`; built-in DNSSEC validator (`dnssec.validate`, trust anchors, NSEC3 iteration limits); not a recursive resolver — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/); validator had security fixes in 0.37/0.38 — [Blocky releases](https://github.com/0xERR0R/blocky/releases)
- Technitium: DoH/3 DoS fix (15.5), DoQ connection fix (15.0), DoH over Unix socket (15.3/15.4), DNSSEC validation fixes and negative trust anchors (15.5), recursion fixes (15.6) — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md)
- Pi-hole: "Pi-Hole by itself does not support using DNS over HTTPS or DNS over TLS"; official guides use cloudflared or dnscrypt-proxy on 127.0.0.1#5053 as upstream — [Pi-hole cloudflared guide](https://docs.pi-hole.net/guides/dns/cloudflared), [fullmetalbrackets guide](https://fullmetalbrackets.com/blog/using-dns-over-https-with-pihole) (community); FTL release notes mention no DoH/DoT — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases)

### Inferences
- For a recursive (no third-party upstream) setup: Technitium alone, or Blocky/AdGuard/Pi-hole in front of `services.unbound` (1.26.2 in nixpkgs).
- Serving DoT/DoQ with ClientIDs requires a wildcard cert; this fleet already has wildcard ACME certs on its Caddy hosts, which could be reused for AdGuard Home/Technitium.

### Gaps
- Did not verify whether Technitium serves DNSCrypt (believed not).
- No source checked on AdGuard Home doing its own DNSSEC validation vs only DO bit (wiki implies the latter).

## 6. Caching, performance, resources, logging and "why blocked" UI

### Takeaway
AdGuard Home and Technitium have full web UIs with query logs showing which rule/list blocked a query; Pi-hole v6 has the classic dashboard (separate `pihole-web` module on NixOS). Blocky has no built-in UI — it exposes an HTTP API, Prometheus metrics and query logs to SQL/CSV for Grafana. No credible 2026 benchmark comparing the four was found.

### Cited Findings
- AdGuard Home cache: `cache_size` (bytes), `cache_ttl_min/max`, `cache_optimistic` (serve stale while refreshing; 10s answer TTL), `cache_optimistic_answer_ttl`, `cache_optimistic_max_age`; querylog: `interval` 1h–8760h, `size_memory`, `ignored` (AdBlock syntax) — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration); 1.0 UI described as "significantly lighter and faster" — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- Blocky caching: `minTime`, `maxTime`, `maxItemsCount`, `cacheTimeNegative`, `exclude`, prefetching (threshold/window/item limit); `queryLog.type` = mysql/postgresql/timescale/sqlite/csv/csv-client/dnstap; `prometheus`, `ede.enable` (Extended DNS Errors), `rateLimit`, `rebindingProtection` — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/); 0.37 reduced per-query CPU/allocations and added `enableClientLabel` metric cardinality bounding — [Blocky releases](https://github.com/0xERR0R/blocky/releases)
- Technitium 15.6 added an explicit Cache Prefetch toggle; 15.6.2 made dashboard stats click through to filtered query logs; Advanced Blocking `allowTxtBlockingReport` returns a TXT blocking report — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md), [Advanced Blocking dnsApp.config](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/Apps/AdvancedBlockingApp/dnsApp.config)
- Pi-hole: `dns.cache.rrtype` option (6.5); live log ring buffer (6.8); NixOS `queryLogDeleter` timer prunes the query DB — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases); local nixpkgs `pihole-ftl.nix`

### Inferences
- Resource profile (general knowledge, not sourced this session): Blocky and AdGuard Home are single Go binaries; Technitium is .NET (higher baseline RAM); Pi-hole FTL is C (dnsmasq fork), very light. Treat as unverified.
- Blocky's `ede.enable` is the closest thing to "why was this blocked" for clients without a UI.

### Gaps
- No independent 2026 benchmarks (QPS, RAM with HaGeZi Pro/OISD big loaded) found.

## 7. Blocklist formats, allowlists, HaGeZi / OISD compatibility

### Takeaway
AdGuard Home has the richest syntax (full AdBlock DNS syntax with `$important`, `$badfilter`, `@@`, plus hosts and plain domains). Technitium supports domain, regex and AdBlock-format list URLs per group. Blocky supports hosts, plain domains, wildcards and regex (no AdBlock syntax documented). Pi-hole supports domain/hosts lists with regex entries and allow lists. Both HaGeZi and OISD publish formats usable by all four.

### Cited Findings
- AdGuard syntax: `@@` exceptions, `$important` overrides exceptions, `$badfilter` disables a rule (not for hosts-style rules), hosts-format and plain-domain lines supported (plain lines block the exact domain, not subdomains; `*.example.org` is parsed as Adblock-style); rules with unknown modifiers are ignored entirely — [AdGuard DNS filtering syntax](https://adguard-dns.io/kb/general/dns-filtering-syntax/); `filters`, `whitelist_filters`, `user_rules`, `filters_update_interval` (hours) — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/AdGuardHome/wiki/Configuration); 1.0.1 fixed "renaming a blocklist disables it" — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- Blocky: denylists/allowlists in groups; formats hosts, plain domains, wildcards, regex; allowlists override denylists; `blockType` (zeroIp/nxDomain/refused/custom IPs), `blockTTL`, `loading` (refresh, concurrency, `maxErrorsPerSource`); AdBlock syntax not mentioned — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- Technitium Advanced Blocking: `blockListUrls`, `regexBlockListUrls`, `adblockListUrls`, allow equivalents; update interval in hours or (since 14.3) minutes — [Advanced Blocking dnsApp.config](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/Apps/AdvancedBlockingApp/dnsApp.config), [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md)
- Pi-hole: NixOS `services.pihole-ftl.lists` entries have `type` block/allow; v6.9 changed TRE regex semantics (`{,n}` = `{0,n}`; some nested/back-reference patterns now rejected); v6.8 converts IDNs on lists to punycode — local nixpkgs `pihole-ftl.nix`; [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases)
- HaGeZi lists are a tiered DNS blocklist project — [hagezi/dns-blocklists](https://github.com/hagezi/dns-blocklists)

### Inferences
- HaGeZi publishes adblock, domains, wildcard, hosts, RPZ and dnsmasq variants (from memory of its README; not re-fetched): use adblock format for AdGuard Home/Technitium `adblockListUrls`, "wildcard domains" for Blocky, domains/hosts for Pi-hole, RPZ for Unbound/Technitium.
- Pi-hole 6.9's regex engine change could break existing custom regex entries — check before upgrading.

### Gaps
- Did not fetch HaGeZi or OISD format pages this session; format list above is unverified.

## 8. High availability across two instances

### Takeaway
Technitium has native clustering (v14+): primary/secondary config sync of settings, block/allow lists, apps, users, API tokens and catalog-zone zones, with each node answering DNS independently. Blocky can share cache and blocking state (e.g. a temporary disable) via Redis; config itself is just a file, so with Nix both instances are identical by construction. AdGuard Home and Pi-hole rely on third-party sync tools (adguardhome-sync, nebula-sync). With fully declarative Nix config, sync tools are largely unnecessary except to propagate runtime toggles.

### Cited Findings
- Technitium clustering: one primary, one or more secondaries; "nodes still work independently… Clustering feature only helps sync configuration"; config changes only while primary is online; "Promote To Primary" on a secondary if primary is lost; secondaries poll on a Config Refresh Interval plus notifications — [Technitium blog: clustering](https://blog.technitium.com/2025/11/understanding-clustering-and-how-to.html), [Ansible module docs](https://effectivelywild.github.io/ansible-collection-technitium-dns/collections/effectivelywild/technitium_dns/technitium_dns_set_cluster_options_module.html) (refresh 30–3600 s)
- Technitium syncs: Settings (cluster-scoped), Allowed, Blocked, Apps and their config, users/groups/permissions, API tokens, catalog-member zones (incl. DNSSEC private keys). Does not sync: zones outside the catalog, cache, logs, sessions, DHCP scopes. Requires HTTPS on admin service (self-signed auto-created), node-to-node TLS uses DANE-EE so TLS must terminate at each node — an HTTPS reverse proxy is **not supported** (TCP proxy OK); static IPs; dashboard can aggregate across cluster, logs are per node — [Technitium blog: clustering](https://blog.technitium.com/2025/11/understanding-clustering-and-how-to.html)
- Technitium cluster bugs fixed through 2026: session validation bypass when proxied (14.0.1), permission bypass (14.1), breaking API changes requiring all nodes upgraded together (14.1, 14.2), API token sync (15.0.1), config sync issues (15.6.2) — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md); a user needed `DNS_SERVER_DOMAIN` set so the secondary could reach the primary — [virtualizationhowto, May 2026](https://virtualizationhowto.com/2026/05/i-thought-my-technitium-dns-cluster-was-fixed-these-settings-were-the-real-problem) (via search summary)
- Blocky `redis`: syncs cache and blocking state across instances; supports Sentinel and file-based secrets; 0.36 made Redis connection recovery robust — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/), [Blocky releases](https://github.com/0xERR0R/blocky/releases)
- adguardhome-sync (bakito): origin → replica(s) over the AdGuard Home API; syncs general settings, filters, rewrites, services, clients, DNS config, DHCP config, theme, plus access lists, query log/stats config, protection status, TLS config (paths only); modes: one-shot, cron, API server, trigger file; replicas must be set up through the wizard first (or `autoSetup`) — [bakito/adguardhome-sync](https://github.com/bakito/adguardhome-sync)
- nebula-sync: Pi-hole v6.x only; `FULL_SYNC=true` uses Teleporter export/import; selective `SYNC_CONFIG_*` / `SYNC_GRAVITY_*`; community-maintained — [lovelaze/nebula-sync](https://github.com/lovelaze/nebula-sync)
- Neither `adguardhome-sync` nor `nebula-sync` was found in this nixpkgs revision's `pkgs/by-name` — local nixpkgs (grep)

### Inferences
- With Nix, running Blocky (or AdGuard Home with `mutableSettings = false`) on two hosts from the same module gives identical config without any sync daemon; Redis (Blocky) only adds shared cache + "disable blocking for 5 min" state. Both Blocky's DynamicUser and a Redis dependency would need `RestrictAddressFamilies` to allow the Redis transport (module only adds AF_UNIX for SQL query logs — verify for a Unix-socket Redis).
- adguardhome-sync on a declarative setup would fight Nix (replica's YAML is replaced on restart if immutable) — only meaningful with `mutableSettings = true`.
- Technitium clustering is the most featureful HA but is the antithesis of declarative config; the DANE/no-HTTPS-proxy rule conflicts with putting its admin UI behind this fleet's Caddy/Authelia gateway.
- Client-side HA in any case is just two resolver IPs handed out by DHCP / Tailscale DNS settings.

### Gaps
- Latest release versions/dates for adguardhome-sync and nebula-sync were not visible on the fetched pages.
- Did not verify whether Blocky Redis syncs query logs (it does not appear to; docs say cache + blocking state).

## 9. APIs (toggle blocking, temporary rules)

### Takeaway
All four expose HTTP APIs. AdGuard Home has a documented REST API (protection toggle with duration via `protection_disabled_until`, rules, clients). Blocky has a small REST API (enable/disable blocking with duration, refresh lists, query, flush cache). Technitium's HTTP API covers everything the UI does (now with Bearer tokens). Pi-hole v6 has a new REST API (`/api/...`) with sessions/app passwords.

### Cited Findings
- AdGuard Home persists a timed protection pause as `protection_disabled_until` (the NixOS module special-cases it in yaml-merge) — local nixpkgs `adguardhome.nix`; query log API panic fixes in 1.0.1 — [AdGuard Home releases](https://github.com/AdguardTeam/AdGuardHome/releases)
- Blocky exposes HTTP port `ports.http` for API/metrics; `pprof.enable` toggles `/debug` endpoints (0.36) — [Blocky configuration](https://0xerr0r.github.io/blocky/latest/configuration/), [Blocky releases](https://github.com/0xERR0R/blocky/releases)
- Technitium: `Authorization: Bearer <token>` supported since 15.0; `DNS_SERVER_AUTH_STATIC_SESSIONS` env var for predefined static API sessions (15.5) — [Technitium CHANGELOG](https://github.com/TechnitiumSoftware/DnsServer/blob/master/CHANGELOG.md)
- Pi-hole v6 API: `GET /api/config/_properties` (6.6.1), `/api/search/{domain}` partial regex (6.4), 405 + `Allow` on wrong method (6.7.1), session restrictions (6.9); NixOS loads lists via this API at startup — [Pi-hole FTL releases](https://github.com/pi-hole/FTL/releases); local nixpkgs `pihole-ftl.nix`

### Inferences
- Technitium's static-session env var is a hook for a declarative NixOS oneshot that pushes config via API with a sops-provided token.
- Blocky's API is enough for a Home Assistant "pause ad blocking" button; temporary custom rules are not supported at runtime in Blocky (config is a file) — unverified against API docs.

### Gaps
- Did not fetch Blocky's API reference (`/api/blocking/disable?duration=…`, `/api/lists/refresh`) or AdGuard's OpenAPI spec — endpoint names above for Blocky are from general knowledge, not sourced.

## 10. Newer / alternative contenders

### Takeaway
No new purpose-built ad blocker has displaced the big four. Credible alternatives are composable building blocks: Unbound or Technitium with RPZ, dnsdist (Lua-scripted), CoreDNS with external blocklist plugins, AdGuard's `dnsproxy`, and Hickory DNS (Rust), whose blocklist feature is aimed at logging/overriding rather than being a full ad-blocker.

### Cited Findings
- Hickory DNS (Rust) has an optional `blocklist` cargo feature in hickory-server 0.26.x; code comments say it is intended to allow log-only configurations and can also overwrite responses; loads blocklist files from a base directory — [hickory-server 0.26.1 blocklist.rs](https://docs.rs/crate/hickory-server/0.26.1/source/src/store/blocklist.rs)
- Unbound RPZ ad-blocking is used in practice (OpenWrt community thread, 2026) — [OpenWrt forum: Unbound RPZ](https://forum.openwrt.org/t/ad-blocking-with-unbound-response-policy-zones-rpzs/248152)
- nixpkgs has NixOS modules for `dnsdist`, `unbound`, `coredns` and packages for `hickory-dns`, `routedns`, `dnsproxy` — local nixpkgs `nixos/modules/services/networking/{dnsdist,unbound,coredns}.nix`, `pkgs/by-name/{hi/hickory-dns,ro/routedns,dn/dnsproxy}`

### Inferences
- `services.unbound` + RPZ (HaGeZi publishes RPZ) is the most declarative recursive option but has no UI, no per-client groups beyond Unbound's `access-control-tag` views, and no "why blocked" log beyond RPZ logging.
- None of the alternatives are worth it over Blocky if declarativeness is the top priority; over Technitium if HA + UI is.

### Gaps
- CoreDNS blocklist plugins (out-of-tree, require custom build) were not researched; nixpkgs `coredns` supports `externalPlugins` but that was not verified this session.
- dnsdist 2.x features (YAML config, blocking via Lua/RPZ) not researched.
- No search found a notable new Rust ad-blocking DNS server in 2026.
