# Tailscale-side mechanics and pitfalls for a self-hosted ad-blocking tailnet resolver (as of Dec 2026)

Source note: the code citations below were read from `tailscale/tailscale` **main as of 2026-12-13** (`net/dns/resolver/forwarder.go`, `net/dns/resolver/tsdns.go`, `net/dns/publicdns/publicdns.go`, `types/dnstype/dnstype.go`). `forwarder.go` was changed as recently as 2026-12-05 and 2026-12-07 (UDP truncation fix, TCP-timeout refactor). Details such as the REFUSED/SERVFAIL "hold" and arbitrary-DoH bootstrap support are recent and may not be in every client version deployed on the fleet (iOS/macOS App Store builds lag). Treat line-level behavior as version-dependent.

## 1. How the forwarder chooses between multiple global nameservers

### Takeaway
All configured global nameservers that are plain IPs (like two tailnet 100.x addresses) are queried **in parallel, at the same instant, and the first successful answer wins**. There is no ordered primary/fallback. One resolver being down does not stall queries as long as the other answers. Both resolvers must give the same answers, because whichever replies first is used.

### Cited Findings
- Tailscale docs: Tailscale "can't guarantee the order you specify"; depending on settings and OS it either proxies all queries, "querying every nameserver in parallel and using the fastest response", or defers to the OS. For order-dependent setups it suggests split DNS or conditional forwarding on your own resolver. — [Tailscale KB: DNS in Tailscale](https://tailscale.com/kb/1054/dns)
- Code: `forwardWithDestChan` starts one goroutine per resolver (`for i := range resolvers { go func(rr *resolverAndDelay) {...}`). Each waits only its own `startDelay`, then calls `f.send`. The first value on `resc` is returned to the client (`case v := <-resc: return deliverSuccess(v)`). — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Code: `resolversWithDelays` gives a non-zero `startDelay` only to IPs of **well-known public providers**: DoH is tried first, plain UDP gets `dohHeadStart = 500ms`, and a provider's second IP gets another `wellKnownHostBackupDelay = 200ms`. Any other IP, such as a self-hosted 100.x resolver, gets `startDelay` 0, so both self-hosted resolvers start at once. — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Code: each upstream query is a UDP/TCP race. TCP is started if UDP has not answered after `udpRaceTimeout = 2 * time.Second`. `defaultTCPQueryTimeout = 5 * time.Second` (it "matches the default 5sec timeout of the 'dig' utility"). — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Code (recent): REFUSED and SERVFAIL count as soft errors. When one upstream returns them, the forwarder holds that answer for up to `rcodeHoldGrace` (= `udpRaceTimeout`, 2 s) after the last resolver started, "in case a healthier one answers". If every resolver errors, the client gets the held upstream response or a synthesized SERVFAIL. — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Code: if no resolver answers before the query context ends, the forwarder marks the `dnsForwarderFailing` health warnable, naming all resolver addresses. That warning shows up in `tailscale status`/the client UI. — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Tailscale docs recommend more than one global nameserver for redundancy. They also warn that "mixing providers with different content restrictions can bypass explicit content filtering." — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- The NextDNS KB repeats the warning: don't add another global nameserver alongside NextDNS, because denied queries "could be answered by other nameservers." — [Tailscale KB: NextDNS](https://tailscale.com/kb/1218/nextdns)

### Inferences
- With galactica and basestar both listed, each query goes to both. The client takes whichever answers first, normally galactica when the client is at home and possibly basestar elsewhere. Neither resolver is preferred.
- A dead resolver (host down, or WireGuard path unreachable) costs nothing as long as the other one answers: its goroutine just loses the race. A resolver that answers **REFUSED or SERVFAIL** (for example, upstream broken but the daemon still up) can add up to about 2 s of latency per query on recent clients, while the forwarder waits for a better answer. Older clients may return the error immediately.
- An NXDOMAIN or 0.0.0.0 "blocked" answer is a normal successful response, not a soft error, so it wins the race if it arrives first. **The two instances' blocklists, allowlists and rewrites (including `*.arsfeld.one`) must be identical.** If they drift, ads leak through or rewrites work only some of the time. Config-as-code (one NixOS module imported by both hosts) fits this well.
- Every client query hits both resolvers, so each one's query log shows only part of what each client resolved.

### Gaps
- No Tailscale doc states the overall per-query timeout the OS stub resolver applies on top of the forwarder (it varies by platform).
- Not verified which client versions on iOS/macOS include the REFUSED/SERVFAIL hold logic.

## 2. Caching, TTLs, and which client identity the upstream sees

### Takeaway
MagicDNS (100.100.100.100) runs **locally inside each device's own tailscaled**. It does not cache forwarded answers, and it passes upstream TTLs through unchanged. Because each device's own tailscaled makes the upstream query over WireGuard, a self-hosted resolver at a tailnet IP sees **each client's own 100.x address** as the source. That makes per-client rules and logs possible, as long as nothing in between NATs the traffic (containers, userspace networking).

### Cited Findings
- Code: `forwarder.go` has no response cache. Its only cache-like structures are the DoH HTTP-client map (`dohClient map[string]*http.Client`) and a `dnscache.Dialer` used to dial DoH hosts, plus a scheme-handler cache. Responses are returned as raw bytes from upstream (`Response{Bs: ...}`). The only change made to them is truncation/TC handling for oversized UDP answers (`checkResponseSizeAndSetTC`). — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Code: locally generated MagicDNS answers use `defaultTTL = 5 * time.Second` (kept short so that OS caches such as mDNSResponder pick up node renames quickly) and `negativeTTL = 10 * time.Second`. `tsdns.go` keeps a `negativeCache` that only tracks authoritative NXDOMAINs for MagicDNS names, not forwarded responses. — [tsdns.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/tsdns.go)
- Code: the forwarder records the querying client's address (`src: query.addr`) for logging. The upstream query itself is sent by tailscaled on the device, using `SystemDial` or `UserDial` (the latter when the `UserDialUseRoutes` control knob is set, so tailnet routes are honored). — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Community: a Pi-hole user reports that queries appear in logs "by Tailnet IP" of each device. — [Pi-hole discourse: Tailscale hostnames in Pi-hole](https://discourse.pi-hole.net/t/how-to-show-tailscale-hostnames-in-pihole/80603)
- Community counter-case: an Unraid user running AdGuard Home in Docker found the query log shows every Tailscale query as 127.0.0.1. — [search summary of Unraid forum, via search results](https://forums.unraid.net/profile/270937-tem_invictus/) (low-quality source)
- Community: when the DNS traffic crosses a **subnet router**, client IPs are masqueraded to the router's IP unless `--snat-subnets-route=false`. — [Lawrence Systems forum](https://forums.lawrencesystems.com/t/overlay-network-tailscale-headache-solved/26941)
- NextDNS integration sends per-device metadata ("device name, OS, Tailscale IP, and Tailscale node ID") unless `nextdns:no-device-info` is set as a node attribute. — [Tailscale KB: NextDNS](https://tailscale.com/kb/1218/nextdns)

### Inferences
- Caching happens in the OS stub (systemd-resolved, mDNSResponder) and in the self-hosted resolver, not in tailscaled. The resolver's TTL settings (for example, a short TTL on `*.arsfeld.one` rewrites) therefore reach clients unchanged.
- This differs from the current ControlD setup: there each device's tailscaled speaks DoH directly to ControlD. With the self-hosted design, each device sends plain DNS over WireGuard to 100.x:53. That is encrypted on the wire by WireGuard, so DoH is unnecessary.
- To get per-client attribution, run the resolver on the host network namespace, or have it bind the host's tailscale0 address, with kernel-mode tailscaled (as on galactica and basestar). A podman container with port-publishing usually keeps the source IP for UDP via netavark DNAT, but slirp/pasta or userspace networking may rewrite it. This was not verified for this fleet.
- The resolver can map 100.x addresses to names, for example with AdGuard Home "persistent clients" or a reverse lookup against MagicDNS. That works because tailnet IPs are stable per node.

### Gaps
- No official Tailscale doc explicitly states "the upstream sees the client's own tailnet IP". The statement above is inferred from the per-device architecture and from community reports.
- Whether the iOS/macOS network-extension tailscaled sources forwarded queries from the device's 100.x address in every mode was not verified from source.

## 3. Self-hosted DoH URLs as global nameservers; platform support; NextDNS/ControlD per-device identity

### Takeaway
The admin console only accepts **IP addresses** for custom nameservers. DoH is used automatically only for a built-in list of public providers, matched by IP (plus NextDNS and ControlD profile handling). An arbitrary `https://…/dns-query` URL can be pushed through the API. Current clients will dial it only if the host is an IP literal or the config carries a bootstrap IP, and the console exposes neither. For a resolver on a tailnet IP this does not matter: list the 100.x IPs; WireGuard already encrypts the traffic.

### Cited Findings
- Tailscale docs: "For public global nameservers, Tailscale automatically uses DoH." The docs don't say DoH applies to custom or self-hosted nameservers. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- Open feature request #15724 (opened 2025-04-17, still **open** as of its last update on 2026-10-03): "Allow setting custom DoH address for Global Nameserver". Comment (2025-08): "Currently, 'custom' DoH is only supported with ControlD and NextDNS." Comment (2026-04-09): an `https://` DoH URL can be set through `POST /api/v2/tailnet/-/dns/nameservers`; it then shows in the UI but cannot be edited there. A Tailscale employee (Erisa) explained that this only worked for Mullvad because "that list ... is the list of IPs which automatically upgrade to DoH." Comment (2026-10-03): entering `https://dns.controld.com/<preset>` for non-mapped Control D presets "doesn't work either". — [GitHub issue #15724](https://github.com/tailscale/tailscale/issues/15724)
- Code (main): `send()` handles `https://` resolvers through `getDoHClientForResolver`. Known providers are dialed at hard-coded IPs (`publicdns.DoHIPsOfBase`). Others work only "when the resolver carries a bootstrap resolution, or when the URL's host is an IP literal, since we cannot resolve the DoH server's own name through DNS without recursing through ourselves". Otherwise the error is `cannot dial https:// resolver %q: no known IPs or bootstrap resolution`. `tls://` (DoT) is "not supported yet". — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go); [dnstype.go](https://github.com/tailscale/tailscale/blob/main/types/dnstype/dnstype.go)
- `dnstype.Resolver.BootstrapResolution` is documented as "an optional suggested resolution for the DoT/DoH resolver, if the resolver URL does not reference an IP address directly." — [dnstype.go](https://github.com/tailscale/tailscale/blob/main/types/dnstype/dnstype.go)
- `publicdns.go` special-cases `nextDNSBase = "https://dns.nextdns.io/"` (profile IDs derived from NextDNS IPv6 ranges) and `controlDBase = "https://dns.controld.com/"` (dialed at Control D's fixed anycast IPs). It also maps Control D free resolvers `76.76.2.x`/`76.76.10.0` to `https://freedns.controld.com/p0` etc. — [publicdns.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/publicdns/publicdns.go)
- NextDNS setup: pick "NextDNS" in Add nameserver and enter the profile's IPv6 address ("One NextDNS IPv6 address will automatically add all IPv6 addresses for that profile"). Requires Tailscale v1.32+. NextDNS can't be a split DNS server. Per-device metadata is sent unless disabled. — [Tailscale KB: NextDNS](https://tailscale.com/kb/1218/nextdns)
- A user notes that an IPv6-only nameserver list triggers the admin warning "Missing IPv4 nameservers ... Some devices may not be able to resolve DNS queries without an IPv4 fallback." — [GitHub issue #15724](https://github.com/tailscale/tailscale/issues/15724)

### Inferences
- The forwarder is the same Go code on Linux, macOS, iOS and Android, so DoH-upgrade behavior should not differ by platform. Only rollout timing differs. Per-device identity to a DoH provider exists only through the NextDNS integration (and, by URL path, ControlD profiles). A self-hosted resolver doesn't need it, because it sees the source 100.x IP (section 2).
- Using a self-hosted `https://dns.arsfeld.one/dns-query/<client>` URL as the tailnet nameserver is not viable through the console today, and there is no reason to prefer it over 100.x:53.

### Gaps
- Could not confirm whether the control plane ever populates `BootstrapResolution` for admin-configured nameservers. The code comment says arbitrary DoH is "typically [for] enterprise resolvers recovered from the OS's base configuration", which suggests it is not a supported admin-console path.

## 4. Split DNS vs global for arsfeld.one

### Takeaway
A restricted (split DNS) nameserver handles only its domain. Ad blocking needs the resolvers to be **global** nameservers with Override on. Split DNS could be used on its own to send only `arsfeld.one` to galactica and basestar, but then ad blocking would still depend on a separate global resolver.

### Cited Findings
- "A restricted nameserver applies only to queries matching a specific search domain." Example: 1.1.1.1 for example.com handles only `*.example.com`. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- Code: routes are sorted "from longest prefix to shortest", and `f.resolvers(domain)` selects the most specific suffix route. With no resolver for a name, the forwarder answers SERVFAIL ("no upstream resolvers set, returning SERVFAIL"). — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Tailscale suggests split DNS where order matters. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- Override off (default): devices "prefer their local DNS settings and only use the tailnet's DNS servers when needed". Override on: devices "ignore their local DNS settings and always use the global nameservers". Every device must be able to reach the nameservers (an ACL or grant that blocks it breaks resolution). — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)

### Inferences
- Recommended shape: galactica and basestar as **global** nameservers with Override on, with the `*.arsfeld.one → 100.118.254.136` rewrite living in the resolver config. Optionally also add a split DNS route for `arsfeld.one` pointing at the same two IPs. That route keeps `arsfeld.one` resolving through them even when Override is off on a device, or (with "Use with exit node") while an exit node is in use.
- Tailnet ACL/grants must allow every client to reach udp+tcp/53 on both resolver nodes. Check this against the tailnet policy, which lives outside this repo.

### Gaps
- None material.

## 5. Bootstrapping, circularity, boot ordering, exit nodes, Override off

### Takeaway
Resolver hosts must not use MagicDNS themselves (`--accept-dns=false`). The resolver should not depend on tailscale0 existing at bind time. When a client uses an exit node, DNS goes to the **exit node's** resolver unless each nameserver has **"Use with exit node"** enabled. This matters here because galactica serves PIA exit slots.

### Cited Findings
- Pi-hole guide: run `sudo tailscale up --accept-dns=false` on the DNS host "since the Raspberry Pi is the DNS server". Pi-hole must listen on the Tailscale interface ("Permit all origins"). — [Tailscale KB: Pi-hole](https://tailscale.com/kb/1114/pi-hole)
- Exit nodes: a device using one "also uses that exit node as its DNS resolver for all domains, regardless of your global or split DNS nameservers". "A nameserver that's only reachable from the device's local network can stop resolving while the exit node is in use." "To keep a specific nameserver working for devices that use an exit node, enable its Use with exit node setting." — [Tailscale docs: Use an exit node](https://tailscale.com/docs/features/exit-nodes/use)
- Code: `dnstype.Resolver.UseWithExitNode` "designates that this resolver should continue to be used when an exit node is in use. Normally, DNS resolution is delegated to the exit node". The exit-node path is DNS-over-HTTP to `http://node-address:port/path` via PeerAPI over WireGuard. — [dnstype.go](https://github.com/tailscale/tailscale/blob/main/types/dnstype/dnstype.go); [forwarder.go `send` http:// branch](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- A user report (issue #15724, 2026-04): AdGuard DNS IPs as global nameservers with Override and "Use with exit node" worked without an exit node. Using a Mullvad exit node broke it, because the AdGuard IPs are not DoH-mapped. — [GitHub issue #15724](https://github.com/tailscale/tailscale/issues/15724)
- Code: on a cloud VM with no global resolvers, tailscaled falls back to the cloud provider's resolver (`cloudResolvers()`, `cloudenv.Get().ResolverIP()`). Routes from that fallback are flagged `ambient`. — [forwarder.go (main)](https://github.com/tailscale/tailscale/blob/main/net/dns/resolver/forwarder.go)
- Override off: devices prefer local DNS and only use tailnet DNS "when needed". Off-tailnet (Tailscale disconnected), devices use the local network's DNS. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns); [Tailscale KB: Pi-hole](https://tailscale.com/kb/1114/pi-hole)

### Inferences
- **Circularity:** if galactica or basestar accepted tailnet DNS, their own lookups (including the resolver's upstream DoH bootstrap) would loop back through MagicDNS to themselves or each other. If both resolvers were down, nothing could recover. Set `--accept-dns=false` on both resolver hosts (in NixOS, `services.tailscale.extraUpFlags`/`extraSetFlags`), and give the resolver daemon hard-coded upstream IPs or bootstrap IPs.
- **Fleet-wide side effect:** with Override on, *every other* host (raider, pegasus, blackbird and the rest) resolves everything, including `cache.arsfeld.dev`, github.com and `niks3.arsfeld.dev`, through these two resolvers. An over-broad blocklist entry can therefore break deploys or substitution. Allowlist infra domains. The parallel-race design (section 1) means one resolver down is harmless, but a bad shared blocklist hits both at once.
- **Boot ordering:** a resolver bound specifically to 100.x will fail to start if tailscaled has not yet configured tailscale0. Options: bind 0.0.0.0/:: and rely on the firewall (CLAUDE.md notes tailscale0 is a trusted interface fleet-wide, so tailnet peers reach it while the public side stays closed), or use IP_FREEBIND, or order the unit `After=tailscaled.service` with a retry. Binding 0.0.0.0 is simplest. The firewall then becomes the security boundary on basestar (see section 8).
- **Exit nodes in this fleet:** galactica's PIA exit slots, and basestar's exit node (`tailscale-exit-node.nix`), are themselves exit nodes. A client using a PIA slot would get DNS from that slot's tailscaled, i.e. the PIA namespace's resolver, so **no ad blocking**, unless both nameservers have "Use with exit node" on. The 100.x resolvers stay reachable over the tailnet while an exit node is in use (tailnet routes are not sent to the exit node), so enabling the toggle should be safe. Not verified on this fleet.
- **Exit-node privacy trade-off:** with "Use with exit node" on, DNS queries leave via galactica's or basestar's resolver upstream, not via the exit node's country. DNS-based geo (CDN steering) then reflects the resolver's upstream location rather than the exit country. ECS behavior depends on the resolver's upstream.

### Gaps
- No Tailscale doc covers boot-order recommendations for a resolver bound to tailscale0.
- Not verified how the PIA-namespace userspace tailscaled exit nodes answer PeerAPI DNS for clients.

## 6. Home LAN devices without Tailscale (TP-Link Deco DHCP DNS) and split-horizon `*.arsfeld.one`

### Takeaway
Non-Tailscale LAN devices cannot reach 100.x addresses, so the LAN path must hand out galactica's **LAN IP** as DNS, and `*.arsfeld.one` must resolve to galactica's **LAN IP** for those clients. Tailscale clients at home that get the 100.x answer will usually reach galactica over a direct LAN WireGuard path. That costs little, but it adds encryption overhead and depends on tailscaled being up.

### Cited Findings
- Off-tailnet (and non-Tailscale) devices "use the DNS server set up on the local network, such as your home router." — [Tailscale KB: Pi-hole](https://tailscale.com/kb/1114/pi-hole)
- Unless nameservers are public or on Tailscale IPs, "you probably need to configure subnet routing" so devices can reach them. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- When DNS crosses a subnet router, client IPs are SNATed unless `--snat-subnets-route=false`. — [Lawrence Systems forum](https://forums.lawrencesystems.com/t/overlay-network-tailscale-headache-solved/26941)

### Inferences
- Split-horizon by source address: answer `*.arsfeld.one` with the LAN IP when the query comes from the LAN subnet, and with 100.118.254.136 for 100.64.0.0/10 sources. That gives LAN-only devices a reachable address and lets tailnet clients work anywhere. A single answer (always 100.x) breaks non-Tailscale devices. A single answer of the LAN IP breaks remote tailnet clients, unless galactica advertises the LAN subnet as a subnet route and clients accept routes.
- The speed difference for Tailscale clients at home (LAN IP vs direct WireGuard to 100.x) is likely small for browsing but measurable for large media transfers, because of WireGuard userspace or kernel crypto. Not measured here.
- With Override on, a Tailscale device at home always uses the tailnet resolvers. It sees the 100.x answer even on the LAN, because the source is its 100.x address.

### Gaps
- No primary source was gathered on TP-Link Deco's custom DHCP DNS option (whether it can hand out a LAN IP inside its own subnet, IPv6 RDNSS behavior, fallback secondary). The report writer should rely on the router-specific research note if one exists.
- No benchmark source on LAN vs tailnet-path throughput.

## 7. iOS/macOS specifics: Private Relay, Safari protections, encrypted DNS profiles vs VPN DNS

### Takeaway
On Apple devices, VPN-provided DNS (which is what Tailscale supplies) outranks a system encrypted-DNS profile for what the VPN covers. iCloud Private Relay bypasses **unencrypted** network or manual DNS for Safari, but honors custom **encrypted** DNS profiles. The resolver can make Private Relay turn itself off on the network by answering NXDOMAIN/NODATA for `mask.icloud.com` and `mask-h2.icloud.com`. How Private Relay interacts specifically with VPN-supplied DNS is not documented by Apple.

### Cited Findings
- Apple (iCloud Private Relay Overview, Dec 2021, p. 9, as quoted on the NextDNS help forum): "If a user has configured custom-encrypted DNS settings using a profile or an app ... the DNS server specified will be used instead of ODoH ... Safari connections and all unencrypted HTTP connections will also resolve names using the specified DNS server"; "An unencrypted DNS server provided by a local network or manually edited in Settings (iOS) or System Preferences (macOS) ... will not be used for iCloud Private Relay traffic." — [NextDNS help forum quoting Apple PDF](https://help.nextdns.io/t/60y32cx/icloud-private-relay-custom-dns-settings-confused-about-apples-explanation)
- Apple: "Private Relay protects users' web browsing in Safari, DNS resolution queries, and insecure http app traffic." To block it, "return either a 'no error no answer' response or an NXDOMAIN response ... for the following hostnames": `mask.icloud.com`, `mask-h2.icloud.com`. "Avoid causing DNS resolution timeouts or silently dropping IP packets." The user is then alerted to disable Private Relay for that network. — [Apple Developer: Prepare your network for iCloud Private Relay](https://developer.apple.com/support/prepare-your-network-for-icloud-private-relay/)
- Apple developer forums (DTS): a packet tunnel provider (VPN) configuration "takes precedence over a DNS Settings configuration (either delivered by an app or by a profile)". — [Apple Developer Forums thread 651248](https://developer.apple.com/forums/thread/651248); see also [WWDC20 "Enable encrypted DNS"](https://developer.apple.com/videos/play/wwdc2020/10047)
- Tailscale forum (iOS 15 era): with an exit node selected, a NextDNS DoH profile stopped being used, because iOS ignores the encrypted-DNS profile when the VPN supplies DNS. — [Tailscale forum](https://forum.tailscale.com/t/ios-15-tailscale-overrides-local-dns-when-using-exit-nodes/1125)
- Community reports conflict on whether Safari "Hide IP address: Trackers and Websites" vs "Trackers only" affects NextDNS blocking. — [NextDNS help: Private Relay and Safari tracking protection](https://help.nextdns.io/t/h7yymqr/nextdns-icloud-private-relay-and-safari-tracking-protection-still-unsolved-issues); [NextDNS help: is NextDNS compatible with Private Relay](https://help.nextdns.io/t/h7hb1am/is-nextdns-compatible-working-with-icloud-private-relay)
- An AdGuard/Apple-forum report: NXDOMAIN for the mask hosts did not stop all Private Relay traffic in an audit scenario. — [Apple Developer Forums 722315](https://developer.apple.com/forums/thread/722315)

### Inferences
- **Remove any existing ControlD/NextDNS encrypted-DNS configuration profiles** from iPhones, iPads and Macs, or understand that they lose to Tailscale's VPN DNS while Tailscale is connected. They come back into play when Tailscale is off, so blocking behavior would then differ by connection state.
- For consistent blocking in Safari, return NXDOMAIN for `mask.icloud.com` and `mask-h2.icloud.com` in the self-hosted resolver. Apple's own mechanism then turns Private Relay off for that "network", with a user-visible prompt. Whether iOS treats the Tailscale VPN DNS as "the network" for this signal is undocumented. Verify on a device.
- Safari "Advanced Tracking and Fingerprinting Protection" and "Hide IP address" are tied to Private Relay. No primary Apple source was found stating they bypass VPN DNS on their own.
- iOS Tailscale behavior when Tailscale is disconnected: the device uses Wi-Fi/cellular DNS, so no ad blocking unless the home LAN DHCP points at galactica. When connected with Override on, all DNS goes through 100.100.100.100.

### Gaps
- No current (iOS 18/19, 2025–2026) Apple documentation found on Private Relay vs **VPN-provided** DNS specifically. The Apple quotes are from 2021–2022 material.
- No Tailscale doc on iOS-specific DNS fallback when both nameservers are unreachable. Code suggests SERVFAIL plus a health warning; there is no fallback to the cellular resolver while Override is on.

## 8. Security: port 53 / DoH on basestar (public cloud)

### Takeaway
Keep the resolver tailnet-only. Nothing in the Tailscale design needs port 53 or DoH exposed publicly, because clients reach it over WireGuard. Tailscale ACLs/grants, plus the host firewall and OCI security list, are the controls.

### Cited Findings
- Clients only need to reach the nameservers over the tailnet. Nameservers that are not public or on Tailscale IPs need subnet routing. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)
- Pi-hole guide: "Permit all origins" is needed to answer tailnet clients, with the warning to keep it behind a firewall. — [Tailscale KB: Pi-hole](https://tailscale.com/kb/1114/pi-hole)
- ACLs/grants that block access to the nameserver leave devices unable to resolve. — [Tailscale KB: DNS](https://tailscale.com/kb/1054/dns)

### Inferences
- On basestar: bind the resolver to the tailscale0 address, or to 0.0.0.0 with port 53 kept out of `allowedTCPPorts`/`allowedUDPPorts`. CLAUDE.md notes that tailscale0 is a *trusted* interface fleet-wide, which bypasses `allowedTCPPorts`, so tailnet peers reach it without per-app firewall rules. That matches the repo's "no per-app firewall rules" convention. Also check that the OCI security list (`infra/oci/network.nix`) has no 53/udp or 53/tcp ingress. An "Permit all origins"-style resolver reachable from the internet would be an open resolver, usable for DNS amplification and cache snooping.
- Do not publish the AdGuard/Pi-hole admin UI on `*.arsfeld.dev`. On basestar, an Ingress is public by default (CLAUDE.md). Use galactica's Authelia-gated `media.services` or tailnet-only access for the UI.
- A public DoH endpoint is only worth considering for devices not on the tailnet (for example, an encrypted-DNS profile when Tailscale is off). That would need per-client tokenized paths and authentication, and is beyond what Tailscale needs.

### Gaps
- No primary source fetched on open-resolver amplification statistics. Standard knowledge, but not cited here.
