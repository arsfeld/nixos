"""Bring MailFlow's in-database configuration to the state declared in nix.

Runs as the oneshot mailflow-setup.service after the backend starts, and on
every run converges rather than assumes:

1. the admin account exists (registered through the API if MailFlow has no
   users yet; the first registration becomes admin and closes registration);
2. private hosts are allowed (Authelia resolves privately here) and the
   Authelia OIDC provider exists with the declared settings;
3. the AI provider is OpenRouter with the declared model, and AI is on for
   the admin.

Mail accounts are deliberately not managed here: they are added in the UI.
Configuration comes from the environment (MAILFLOW_*) and secrets from
systemd credentials. Only the standard library is used.
"""

import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ["MAILFLOW_API"]
ADMIN = os.environ["MAILFLOW_ADMIN"]
CREDS = os.environ["CREDENTIALS_DIRECTORY"]


def cred(name):
    with open(os.path.join(CREDS, name)) as f:
        return f.read().strip()


class Api:
    """JSON client holding MailFlow's session cookie.

    The cookie is Secure, so the backend only sets it on a request it believes
    arrived over HTTPS; X-Forwarded-Proto says so (it trusts its proxies).
    http.cookiejar would then refuse to send a Secure cookie over plain
    HTTP, hence the hand-rolled Cookie header.
    """

    def __init__(self):
        self.cookies = {}

    def call(self, method, path, body=None):
        headers = {
            "X-Requested-With": "mailflow-setup",  # MailFlow's CSRF guard
            "X-Forwarded-Proto": "https",
            "Accept": "application/json",
        }
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if self.cookies:
            headers["Cookie"] = "; ".join(f"{k}={v}" for k, v in self.cookies.items())
        req = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                status, raw, hdrs = resp.status, resp.read(), resp.headers
        except urllib.error.HTTPError as e:
            status, raw, hdrs = e.code, e.read(), e.headers
        for c in hdrs.get_all("Set-Cookie") or []:
            name, _, rest = c.partition("=")
            self.cookies[name.strip()] = rest.split(";", 1)[0]
        try:
            payload = json.loads(raw) if raw else None
        except ValueError:
            payload = raw.decode(errors="replace")[:200]
        return status, payload


def must(result, what):
    status, payload = result
    if status >= 300:
        sys.exit(f"mailflow-setup: {what} failed: HTTP {status} {payload}")
    return payload


def wait_healthy(api):
    for _ in range(90):
        try:
            if api.call("GET", "/api/health")[0] == 200:
                return
        except OSError:
            pass
        time.sleep(2)
    sys.exit("mailflow-setup: backend never became healthy")


SECOND_FACTOR = ("requiresTOTP", "requiresEmailOTP", "requiresMFAEnrollment")


def ensure_admin(api, password):
    """Sign in as the admin, registering it first on a fresh install.

    Returns False when the admin has a second factor: the login then answers
    200 without signing in, and setup cannot go further. That is the steady
    state once TOTP is on, not a failure; the configuration was converged by
    earlier runs.
    """
    creds = {"username": ADMIN, "password": password}
    status, body = api.call("POST", "/api/auth/login", creds)
    if status == 200:
        if isinstance(body, dict) and any(body.get(k) for k in SECOND_FACTOR):
            return False
        return True
    # No such user: register it. Only the first registration succeeds while
    # registration is closed, and it is the one that becomes admin.
    must(api.call("POST", "/api/auth/register", creds), "register admin")
    print(f"mailflow-setup: registered admin {ADMIN}")
    must(api.call("POST", "/api/auth/login", creds), "login after register")
    return True


def ensure_private_hosts(api):
    # On galactica auth.arsfeld.one resolves to a private address, which
    # MailFlow's SSRF guard rejects as an OIDC issuer unless this policy is on.
    # It guards against users aiming MailFlow at internal hosts; here the only
    # user is the admin.
    must(api.call("PATCH", "/api/admin/settings", {"allow_private_hosts": True}), "allow private hosts")


def ensure_oidc(api, secret):
    want = {
        "name": "Authelia",
        "slug": os.environ["MAILFLOW_OIDC_SLUG"],
        "issuer_url": os.environ["MAILFLOW_OIDC_ISSUER"],
        "client_id": os.environ["MAILFLOW_OIDC_CLIENT_ID"],
        "client_secret": secret,
        "scopes": "openid email profile groups",
        "provisioning_mode": "login_existing_only",
        "enabled": True,
    }
    providers = must(api.call("GET", "/api/admin/oidc"), "list OIDC providers")
    if isinstance(providers, dict):
        providers = providers.get("providers", [])
    existing = next((p for p in providers if p.get("slug") == want["slug"]), None)
    if existing:
        must(api.call("PATCH", f"/api/admin/oidc/{existing['id']}", want), "update OIDC provider")
    else:
        must(api.call("POST", "/api/admin/oidc", want), "create OIDC provider")
        print(f"mailflow-setup: created OIDC provider {want['slug']}")


def ensure_ai(api, key):
    must(
        api.call(
            "PATCH",
            "/api/admin/ai",
            {
                "enabled": True,
                "provider": "api-key",
                "apiKeyConfig": {
                    "baseUrl": os.environ["MAILFLOW_AI_BASE_URL"],
                    "model": os.environ["MAILFLOW_AI_MODEL"],
                    "apiKey": key,
                },
                "newUsersEnabled": True,
            },
        ),
        "configure AI",
    )
    me = must(api.call("GET", "/api/auth/me"), "read own user")["user"]
    must(api.call("PATCH", f"/api/admin/users/{me['id']}", {"aiEnabled": True}), "enable AI for admin")


def main():
    api = Api()
    wait_healthy(api)
    if not ensure_admin(api, cred("admin-password")):
        print(f"mailflow-setup: {ADMIN} has a second factor; leaving configuration as it is")
        return
    ensure_private_hosts(api)
    ensure_oidc(api, cred("oidc-secret"))
    ensure_ai(api, cred("openrouter-key"))
    print("mailflow-setup: configuration converged")


if __name__ == "__main__":
    main()
