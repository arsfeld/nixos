# MailFlow Webmail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run MailFlow on galactica at `https://webmail.arsfeld.one`, signed in through Dex, with AI summaries through OpenRouter.

**Architecture:** One host-local module declares two `media.services`: `mail` (MailFlow's Caddy frontend, gateway entry) and `mailflow-api` (Node backend, published on a host port, no gateway entry, system Postgres via `database.postgres`). A Authelia OIDC client is added beside qui's. The first deploy keeps Authelia in front until the local admin is registered; a second commit removes it.

**Tech Stack:** NixOS (flake-parts, import-tree), `media.services`, podman, sops-nix, Dex, system PostgreSQL.

**Spec:** `docs/superpowers/specs/2026-11-28-mailflow-webmail-design.md`

## Global Constraints

- Commit straight to `master`; conventional commits, scope `galactica` (or `secrets`); never mention Claude.
- Images: `ghcr.io/maathimself/mailflow-frontend` and `ghcr.io/maathimself/mailflow-backend`, both at one shared `version = "v4.5.1"` binding; `watchImage = false`.
- Public hostname `webmail.arsfeld.one`; `APP_URL=https://webmail.arsfeld.one`.
- Backend host port `9877` (free in `modules/`); container port 3000. Frontend container port 80.
- No firewall rules, no `--network=host`, no edits to `media.containers` / `media.gateway.services`.
- Secrets are written with `sops set` non-interactively; never ask the user to edit sops.
- New files must be `git add`ed before `nix build` sees them.
- Evaluate/build one host at a time (`nice`), never cylon-link.
- Deploy with `nix develop -c just deploy galactica` from raider.

## Review Focus

1. **Registration window before the admin exists** — anyone reaching the page could become admin; the first deploy must have Authelia in front (Task 2 asserts `bypassAuth == false`; Task 4 asserts it flips only after the admin exists).
2. **Frontend cannot reach the backend** (`host.containers.internal:9877`) — the app loads but every `/api` call 502s; Task 3 checks `/api/health` *through the public hostname*, not just the backend port.
3. **Container fails under `--cap-drop=ALL`** (Caddy binding :80, entrypoint chown/su) — may start yet fail writes; Task 3 reads `podman logs` for `EACCES` / `Operation not permitted`, not just HTTP status.
4. **Backend cannot reach Postgres** (trust line covers the podman bridge only) — Task 3 checks `\dt` shows MailFlow's tables, proving migrations ran.
5. **OIDC callback mismatch** (slug or `APP_URL` differs from Dex `redirectURIs`) — Dex rejects the login; Task 4's acceptance is an actual Dex login landing in the admin's inbox.

---

### Task 1: Secrets

**Files:**
- Modify: `secrets/sops/galactica.yaml` (two new keys)

**Interfaces:**
- Produces: sops keys `mailflow-env` (dotenv text: `SESSION_SECRET`, `ENCRYPTION_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) and `dex-clients-mailflow-secret` (bare string).

- [ ] **Step 1: Confirm neither key exists**

Run: `nix develop -c sops --decrypt secrets/sops/galactica.yaml | grep -cE '^(mailflow-env|dex-clients-mailflow-secret):'`
Expected: `0`

- [ ] **Step 2: Generate and write both keys**

Generate VAPID keys (raw P-256, base64url, unpadded — the web-push format) and the rest with Python; pipe each value JSON-encoded into `sops set`:

```bash
nix-shell -p 'python3.withPackages(p: [p.cryptography])' --run 'python3 - <<EOF
import base64, json, secrets
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization as s
b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
k = ec.generate_private_key(ec.SECP256R1())
pub = k.public_key().public_bytes(s.Encoding.X962, s.PublicFormat.UncompressedPoint)
priv = k.private_numbers().private_value.to_bytes(32, "big")
env = (f"SESSION_SECRET={secrets.token_hex(32)}\nENCRYPTION_KEY={secrets.token_hex(32)}\n"
       f"VAPID_PUBLIC_KEY={b64(pub)}\nVAPID_PRIVATE_KEY={b64(priv)}\n"
       "VAPID_SUBJECT=https://webmail.arsfeld.one\n")
open("/tmp/claude-1000/mf-env.json","w").write(json.dumps(env))
open("/tmp/claude-1000/mf-dex.json","w").write(json.dumps(secrets.token_urlsafe(48)))
EOF'
nix develop -c sops set --value-stdin secrets/sops/galactica.yaml '["mailflow-env"]' < /tmp/claude-1000/mf-env.json
nix develop -c sops set --value-stdin secrets/sops/galactica.yaml '["dex-clients-mailflow-secret"]' < /tmp/claude-1000/mf-dex.json
shred -u /tmp/claude-1000/mf-env.json /tmp/claude-1000/mf-dex.json
```

- [ ] **Step 3: Verify**

Run: `nix develop -c sops --decrypt --extract '["mailflow-env"]' secrets/sops/galactica.yaml | cut -d= -f1`
Expected: the five variable names, one per line. And `--extract '["dex-clients-mailflow-secret"]'` prints a 64-char string.

- [ ] **Step 4: Commit**

```bash
git add secrets/sops/galactica.yaml
git commit -m "chore(secrets): add MailFlow env and Dex client secret for galactica"
```

---

### Task 2: Service module and Dex client (Authelia still in front)

**Files:**
- Create: `modules/hosts/galactica/services/mailflow.nix`
- Modify: `modules/hosts/galactica/services/auth.nix` (Dex `staticClients`, sops declaration next to `dex-clients-qui-secret`)

**Interfaces:**
- Consumes: sops keys from Task 1.
- Produces: `media.services.mail` (port 80, `bypassAuth = false` for now), `media.services.mailflow-api` (`port = null`, `--publish=9877:3000`, `database.postgres = true`), Dex client id `mailflow` with redirect `https://webmail.arsfeld.one/auth/oidc/authelia/callback`.

- [ ] **Step 1: Write the eval checks (they fail now)**

```bash
G=.#nixosConfigurations.galactica.config
nix eval --json $G.media.services.mail.bypassAuth                               # expect false
nix eval --json $G.virtualisation.oci-containers.containers.mail.image          # expect "ghcr.io/maathimself/mailflow-frontend:v4.5.1"
nix eval --json $G.virtualisation.oci-containers.containers.mailflow-api.image  # expect "ghcr.io/maathimself/mailflow-backend:v4.5.1"
nix eval --json $G.virtualisation.oci-containers.containers.mail.environment --apply 'e: {inherit (e) TLS_MODE BACKEND_HOST BACKEND_PORT;}'
#   expect {"BACKEND_HOST":"host.containers.internal","BACKEND_PORT":"9877","TLS_MODE":"off"}
nix eval --json $G.virtualisation.oci-containers.containers.mailflow-api.environment --apply 'e: {inherit (e) APP_URL TRUST_PROXY_HOPS DATABASE_URL;}'
#   expect APP_URL https://webmail.arsfeld.one, TRUST_PROXY_HOPS "2", DATABASE_URL postgresql://mailflow@host.containers.internal:5432/mailflow
nix eval --json $G.services.postgresql.ensureDatabases --apply 'builtins.elem "mailflow"'   # expect true
nix eval --json $G.media.gateway.services --apply 'g: builtins.hasAttr "mailflow-api" g'    # expect false
nix eval --json $G.services.dex.settings.staticClients --apply 'cs: map (c: c.redirectURIs) (builtins.filter (c: c.id == "mailflow") cs)'
#   expect [["https://webmail.arsfeld.one/auth/oidc/authelia/callback"]]
```

Run the first one. Expected: error, attribute `mail` missing.

- [ ] **Step 2: Write `mailflow.nix`**

`{configurations.nixos.galactica.module = {config, ...}: let version = "v4.5.1"; apiPort = 9877; in {...};}`. Contents:
- A header comment: what MailFlow is, link to the spec, why both images share `version`, and why `bypassAuth` is (for now) false — the registration window (Review Focus 1).
- `sops.secrets.mailflow-env = {};`
- `media.services.mail`: `image = "ghcr.io/maathimself/mailflow-frontend:${version}"`, `port = 80`, `bypassAuth = false`, `container = { configDir = null; environment = { TLS_MODE = "off"; BACKEND_HOST = "host.containers.internal"; BACKEND_PORT = toString apiPort; }; }`. Check whether `image` accepts a tag in the name (grep another service using `:tag`); if `media.services` has a separate tag option, use it instead.
- `media.services.mailflow-api`: `image = "ghcr.io/maathimself/mailflow-backend:${version}"`, `port = null`, `database.postgres = true`, `container = { configDir = null; environment = { NODE_ENV = "production"; PORT = "3000"; APP_URL = "https://webmail.arsfeld.one"; FRONTEND_URL = "https://webmail.arsfeld.one"; TRUST_PROXY_HOPS = "2"; }; environmentFiles = [config.sops.secrets.mailflow-env.path]; extraOptions = ["--publish=${toString apiPort}:3000"]; }`.
- If the injected `DATABASE_URL` has no password and MailFlow still requires `DB_PASSWORD`, leave it for Task 3 to discover; do not add one pre-emptively.

- [ ] **Step 3: Add the Dex client in `auth.nix`**

Beside `sops.secrets.dex-clients-qui-secret = {};` add `sops.secrets.dex-clients-mailflow-secret = {};`; append to `staticClients`: `{ id = "mailflow"; name = "MailFlow"; redirectURIs = ["https://webmail.arsfeld.one/auth/oidc/authelia/callback"]; secretFile = config.sops.secrets.dex-clients-mailflow-secret.path; }`.

- [ ] **Step 4: Run the eval checks**

`git add -N modules/hosts/galactica/services/mailflow.nix`, then every command from Step 1.
Expected: each prints the expected value.

- [ ] **Step 5: Build galactica**

Run: `just fmt && nice nix build .#nixosConfigurations.galactica.config.system.build.toplevel --no-link`
Expected: builds.

- [ ] **Step 6: Commit**

```bash
git add modules/hosts/galactica/services/mailflow.nix modules/hosts/galactica/services/auth.nix
git commit -m "feat(galactica): MailFlow webmail at webmail.arsfeld.one, behind Authelia until bootstrapped"
```

---

### Task 3: Deploy, then make it run under hardening

**Files:**
- Modify (only if needed): `modules/hosts/galactica/services/mailflow.nix` (`container.hardening.caps`, volumes, env)

- [ ] **Step 1: Deploy**

Run: `nix develop -c just deploy galactica`
Expected: activation succeeds.

- [ ] **Step 2: Check both containers**

On galactica:
```bash
systemctl is-active podman-mail podman-mailflow-api
sudo podman logs --tail 100 mailflow-api; sudo podman logs --tail 100 mail
curl -s http://127.0.0.1:9877/api/health
```
Expected: both `active`; no `EACCES`, `Permission denied`, `Operation not permitted`, or DB auth errors; health JSON.

- [ ] **Step 3: Fix what fails, one cap or setting at a time**

For each failure: add the single capability (or env/volume) that fixes it, with a comment naming the exact log line it fixed, as `media-apps.nix` does for qui. If the frontend's Caddy cannot bind :80 as non-root, `NET_BIND_SERVICE` is the expected cap. If the backend needs a writable path for its image cache, add a named volume for it. Redeploy and repeat Step 2 until clean.

- [ ] **Step 4: Check through the public path and the database**

```bash
curl -sI https://webmail.arsfeld.one | head -1          # expect a redirect to auth.arsfeld.one (Authelia in front)
ssh galactica sudo -u postgres psql mailflow -c '\dt' | grep -c users   # expect ≥1
```
Then in a browser behind Authelia, `https://webmail.arsfeld.one` shows MailFlow's registration page, and the browser's network tab shows `/api/*` returning 2xx (proves frontend → backend).

- [ ] **Step 5: Commit any fixes**

```bash
git add modules/hosts/galactica/services/mailflow.nix
git commit -m "fix(galactica): MailFlow capabilities found under cap-drop"
```

---

### Task 4: Bootstrap with the user, then remove Authelia

This task needs the user at a browser. Ask them to do steps 1–3 and confirm before Step 4.

**Files:**
- Modify: `modules/hosts/galactica/services/mailflow.nix` (`bypassAuth = true`, comment updated)
- Modify: `CLAUDE.md` (add `mailflow` to galactica's host-local module list)

- [ ] **Step 1 (user): Register the admin behind Authelia**

Username = the email LDAP returns as `mail` for their account. Enable TOTP. Verify on galactica: `sudo -u postgres psql mailflow -c 'select username, is_admin from users'` → exactly one row, `is_admin = t`.

- [ ] **Step 2 (user): Add the Dex provider**

Admin UI → SSO: issuer `https://auth.arsfeld.one`, client id `mailflow`, secret from `nix develop -c sops --decrypt --extract '["dex-clients-mailflow-secret"]' secrets/sops/galactica.yaml`, slug `dex`, existing-accounts-only mode. Verify: `select slug, issuer_url from oidc_providers` → `dex | https://auth.arsfeld.one`.

- [ ] **Step 3 (user): AI and accounts**

AI: OpenAI-compatible, base URL `https://openrouter.ai/api/v1`, key from `openrouter-api-key`, model `deepseek/deepseek-v4.1-flash`, enabled for their user. Accounts: each Gmail with an app password (`imap.gmail.com:993`, `smtp.gmail.com:465`), plus their IMAP accounts.

- [ ] **Step 4: Flip `bypassAuth` and document**

In `mailflow.nix`, `bypassAuth = true` and rewrite the comment: sign-in is MailFlow's own OIDC through Dex; Authelia stays off so the PWA, web push and CardDAV work. In `CLAUDE.md`, add `mailflow` to the galactica list of host-local modules under `services/`.

Run: `nix eval --json .#nixosConfigurations.galactica.config.media.services.mail.bypassAuth`
Expected: `true`

- [ ] **Step 5: Deploy and verify the login**

Run: `nix develop -c just deploy galactica`, then `curl -sI https://webmail.arsfeld.one | head -1` → `HTTP/2 200` (no Authelia redirect).
User: sign out, choose the Dex button, log in through LDAP → lands in their admin inbox; open a thread and run "Summarize" → a summary appears.

- [ ] **Step 6: Commit**

```bash
git add modules/hosts/galactica/services/mailflow.nix CLAUDE.md
git commit -m "feat(galactica): MailFlow signs in through Dex, Authelia removed in front"
git push
```
