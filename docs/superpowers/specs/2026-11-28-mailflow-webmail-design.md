# MailFlow webmail on galactica

Date: 2026-11-28

## Goal

A self-hosted webmail at `https://webmail.arsfeld.one`, as close to Gmail as a
self-hosted client gets, reading personal Gmail accounts and generic IMAP
accounts, with AI summaries and triage through a hosted model.

What was asked for: Gmail and generic IMAP accounts; AI for summaries and
triage; a hosted API is acceptable for the AI; reached at `webmail.arsfeld.one`.
Not asked for: running a mail server, Outlook/M365, local models.

Not `mail.arsfeld.one`: that name is an OpenTofu-managed grey-cloud A record
to basestar (`infra/dns/arsfeld-one.nix`) carrying mail routing, so it never
reaches galactica's tunnel. `webmail` falls through the wildcard.

## Choice of software

**MailFlow** (github.com/maathimself/mailflow, AGPL-3.0, images on GHCR).
Checked 2026-11-28: last commit 2026-11-23, 15 authors in its last 100
commits, releases v4.4.0 → v4.5.1 within eight days.

It has threads, inbox tabs (Primary / Newsletters / Social / Notifications /
Other), remappable keyboard shortcuts, full-text search across accounts,
rules, snooze, an optional GTD rail, web push, CardDAV, OIDC sign-in, and an
AI assistant using any OpenAI-compatible provider (summarize a thread, draft a
reply, ask about a message, AI reclassify of a tab).

Rejected, and why:

- **plMail**: true Gmail API, but needs a published Google Cloud OAuth app
  (tokens die after 7 days in Testing) and a heavier stack (FrankenPHP,
  Mercure, worker, pgvector).
- **Zero / Mail-0**: its backend is Cloudflare Workers (Durable Objects, KV,
  R2, Queues, …); not self-hostable in practice. IMAP unreleased.
- **Inbox Zero**: Gmail and Outlook only; the IMAP pull request was closed
  unmerged.
- **AeroMail**: no license, abandoned, no AI.
- **Roundcube / SnappyMail**: mature, but not Gmail-like and their AI plugins
  are toys.

Known limit accepted: Gmail is reached over IMAP with an **app password**, so
Gmail labels appear as folders and there is no Gmail API push. MailFlow's
Google OAuth option needs an Internal (Workspace) or fully verified app, so it
does not apply to consumer `@gmail.com`.

## Architecture

One host-local file, `modules/hosts/galactica/services/mailflow.nix`
(`configurations.nixos.galactica.module`, loaded by import-tree), declaring two
`media.services`:

### `mail` — frontend

- Image `ghcr.io/maathimself/mailflow-frontend:<tag>`, container port 80.
- Gateway entry at `webmail.arsfeld.one`, `bypassAuth = true` (see Sign-in).
- Environment:
  - `TLS_MODE=off`: HTTP on :80 only; galactica's Caddy holds TLS.
  - `BACKEND_HOST=host.containers.internal`, `BACKEND_PORT=<backend host port>`.
    The frontend's Caddy proxies `/api/*`, `/oauth/*`, `/auth/oidc/*`, `/ws*`,
    `/carddav*` and `/.well-known/carddav*` there.

### `mailflow-api` — backend

- Image `ghcr.io/maathimself/mailflow-backend:<tag>`, container port 3000.
- No gateway entry: `port = null` and
  `container.extraOptions = ["--publish=<host port>:3000"]`, so it gets no
  public hostname. The frontend reaches it via `host.containers.internal`.
- `database.postgres = true`: database and role `mailflow` on the system
  PostgreSQL, trust auth from the podman bridge, `DATABASE_URL` injected.
