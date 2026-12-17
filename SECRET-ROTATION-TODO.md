# Secret rotation to-do

Local working list, not committed. Started 2026-12-05.

## Why

On 2026-12-05 every sops file moved to post-quantum age recipients and got a new
data key (commits `f019a468`, `54a81ddb`). That protects values written from now on.
It does nothing for values already in git history, because this repo is public and
those old commits are wrapped to X25519. Any secret whose old value still works
can be decrypted from history the day X25519 falls. Rotating a secret makes its
historical value worthless.

Already rotated (commit "rotate self-minted tokens"): `cylon-bot-host-token`,
`cylon-bot-mcp-token`, `hermes-api-key`, `plab-embed-token` (Modal secret updated),
`niks3-api-token` (basestar + raider), `planka-secret-key`, `planka-db-password`.

How to set a value without it showing in `ps`:

```bash
printf '%s' '"<value>"' | nix develop -c sops set --value-stdin secrets/sops/<file>.yaml '["<key>"]'
```

The value is JSON, so a plain string needs its quotes. For a multi-line env file, open
it with `nix develop -c sops secrets/sops/<file>.yaml` instead.

---

## 1. Revoke at the provider, highest impact

| Secret (file) | Where it's used | What to do |
|---|---|---|
| `TF_VAR_cloudflare_api_token` (infra) | `just tf` | Cloudflare dashboard: roll the token, set the new value, run `just tf plan` to check it |
| `cloudflare` (common) | cloudflared, ACME DNS (`modules/base/cloudflared.nix`, `modules/media/config.nix`) | Roll the Cloudflare API token, deploy tier1, confirm certificates still renew |
| `OCI_PRIVATE_KEY_B64`, `TF_VAR_fingerprint` (infra) | `just tf` (OCI provider) | OCI console: add a new API key to the user, update both values, run `just tf plan`, then delete the old key |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` (infra) | tofu state in R2 `tfstate`; the names also appear in rustic-ovh and garage modules, so check which provider this pair belongs to first | Create a new R2/S3 key, update, `just tf plan`, delete the old one |
| `r2-access-key-id`, `r2-secret-access-key` (basestar) | niks3 writes to the `nix-cache` bucket | Create a new R2 key scoped to `nix-cache`, update, deploy basestar, `systemctl restart niks3`, test a push from raider, delete the old key |
| `cloudflare-tunnel-credentials` (galactica, basestar, pegasus) | cloudflared on each host | Rotate the tunnel secret (`cloudflared tunnel token`, or recreate the tunnel), update each file, deploy each host |
| `tailscale-key` (common) | OAuth client for tsnsrv and appliance logins | Tailscale admin: new OAuth client, update, deploy galactica and the hosts that use it, revoke the old client |
| `tailscale-env` (galactica, basestar) | `services.nix` / `misc.nix` | Check what's in it (auth key or OAuth), reissue, deploy |
| `tailscale-exit-key` (galactica) | `vpn-exit-nodes.nix` (disabled) | Revoke in the Tailscale admin. The module is off, so deleting the secret may be simpler |
| `forgejo-runner-token` (galactica) | `modules/forgejo-runner.nix` | Forgejo: new runner registration token, update, deploy, remove the old runner |
| `openrouter-api-key` (galactica) | mailflow, media-apps, plab | OpenRouter: new key, update, deploy galactica, delete the old one |
| `hermes-env` (galactica) | `DEEPSEEK_API_KEY` and `TELEGRAM_BOT_TOKEN` | DeepSeek: new key. Telegram: `/revoke` in @BotFather. Update both, deploy galactica |
| `modal-token-id`, `modal-token-secret` (raider) | `just plab::embed-deploy` | Modal: new token, update, delete the old one |
| `hermes-creature-ha-token` (galactica) | cylon-bot bridge → HA MCP | HA: as the `creature` user, create a new long-lived token, update, deploy galactica, delete the old one |
| `smtp_password` (common) | outgoing mail on every host (`modules/base/email.nix`) | Reset at the mail provider, update, deploy tier1 |
| `plausible-smtp-password` (basestar) | Plausible email | Same as above, deploy basestar |

## 2. Our own services: ours to mint, but one wrong step locks something out

| Secret (file) | Where it's used | Why I didn't do it autonomously |
|---|---|---|
| `restic-password` (common, galactica) | backrest, backup-summary, pegasus backup client | It's the restic **repository key**. Run `restic key add` with the new password on every repo first, deploy, check a backup, then `restic key remove` the old key. Replacing the value alone makes every repo unreadable |
| `rustic-ovh-password` (galactica) | `rustic-ovh.nix` | Same as above for the OVH rustic repo (`rustic key add` / `remove`) |
| `ovh-s3-env` (galactica) | rustic, backup-summary | OVH console: new S3 credentials |
| `hetzner-webdav-env` (galactica) | backrest | Hetzner Storage Box: new sub-account password |
| `niks3-sign-key` (basestar), `harmonia-cache-key` (raider) | binary cache signing. **Also Ed25519**, the curve family this whole exercise is about | Generate a new key with `nix key generate-secret`. Add the new public key to `trusted-public-keys` on every host and in CI **alongside** the old one, deploy everywhere, switch the signer, then drop the old key later. Every narinfo already in R2 is signed with the old key |
| `authelia-secrets` (galactica) | auth, beszel, mailflow | Holds the JWT, session and **storage encryption** keys. Changing the storage key needs `authelia storage encryption change-key`, or the database becomes unreadable. Everyone is logged out |
| `lldap-env`, `lldap-password` (galactica) | lldap; the admin bind password is read by Authelia and others | Change it in the lldap UI first, then update sops and deploy, or the services that bind lose LDAP |
| `dex-clients-tailscale-secret` (galactica) | Dex ↔ Tailscale custom OIDC | The other end is in the Tailscale admin console |
| `dex-clients-qui-secret`, `qui-oidc-env`, `immich-oidc-secret`, `forgejo-oidc-secret`, `mailflow-oidc-secret` (galactica) | OIDC client secrets | Both sides are in this repo, but Immich and Forgejo keep their copy in their own database or UI, not only in env. Update both sides, then test each login |
| `cylon-bot-device-token` (galactica, raider) | bridge + board firmware | Needs `just board creds && just board build && just board flash` with the board on USB, then a galactica deploy at the same moment |
| `codeman-env` (raider) + `codeman-caddy-env` (galactica) | Codeman login and the gateway's basic auth | Change both together, deploy both, then `systemctl --user restart codeman` on raider (see CLAUDE.md, Codeman). The browser login changes |
| `stash-jwt-secret`, `stash-session-secret` (raider) | stash | The JWT secret also signs stash **API keys**, so anything using one (check plab) breaks until a new API key is issued |
| `plausible-secret-key` (basestar) | Plausible `SECRET_KEY_BASE` | Plausible derives its 2FA vault key from it unless `TOTP_VAULT_KEY` is set, so rotating can break stored 2FA. Check first |
| `siyuan-auth-code` (basestar) | SiYuan access code | It's your login code. Pick a new one, update, deploy basestar |
| `mailflow-admin-password` (galactica) | MailFlow admin | Change it in MailFlow (`_mailflow/setup.py`), then update sops |
| `garage-env`, `garage-mydia-*` (galactica) | garage RPC secret and admin token, mydia's S3 key | RPC secret: single node, so fine to change, but restart garage. mydia key: `garage key create` a new one, grant the bucket, update, deploy, delete the old one |
| `ntfy-server-env` (galactica, basestar), `ntfy-publisher-env` (ntfy-client) | ntfy server users and the publisher token | Rotate the publisher token in ntfy, update ntfy-client.yaml, deploy every publishing host. The offline hosts can't decrypt until they're re-added anyway |
| `k3s-token` (common) | not referenced anywhere | Check whether basestar's k3s generated its own. If unused, delete it |
| `plab-embed-label` (raider) + `plab-embed-url` (galactica) | Modal endpoint URL | The token already guards it. Optional: a new label means a new URL, so run `embed-deploy` and update `plab-embed-url` |

## 3. Env files holding third-party credentials: open each to see what's inside

Each is an env file, possibly with several credentials. Open it, reissue whatever
credential is in it at the provider, then deploy.

- galactica: `opencloud-env`, `airvpn-env`, `romm-env`, `finance-tracker-env`,
  `ohdio-env`, `mydia-env`, `yarr-env`, `bitmagnet-env`, `stashfin-env`,
  `searxng-env`, `cinephage-env`, `linkding-env`, `marinara-env`,
  `eufy-sdk-bridge-env`, `mailflow-env`, `plab-username`, `plab-password`
- basestar: `yarr-env`, `finance-tracker-env`, `searxng-env`, `open-webui-env`
- pegasus: `mydia-env`, `yarr-env`
- VPN accounts: `pia-credentials`, `transmission-openvpn-pia` (galactica, pegasus),
  `qbittorrent-pia`, `airvpn-wireguard`, `transmission-openvpn-airvpn`. Change the
  PIA/AirVPN account password, or regenerate the WireGuard device key at AirVPN

## 4. Not referenced by any module: revoke at the provider, then delete from sops

- basestar: `keycloak-pass`, `metadata-relay-env`, `restic-rest-cloud`,
  `github-runner-token` (revoke the runner in GitHub), `morphic-env`, `morphic-db-password`
- galactica: `hetzner-storagebox-ssh-key` (remove it from the Storage Box's
  authorized_keys), `homepage-env`, `morphic-env`
- common: `tailscale-k8s-oauth-client-id`, `tailscale-k8s-oauth-client-secret` (revoke
  the OAuth client in Tailscale), `k3s-token`

## 5. Probably not worth rotating

- `apt` `private-key` / `revocation-certificate`: an RSA GPG key (check the type), so not
  directly affected by a curve break. If it's ECC, plan a new key and ship it in the apt
  repo's keyring package.
- `cylon-link-hostkey`: cylon-link's SSH host key (Ed25519). Only identifies the host,
  and the host is offline.
- `cylon-bot-wifi-networks`, `office-presence-phone`, `plab-exclude`, `plab-filter`,
  `plab-sources`, `plab-site`, `vault-grab-rules`: configuration and identifiers, not
  credentials. Wi-Fi passwords only matter to someone in radio range.
- Infra identifiers (`TF_VAR_tenancy_ocid`, `TF_VAR_user_ocid`, `TF_VAR_region`): not secret.
