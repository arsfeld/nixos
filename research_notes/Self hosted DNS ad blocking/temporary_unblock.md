# Temporarily unblocking tracking domains for web development on a self-hosted DNS ad blocker

Research date: 2026-12-13. Primary sources: AdGuard Home openapi.yaml and Go source, Blocky docs and Go source (main branch), Technitium APIDOCS.md, Pi-hole docs and forum, Tailscale `net/dns/resolver` source, Chromium blog by a Chromium engineer, and the blocklists themselves, downloaded and checked on 2026-12-13.

## 1. Global timed pause, per server

### Takeaway
All four servers have an API call that pauses blocking for a set time and turns it back on by itself. Blocky is the only one whose pause can also be limited to named list groups (`groups=`). The units differ: AdGuard Home takes milliseconds, Blocky a Go duration string, Pi-hole seconds, Technitium minutes.

### Cited Findings
- **AdGuard Home:** `POST /control/protection` takes the body `SetProtectionRequest {enabled: bool (required), duration: uint64}`. The spec describes `duration` as "Duration of a pause, in milliseconds. Enabled should be false." Pause for 10 minutes: `{"enabled":false,"duration":600000}`. — [AdGuard Home openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml)
- AdGuard Home's DNS config shows the pause as `protection_disabled_until` ("Protection is pause until this time. Nullable.", an RFC 3339 timestamp). — [openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml); [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/Adguardhome/wiki/Configuration)
- AdGuard Home authenticates with HTTP Basic (`securitySchemes: basicAuth`), or with `/control/login` (name and password), which returns a session cookie. — [openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml)
- **Blocky:** `GET /api/blocking/disable` takes the optional query parameters `duration` ("duration of blocking (Example: 300s, 5m, 1h, 5m30s)") and `groups` ("groups to disable (comma separated). If empty, disable all groups"). An unknown group returns 400. Other endpoints: `GET /api/blocking/enable`, `GET /api/blocking/status`, `POST /api/cache/flush`, `POST /api/lists/refresh`. — [Blocky docs: Interfaces](https://0xerr0r.github.io/blocky/latest/interfaces/)
- The Blocky source confirms per-group disable: `DisableBlocking(ctx, duration, disableGroups)` sets `s.disabledGroups` to the named groups, or to every blocking group when the list is empty, after checking each name against the configured groups. — [blocky resolver/blocking_resolver.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/resolver/blocking_resolver.go)
- The Blocky API docs mention no authentication for these endpoints. — [Blocky docs: Interfaces](https://0xerr0r.github.io/blocky/latest/interfaces/)
- **Pi-hole v6:** send `POST /api/dns/blocking` with the body `{"blocking": false, "timer": 300}` (timer in seconds). A Pi-hole staff member confirms it has to be a POST: a GET with query parameters does not work. Authentication is a session ID (`sid` header or `?sid=`), obtained from `/api/auth` with the password or an app password. — [Pi-hole Discourse: API call in v6 to disable pihole for a short time](https://discourse.pi-hole.net/t/api-call-in-v6-to-disable-pihole-for-a-short-time/70925); [Pi-hole Discourse: Pi-hole automation in Home Assistant](https://discourse.pi-hole.net/t/pi-hole-automation-in-homeassistant/74545)
- According to a staff reply, the Pi-hole timer lives only in memory, while the state is persisted to `pihole.toml` as `dns.blocking.active`. A forum report says changing the upstream DNS nulls the countdown timer, so a restart or a config change during a pause may leave blocking off. — [Pi-hole Discourse: Changing upstream DNS sets blocking countdown timer to null](https://discourse.pi-hole.net/t/changing-upstream-dns-sets-blocking-countdown-timer-to-null/87801)
- **Technitium:** `GET /api/settings/temporaryDisableBlocking?minutes=5` "temporarily disables the block lists and block list zones" and returns `temporaryDisableBlockingTill`. It needs the `Settings: Modify` permission and `Authorization: Bearer <token>`. `/api/user/createToken` creates a non-expiring API token for scripts. In a cluster the call is synced to every node. — [Technitium APIDOCS.md](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md)

### Inferences
- Blocky's `groups=` parameter gives the narrowest built-in timed pause of the four. With the trackers in their own denylist group (for example `trackers`, separate from `ads` and `malware`), `GET /api/blocking/disable?duration=15m&groups=trackers` opens analytics for 15 minutes and keeps ads and malware blocked.
- The other three have no built-in way to pause only some lists for a while. AdGuard Home and Pi-hole can get close with per-client settings (section 2).
- Blocky's unauthenticated API means anything that can reach its HTTP port can disable blocking. Keep that port on loopback or tailnet-only, or put it behind a reverse proxy with auth.

### Gaps
- I did not read the Pi-hole v6 OpenAPI spec directly; the body shape comes from staff and user forum posts. The docs built into each Pi-hole (`/api/docs`) are authoritative.
- Technitium's "Advanced Blocking" app (per-client blocking groups) was not researched. I could not confirm whether `temporaryDisableBlocking` also turns off that app's blocking.

## 2. Narrower options: a group or list, expiring allowlist entries, per-client settings, schedules

### Takeaway
None of the four servers has an allowlist entry with a built-in expiry. That has to be scripted: add the entry, wait, then delete it. The cleanest permanent design is per-client: a "dev" client or endpoint where trackers are allowed, while everything else stays blocked. AdGuard Home (ClientID over DoH/DoT, `use_global_settings` / `filtering_enabled` per client), Blocky (`clientGroupsBlock`) and Pi-hole (group management) all support this. Blocky can also put a list group on a time-of-day schedule.

### Cited Findings
- **AdGuard Home per-client settings:** a persistent client has `ids` ("IP, CIDR, MAC, or ClientID"), `use_global_settings`, `filtering_enabled`, `blocked_services` and `blocked_services_schedule` ("Sets periods of inactivity for filtering blocked services"). `/clients/update` changes a client at runtime. — [openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml)
- AdGuard Home ClientIDs come from the DoH path (`/dns-query/{ClientID}`) or from the TLS SNI, which needs `server_name` set. So one machine can use a "dev" ClientID endpoint with its own filtering. — [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/Adguardhome/wiki/Configuration)
- An AdGuard Home schedule is per weekday, in milliseconds from midnight, with an IANA time zone, and applies to blocked *services*, not to filter lists. — [openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml)
- **Blocky:** allowlist and denylist groups are assigned per client through `clientGroupsBlock`, and clients without an assignment use the `default` group. "Allowlists take precedence over denylists." A client whose groups contain only allowlists goes into exclusive allow mode, where only allowlisted domains resolve. — [Blocky docs: Configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- **Blocky schedules:** a list group can be bound to schedules with required `weekdays` and optional `start` and `end` (both or neither). A schedule can cross midnight, several schedules on one group combine with OR, and "If a list group has no schedule mapping, it is always active." — [Blocky docs: Configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- **Pi-hole:** group management can allowlist a domain for one group (one client), and "all remaining clients still see this domain as blocked". — [Pi-hole docs: Group management example](https://docs.pi-hole.net/group_management/example/)
- **Technitium:** Allowed Zones can be added and removed through the API (`/api/allowed/add?domain=…`, Delete Allowed Zone), and allowed zones can be flushed, imported and exported. — [Technitium APIDOCS.md](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md)

### Inferences
- A **temporary allowlist** is a script that adds the entry (Technitium `/api/allowed/add`, an AdGuard Home `@@||googletagmanager.com^` user rule through `/control/filtering/set_rules`, Pi-hole `/api/domains/allow/exact`, or Blocky with a pause of a `trackers` group instead) and schedules its removal, for example with `systemd-run --on-active=30m <remove-cmd>`, `at`, or a Home Assistant timer. A schedule that runs on the server survives the laptop going to sleep. Removing the entry does not shorten client-side caching of the *positive* answer; see section 5.
- The most robust setup for a developer is a **standing dev endpoint**: a ClientID such as `https://dns.example/dns-query/dev`, or a second Blocky client group keyed on the dev machine's tailnet IP, with the trackers group left out. Flipping one setting on that client (AdGuard Home `filtering_enabled`) is narrower than a global pause, which also unblocks every other device in the house.
- Blocky's denylists are configured per group, so the split `ads` / `trackers` / `security` groups that per-group disable needs is ordinary config. No server offers per-*list* toggles over the API except by editing the config: AdGuard Home `filtering/set_url` with `enabled:false` comes closest, but it is not timed.

### Gaps
- I did not verify the exact current Pi-hole v6 endpoint path for adding allowlist domains (`/api/domains/allow/exact/{domain}` is from memory and unverified). Check `/api/docs` on the instance.
- I did not confirm whether AdGuard Home's per-client `blocked_services_schedule` can be used to *unblock* during a window; the semantics are "periods of inactivity for filtering blocked services".

## 3. Which popular lists block GTM, GA, Meta, Segment and Hotjar

### Takeaway
I measured this directly on 2026-12-13. **googletagmanager.com** is blocked only by HaGeZi **Pro++** (and higher) and by **StevenBlack**. HaGeZi Light, Normal ("Multi") and Pro, and OISD small and big, all leave it resolvable. **google-analytics.com** (the whole domain, including `region1.` and `www.`) is blocked by every HaGeZi tier from Light up and by StevenBlack. OISD blocks only `ssl.google-analytics.com` and leaves `www.` and `region1.` resolvable. **analytics.google.com** is blocked by every list tested. **connect.facebook.net** (the Meta pixel) is blocked by none of them.

### Cited Findings
Method: downloaded HaGeZi `wildcard/*-onlydomains.txt` (light, multi = Normal, pro, pro.plus) and `tif`, OISD `domainswild2` (small, big) and the StevenBlack `hosts` file. Checked each domain and its parent domains (HaGeZi and OISD wildcard entries cover subdomains, StevenBlack entries are exact names). Sources: [HaGeZi dns-blocklists](https://github.com/hagezi/dns-blocklists) (e.g. [pro.plus-onlydomains](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro.plus-onlydomains.txt)), [OISD big](https://big.oisd.nl/domainswild2), [OISD small](https://small.oisd.nl/domainswild2), [StevenBlack hosts](https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts). The list versions were HaGeZi 2026.1213.0743 and OISD 202612131024.

| Domain | HaGeZi Light | Normal (Multi) | Pro | Pro++ | OISD small | OISD big | StevenBlack |
|---|---|---|---|---|---|---|---|
| www.googletagmanager.com | - | - | - | Y (via googletagmanager.com) | - | - | Y |
| googletagmanager.com | - | - | - | Y | - | - | Y |
| www.google-analytics.com | Y (via google-analytics.com) | Y | Y | Y | - | - | Y |
| region1.google-analytics.com | Y | Y | Y | Y | - | - | Y |
| ssl.google-analytics.com | Y | Y | Y | Y | Y | Y | Y |
| analytics.google.com | Y | Y | Y | Y | Y | Y | Y |
| region1.analytics.google.com | Y | Y | Y | Y | Y | Y | - |
| stats.g.doubleclick.net | Y (g.doubleclick.net) | Y | Y | Y (doubleclick.net) | Y | Y | Y |
| www.googleadservices.com | - | - | - | Y | - | - | Y |
| tagassistant.google.com | - | - | - | - | - | - | - |
| connect.facebook.net | - | - | - | - | - | - | - |
| cdn.segment.com | - | - | Y (segment.com) | Y | - | - | Y |
| api.segment.io | - | - | - | Y (segment.io) | - | - | Y |
| cdn-settings.segment.com | Y | Y | Y | Y | - | Y | Y |
| static.hotjar.com / script.hotjar.com | Y (hotjar.com) | Y | Y | Y | script. only | script. only | Y |
| www.clarity.ms | Y | Y | Y | Y | - | Y | Y |
| api-js.mixpanel.com / cdn.amplitude.com | Y | Y | Y | Y | - | Y | Y |
| us.i.posthog.com | - | - | - | - | - | - | - |
| plausible.io | - | - | Y | Y | - | - | - |
| js.sentry-cdn.com | - | - | Y | Y | - | - | - |

- The HaGeZi Light header: "This version shouldn't cause any real restrictions. Great if there's no admin around to unblock stuff for you". The Pro++ header: "more aggressive … might block a few legit domains by mistake … Ideally have an admin ready to unblock things that break." — [HaGeZi light-onlydomains.txt header](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/light-onlydomains.txt); [pro.plus-onlydomains.txt header](https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro.plus-onlydomains.txt)
- The HaGeZi README says error trackers (Sentry, Bugsnag and others) are blocked only "from the Pro version onwards", which matches the sentry-cdn.com row. — [HaGeZi dns-blocklists README](https://github.com/hagezi/dns-blocklists)
- OISD's header tagline is "Block. Don't break." — [OISD big](https://big.oisd.nl/domainswild2)
- Third-party evidence that blocking GTM breaks real sites: a 401k enrollment "Next" button stayed disabled until a googletagmanager request was allowed. — [DuckDuckGo privacy-configuration issue #1941](https://www.github.com/duckduckgo/privacy-configuration/issues/1941). The opposite view: googletagmanager.com also serves retargeting and ad scripts. — [Disconnect add-on review](https://addons.mozilla.org/ar/firefox/addon/disconnect/reviews/1352792/)

### Inferences
- OISD leaves googletagmanager.com, www.google-analytics.com and region1.google-analytics.com resolvable, which is consistent with its "Don't break" policy. It treats GTM (and the GA4 collect endpoints) as too breakage-prone to block. This is inferred from list contents. I found no OISD statement that calls GTM blocking a false positive.
- On HaGeZi Light, Normal or Pro, GTM loads (`gtm.js` from www.googletagmanager.com), but the GA4 hits (`region1.google-analytics.com/g/collect`, `www.google-analytics.com`) are blocked. GTM Preview would load and show tags firing, while no data arrives in GA4 DebugView. This is the most common confusing outcome for a developer. Only Pro++ and StevenBlack block GTM itself.
- None of the lists blocks the Meta pixel loader `connect.facebook.net`; blocking it is normally left to browser extensions (EasyPrivacy). DNS blocking matters less for Meta pixel debugging than for GA.
- To keep GTM and GA working permanently while using a HaGeZi list, the minimal allowlist is `googletagmanager.com`, `google-analytics.com` and `analytics.google.com` (plus `region1.analytics.google.com`), which hands back most of what Light and Normal block for Google. That is why a *timed* unblock is the better fit.

### Gaps
- I did not check AdGuard DNS filter, 1Hosts or the HaGeZi "Ultimate" tier.
- I found no HaGeZi or OISD issue thread specifically about GTM; searches turned up none. The "OISD considers GTM a false positive" claim is unverified beyond the list contents.
- List contents change daily. These results are a snapshot from 2026-12-13.

## 4. API automation: CLI, Home Assistant, iOS Shortcuts, bookmarklets

### Takeaway
Home Assistant has native timed-pause actions for AdGuard Home (`adguard.pause_protection`) and Pi-hole (`pi_hole.disable`). Blocky and Technitium need a `rest_command`. All four are one HTTP call, so a curl script, an iOS Shortcut ("Get Contents of URL") or HA all work. A bookmarklet works only for Blocky: its endpoints are plain GETs without auth. The others need a POST with a body or a bearer token, which a cross-origin bookmarklet cannot easily send.

### Cited Findings
- **Home Assistant, AdGuard Home:** the action `adguard.pause_protection` takes a required `duration` (for example `"00:30:00"`) and pauses every configured AdGuard Home instance. While paused, the Protection switch reads off, and turning it back on ends the pause early. — [HA: adguard.pause_protection](https://www.home-assistant.io/actions/adguard.pause_protection/); [HA AdGuard Home integration](https://www.home-assistant.io/integrations/adguard/)
- **Home Assistant, Pi-hole:** `pi_hole.disable` with `entity_id` and `duration` (`"00:30:00"`; `0` means until turned back on). The integration supports v6, which authenticates with an app password (Settings > Web Interface/API, Expert mode, "Configure app password"). — [HA: pi_hole.disable](https://www.home-assistant.io/actions/pi_hole.disable/); [HA Pi-hole integration](https://www.home-assistant.io/integrations/pi_hole/)
- A third-party HA integration for Pi-hole v6 also exists (`bastgau/ha-pi-hole-v6`). — [ha-pi-hole-v6 entity guide](https://raw.githubusercontent.com/bastgau/ha-pi-hole-v6/develop/docs/guide-explained-entities.md)
- An iOS Shortcut for Pi-hole v6 does authentication, then the POST. — [Paweł Grzybek: control Pi-hole 6 using Apple Shortcuts](https://pawelgrzybek.com/control-pi-hole-6-using-apple-shortcuts/); [Pi-hole Discourse: iOS shortcut to disable blocking in v6](https://discourse.pi-hole.net/t/ios-shortcut-to-disable-blocking-in-pi-hole-v6/73869)
- Auth requirements: AdGuard Home uses HTTP Basic ([openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml)); Pi-hole v6 a session `sid` from the password or an app password ([Pi-hole Discourse](https://discourse.pi-hole.net/t/api-call-in-v6-to-disable-pihole-for-a-short-time/70925)); Technitium a bearer token from `createToken` ([APIDOCS.md](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md)); Blocky has no documented auth ([Blocky Interfaces](https://0xerr0r.github.io/blocky/latest/interfaces/)).

### Inferences
Example one-liners, built from the cited API shapes and not run:
- AdGuard Home: `curl -u user:pass -X POST https://agh/control/protection -H 'content-type: application/json' -d '{"enabled":false,"duration":900000}'`, then `curl -u user:pass -X POST https://agh/control/cache_clear`.
- Blocky: `curl "http://blocky:4000/api/blocking/disable?duration=15m&groups=trackers"`, then `curl -X POST http://blocky:4000/api/cache/flush` (which only matters for cached positive answers; see section 5).
- Pi-hole v6: `SID=$(curl -s -X POST https://pihole/api/auth -d '{"password":"<app-pw>"}' | jq -r .session.sid)`, then `curl -X POST https://pihole/api/dns/blocking -H "sid: $SID" -d '{"blocking":false,"timer":900}'`.
- Technitium: `curl -H "Authorization: Bearer $TOKEN" "https://tdns:5380/api/settings/temporaryDisableBlocking?minutes=15"`.
- A Blocky bookmarklet such as `javascript:fetch('http://blocky.lan:4000/api/blocking/disable?duration=15m&groups=trackers',{mode:'no-cors'})` would fire the request from any page. Mixed-content rules block it from HTTPS pages if Blocky is on plain HTTP, and Chrome's Private Network Access checks may block requests from public sites to private IPs. Running it from an internal HTTPS page is the safer pattern. (Unverified.)
- For Blocky in HA, use `rest_command` with `url: http://…/api/blocking/disable?duration={{duration}}&groups=trackers`, plus a script with a duration field, to get a dashboard button.

### Gaps
- I found no first-party HA integration for Blocky or Technitium. Community ones may exist; not researched.
- The bookmarklet and Private Network Access behavior is not verified against current Chrome.

## 5. Propagation: what keeps serving the old blocked answer, and for how long

### Takeaway
Client-side caching of the blocked answer decides how long an unblock takes to land, and the server's blocked-answer TTL is what sets it. Defaults: **Pi-hole 2 s, AdGuard Home 10 s, Blocky 6 hours (!)**; for Technitium the docs show 30 s in an example response and I could not confirm the default. Blocky checks blocking *before* its cache, so a pause takes effect on the server immediately, but any client that already received the 0.0.0.0 answer keeps it for up to six hours unless `blockTTL` is lowered. Tailscale MagicDNS (100.100.100.100) does not cache forwarded answers. Chrome caches for at least 60 s, and longer when its built-in resolver sees a long TTL. Recommendation: set the blocked-answer TTL to 1 to 10 s on every server.

### Cited Findings
- **Pi-hole v6:** `dns.blockTTL` defaults to **2 seconds**: "FTL's internal TTL to be handed out for blocked queries". The docs warn that "large values may render whitelisting ineffective due to client-side caching of blocked queries." — [Pi-hole docs: FTL config file](https://docs.pi-hole.net/ftldns/configfile/)
- **AdGuard Home:** the code default is `BlockedResponseTTL: 10 // in seconds` in `internal/home/config.go`, described as "For how many seconds the clients should cache a filtered response." — [AdGuard Home internal/home/config.go](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/internal/home/config.go); [AdGuard Home wiki: Configuration](https://github.com/AdguardTeam/Adguardhome/wiki/Configuration). An older `filtering.go` comment says a value of 0 falls back to 3600. — [filtering.go at c64a36c](https://www.github.com/AdguardTeam/AdGuardHome/blob/c64a36c94d3714b6d2f798ebed95e992bbfe612d/internal/filtering/filtering.go)
- AdGuard Home has `POST /control/cache_clear` ("Clear DNS cache"). Optimistic cache (`cache_optimistic`) serves expired entries with a TTL of 10 s (60 s before v0.108.0-b.5). — [openapi.yaml](https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/openapi/openapi.yaml); [AGH wiki](https://github.com/AdguardTeam/Adguardhome/wiki/Configuration)
- **Blocky:** "Default Block TTL is **6 hours**", for the zeroIP, nxDomain and custom-IP block types. The default block type is `zeroIP`. Cache `minTime` and `maxTime` default to 0 (use the upstream TTL). — [Blocky docs: Configuration](https://0xerr0r.github.io/blocky/latest/configuration/)
- In Blocky's resolver chain the `blocking` resolver comes before `cachingResolver`, so blocked answers are made before Blocky's own response cache is consulted. `DisableBlocking` publishes a `BlockingEnabledEvent`, but the caching resolver does not subscribe to it. `FlushCaches` is a separate call (`POST /api/cache/flush`). — [blocky server/server.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/server/server.go); [blocky resolver/caching_resolver.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/resolver/caching_resolver.go); [blocking_resolver.go](https://raw.githubusercontent.com/0xERR0R/blocky/main/resolver/blocking_resolver.go)
- **Technitium:** `blockingAnswerTtl` is "The TTL value in seconds that must be used for the records in a blocking response. This is the TTL value that the client will use to cache the blocking response." The example settings response shows `30`. `/api/cache/flush` "clears all the DNS cache". — [Technitium APIDOCS.md](https://raw.githubusercontent.com/TechnitiumSoftware/DnsServer/master/APIDOCS.md)
- **Tailscale MagicDNS (100.100.100.100):** the forwarder in `net/dns/resolver/forwarder.go` has no response cache. Its only `dnscache` use is resolving DoH upstream hostnames. The resolver's caching is a *negative cache for local MagicDNS names* (`negative_cache_apple.go`, 10 s `negativeTTL`). Locally answered tailnet names get a 5 s TTL, lowered so that "anything cached downstream (e.g. mDNSResponder on macOS)" notices renames quickly. — [tailscale net/dns/resolver/forwarder.go](https://raw.githubusercontent.com/tailscale/tailscale/main/net/dns/resolver/forwarder.go); [tailscale net/dns/resolver/tsdns.go](https://raw.githubusercontent.com/tailscale/tailscale/main/net/dns/resolver/tsdns.go); [Tailscale: What is 100.100.100.100](https://tailscale.com/docs/reference/quad100)
- **Chrome/Chromium:** the host cache lasts "at least one minute". With the system resolver (getaddrinfo, which returns no TTL) entries are fresh for a fixed 60 s. With the built-in resolver or DoH, entries follow the response TTL with a 60 s minimum. A network change (Wi-Fi or VPN) marks all entries stale. Clear it with "Clear host cache" at `chrome://net-internals/#dns`. Keep-alive sockets act as another implicit cache layer. — [Eric Lawrence: Chromium's DNS cache](https://textslashplain.com/2022/03/31/chromiums-dns-cache)
- **Firefox:** `network.dnsCacheExpiration` defaults to 60 s, and reports say it is ignored under DoH (TRR). A bug open in Dec 2026 proposes honoring the SOA negative TTL for DoH. — [Mozilla support 1409033](https://support.mozilla.org/fa/questions/1409033); [Mozilla support 1409038](https://support.mozilla.org/ar/questions/1409038); [Bugzilla 2049173](https://bugzilla.mozilla.org/show_bug.cgi?id=2049173)
- **OS caches:** macOS `sudo dscacheutil -flushcache; sudo killall -HUP mDNSResponder`; systemd-resolved `sudo resolvectl flush-caches`; nscd `systemctl restart nscd`. — [Linuxize: flush DNS cache](https://linuxize.com/post/how-to-clear-the-dns-cache/); [phoenixNAP](https://phoenixnap.com/kb/how-to-flush-dns-cache)

### Inferences
- **The time an unblock takes is roughly the largest of the server's blocked-answer TTL (as cached by OS and browser), Chrome's 60 s minimum, and any open keep-alive socket.** With Pi-hole or AdGuard Home defaults, a fresh tab works within about 1 minute without flushing anything, and a click on "Clear host cache" (plus "Flush socket pools") makes it immediate. With Blocky's default `blockTTL: 6h`, a device that already looked up `www.googletagmanager.com` while blocked may keep `0.0.0.0` until its OS and browser caches expire. Chrome treats its own cache as stale on network change and caps the system-resolver path at 60 s, but systemd-resolved and mDNSResponder honor the 6 h TTL. **Set `blocking.blockTTL: 5s` (or 1m at most) in Blocky before relying on timed disables.**
- Re-blocking has the same lag in the other direction: after the pause ends, clients that got a positive answer keep using the real IP until the upstream record's TTL runs out (GA and GTM records typically have short TTLs, but they are not controllable). A server cache flush on re-enable (AGH `/control/cache_clear`, Blocky `/api/cache/flush`, Technitium `/api/cache/flush`) affects only the server's positive cache; for blocked domains it changes nothing, because blocking is decided before the cache in Blocky and per query in the others.
- MagicDNS adds no cache delay for forwarded names, so a tailnet client that uses 100.100.100.100 sees the blocker's answer as is. The OS resolver behind it (mDNSResponder or systemd-resolved) still caches per TTL.
- **Browser DoH bypass:** if Chrome or Firefox has "Secure DNS" or DoH pointed at a public resolver, the self-hosted blocker never sees the queries. Blocking and unblocking then have no effect, and the developer's "it works for me" may not reflect what the blocker does to other users. Chrome's automatic DoH upgrade only switches when the system resolver is a known DoH-capable provider, so a LAN or tailnet IP resolver is normally left alone. (Not re-verified for 2026.)
- Recommended blocked-answer TTL: **1 to 10 s** (Pi-hole's 2 s and AGH's 10 s defaults are fine). Blocked answers cost nothing to recompute, and a long TTL buys nothing except slow unblocks.

### Gaps
- I did not verify whether AdGuard Home or Pi-hole FTL store blocked answers in their own response cache. AGH has `/control/cache_clear`, and Pi-hole FTL re-checks gravity per query, but neither was confirmed from source. Flushing after a toggle is a cheap safeguard.
- iOS DNS cache behavior: no reliable source found. Toggling airplane mode or Wi-Fi is the folk remedy, and it also invalidates Chrome's cache on network change.
- Chrome negative-cache behavior for 0.0.0.0 answers versus NXDOMAIN was not documented in the sources found.
- Technitium's actual default `blockingAnswerTtl` is unconfirmed (30 s appears only in an example).

## 6. Non-DNS alternatives for development

### Takeaway
For day-to-day analytics debugging, the least disruptive options avoid DNS entirely. Use a separate browser profile, or a tailnet-only "dev" resolver endpoint with trackers allowed, and debug GTM with Tag Assistant (tagassistant.google.com, which no tested list blocks). Server-side GTM on a first-party subdomain (for example `sgtm.example.com`) is not on any blocklist, so it removes the problem for the collection path.

### Cited Findings
- GTM Preview now starts from `tagassistant.google.com`, which replaced the old cookie-based preview. It opens two windows (the Tag Assistant window and the tested page) and works without third-party cookies or extensions. Debug UI appears only in the browser that enabled preview, or through a shared preview URL. The "include debug signal in URL" parameter can break some sites and can be unchecked. — [Google Tag Assistant help 10042782](https://support.google.com/tagassistant/answer/10042782); [Simo Ahava: New preview mode in GTM](https://www.simoahava.com/analytics/new-preview-mode-google-tag-manager/)
- Server-side GTM preview runs against the tagging server's own domain: `sgtm.example.com?id=…&gtm_auth=…&gtm_preview=…`. — [Google: Set up a private preview server](https://developers.google.com/tag-platform/tag-manager/server-side/cloud-run-preview-tagging-servers); [Google: SST fundamentals, testing](https://developers.google.com/tag-platform/learn/sst-fundamentals/6-testing)
- `tagassistant.google.com` is on none of the seven lists tested (section 3 table, from the lists linked there).

### Inferences
- A client-side GTM preview still has to load `www.googletagmanager.com/gtm.js` (with `gtm_debug` parameters) and, for GA4 DebugView, reach `*.google-analytics.com` and `*.analytics.google.com`. So on HaGeZi Pro++ or StevenBlack, preview is fully broken. On HaGeZi Light, Normal or Pro, preview loads but GA4 hits are dropped. A first-party sGTM proxy avoids both for the hits, but `gtm.js` is still loaded from Google unless it is also proxied.
- **A separate Chrome profile** does not avoid DNS blocking, because the profiles share the OS resolver. It does isolate extensions (uBlock Origin) and cookies. To bypass the blocker for one profile only, set that profile's Secure DNS to a custom DoH resolver: a public one, or better, a dedicated "dev" ClientID endpoint on AdGuard Home (`https://agh/dns-query/dev`) with filtering off for that ClientID. This is a durable per-app DNS bypass that leaves every other app blocked. Chrome Secure DNS is per browser, not per profile, unless policies differ, so this needs checking. (Unverified.)
- Browser extensions (uBlock Origin "disable on this site") act on a separate layer from DNS. Disabling uBO does not unblock DNS, and unblocking DNS does not disable uBO; a developer may need both.
- A **Tailscale exit node** sends traffic through another host, but DNS still goes through MagicDNS and the configured global nameservers unless the exit node's DNS is used. It is a poor fit for this purpose compared with the per-client or ClientID approach. A `curl --resolve` or `/etc/hosts` entry for `www.googletagmanager.com` is a quick per-machine bypass, but it pins an IP that Google rotates.

### Gaps
- I found no official Google list of domains that GTM Preview or Tag Assistant needs; the domains above come from the preview URL shape and typical GA4 endpoints.
- I did not verify Chrome's per-profile Secure DNS behavior or the effect of Private Network Access on bookmarklets in 2026.