- Environment:
  - `NODE_ENV=production`, `PORT=3000`
  - `APP_URL=https://webmail.arsfeld.one` (also `FRONTEND_URL`); the OIDC
    callback is derived from it: `${APP_URL}/auth/oidc/<slug>/callback`.
  - `TRUST_PROXY_HOPS=2` (gateway Caddy + MailFlow's frontend).
  - `FIRST_USER_REGISTRATION` left at its default (`true`). MailFlow never
    makes an SSO-created account admin except through a group claim, and an
    SSO provider can only be added by an admin, so upstream says the initial
    admin must be created through local registration
    (`backend/src/routes/oidc.js`). The first registration closes
    registration. See "Bootstrap" for how that window is protected.
- `environmentFiles`: the sops secret `mailflow-env`.

### Image versions

Both images track `:latest` with `watchImage = true`, so upstream releases
are picked up without a commit. Frontend and backend are released together.

### Hardening

Both run under the standard `--cap-drop=ALL` / `no-new-privileges`. Neither is
a linuxserver image, so the default cap set is empty. Any caps needed (Caddy
binding :80, an entrypoint that chowns or drops privileges) are found by
running it, and each is listed with a comment saying what failed without it,
as `media-apps.nix` does for qui.

## Secrets

In `secrets/sops/galactica.yaml`, generated non-interactively:

- `mailflow-env` (env file): `SESSION_SECRET` (`openssl rand -hex 32`),
  `ENCRYPTION_KEY` (`openssl rand -hex 32`), `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=https://webmail.arsfeld.one`.
  `ENCRYPTION_KEY` encrypts stored mailbox passwords; losing or changing it
  means re-entering every account, so it is never rotated casually.
- `mailflow-oidc-secret`: the OIDC client secret, a copy of the one in the
  `mailflow` client inside `authelia-secrets`, kept so it can be printed for
  MailFlow's UI. Nothing on galactica reads it.

Reused: `openrouter-api-key` (already used by plab and mydia), entered into
MailFlow's admin UI rather than wired through nix, because MailFlow keeps its
AI provider in its database.

## Sign-in

`bypassAuth = true` on the gateway; MailFlow's own login page signs in through
OIDC. This keeps the installable PWA, web push and CardDAV working, which an
Authelia redirect in front would break for background requests.

- The identity provider is **Authelia** (`https://auth.arsfeld.one`), not Dex,
  which is being phased out. Authelia's OIDC clients live in the sops value
  `authelia-secrets` (beside qui, immich, nextcloud, …), so the new client is
  added there: id `mailflow`, `one_factor`, PKCE S256,
  `client_secret_post`, scopes `openid profile email groups`, redirect
  `https://webmail.arsfeld.one/auth/oidc/authelia/callback` (the slug
  `authelia` is set when the provider is added in MailFlow's UI).
- The provider itself (issuer, client id, secret) is configured once in
  MailFlow's admin UI: MailFlow stores OIDC providers in its database
  (`oidc_providers`), not in environment variables.
- MailFlow's local login with TOTP remains as the fallback when Authelia is down.

## AI

Configured in MailFlow's admin UI: OpenAI-compatible provider, base URL
`https://openrouter.ai/api/v1`, key `openrouter-api-key`, a DeepSeek flash
model (same family as mydia's `deepseek/deepseek-v4.1-flash`). Mail content
leaves galactica only when an AI action runs on it. Inbox tab sorting itself
is header/heuristic and local; AI is used for summaries, drafts, questions and
reclassify.

Turn off sender favicons (Appearance) if lookups through Twenty Icons are
unwanted.

## Data and backups

Mail stays on Gmail and the IMAP servers; MailFlow never holds the only copy.
Its Postgres database holds the search index, settings, rules, OIDC/AI config
and encrypted credentials. `services.postgresqlBackup.databases` on galactica
is derived from `ensureDatabases` (`modules/hosts/galactica/services/db.nix`),
so `mailflow` is in the nightly 03:30 dump with no extra configuration.

The image cache (`IMAGE_CACHE_MAX_MB`, default 512) is disposable; whether the
backend needs a persistent volume for it is checked in the plan.

## Failure modes

| Failure | Effect |
|---|---|
| Backend down | Frontend health check fails; gateway error page. No mail lost. |
| Authelia down | No OIDC sign-in; local admin login still works. |
| OpenRouter down | AI actions fail; everything else works. |
| Gmail revokes app password | That account stops syncing; re-enter a new one. |
| `ENCRYPTION_KEY` lost | All mailbox credentials unreadable; re-add accounts. Kept in sops. |

## Verification

1. `nix build .#nixosConfigurations.galactica.config.system.build.toplevel`.
2. `nix develop -c just deploy galactica`.
3. `curl -sI https://webmail.arsfeld.one` → 200; `curl -s https://webmail.arsfeld.one/api/health`.
4. `podman logs` on both containers: no `EACCES` / `Operation not permitted`.
5. `psql -U postgres mailflow -c '\dt'` shows MailFlow's tables.
6. Sign in through Authelia; an OIDC login lands in the inbox.

## Bootstrap

Until the admin exists, anyone reaching the page could register and become
admin. So the first deploy ships with `bypassAuth = false` (Authelia in
front), the admin registers behind Authelia, and only then a second commit
sets `bypassAuth = true`.

The local admin registers with the same email address LDAP returns as
`mail`. MailFlow links an OIDC login to an existing user whose username equals
the verified email, so the Authelia login then lands in that admin account; no
group-claim mapping is needed for a single user.

## Manual steps after the first deploy (once)

1. Behind Authelia, register the local admin (username = your LDAP email)
   and enable TOTP.
2. Admin UI → SSO: add the Authelia provider (issuer `https://auth.arsfeld.one`,
   client `mailflow`, slug `authelia`, secret from sops, mode: existing accounts
   only).
3. Admin UI → AI: OpenRouter base URL, key, model; allow your user.
4. Add accounts: each Gmail with an app password (`imap.gmail.com:993`,
   `smtp.gmail.com:465`), each IMAP account with its server details.

## Out of scope

Gmail API / OAuth, a local mail server, Outlook, local models, Authelia
forward-auth in front.
