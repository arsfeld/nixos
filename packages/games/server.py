"""Serve the games homepage, the games, and each person's saves.

A save is the exact string a game keeps in localStorage, stored with a revision number as
<saves>/<user>/<game>.json. A write names the revision it was based on; if another browser
saved since, the answer is 409 with the newer save and web/sync.js merges the two. A write also
says when the game was last played (ms), which is what the homepage sorts by.

Anyone may play. The user is Caddy's Remote-User header, set by Authelia for whoever is signed
in; a guest has none, and their save stays in their browser. The server binds loopback only and
trusts the header, so Caddy must drop one that a visitor sends.

/login is the one page Authelia guards: getting past it means being signed in.

/roms, when given, holds shared .nds files anyone may download through /api/nds/roms
and /nds/roms/<name>; only their saves belong to a user.

    server.py --web DIR --library DIR --saves DIR [--roms DIR] [--port N]
              [--logout-url URL] [--dev-user NAME]
"""

import argparse
import hashlib
import json
import mimetypes
import os
import re
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit

MAX_BODY = 4 << 20  # a DS save is 512 KiB, and an older browser stores it uncompressed
USER = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.@-]{0,63}")
TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".webmanifest": "application/manifest+json",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".wasm": "application/wasm",
    ".woff2": "font/woff2",
}
# Added to every game's page, before any of its own scripts, so the save is in localStorage
# by the time the game reads it.
INJECT = """
<script type="application/json" id="cloud-save">{save}</script>
<script src="/games.js"></script>
<script src="/sync.js"></script>
<link rel="manifest" href="/manifest.webmanifest">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="icon" href="/icons/icon.svg" type="image/svg+xml">
"""


def load_files(root: Path, prefix: str = "/") -> dict:
    """Every file under root by its URL: (body, content type, etag)."""
    files = {}
    for path in sorted(root.rglob("*")):
        if path.is_file():
            body = path.read_bytes()
            kind = TYPES.get(path.suffix) or mimetypes.guess_type(path.name)[0]
            etag = '"%s"' % hashlib.sha256(body).hexdigest()[:20]
            files[prefix + path.relative_to(root).as_posix()] = (
                body,
                kind or "application/octet-stream",
                etag,
            )
    return files


class Saves:
    def __init__(self, root: Path):
        self.root = root
        self.lock = threading.Lock()

    def read(self, user: str, game: str) -> dict:
        try:
            return json.loads((self.root / user / f"{game}.json").read_text("utf-8"))
        except FileNotFoundError:
            return {"rev": 0, "data": None}

    def played(self, user: str, game: str) -> int:
        """When the game was last played; for a save that does not say, when it was written."""
        try:
            written = (self.root / user / f"{game}.json").stat().st_mtime
        except FileNotFoundError:
            return 0
        return self.read(user, game).get("played") or int(written * 1000)

    def write(self, user: str, game: str, base: int, data: str, played: int) -> tuple[bool, dict]:
        """Store data if base is still the current revision; else return what is there."""
        with self.lock:
            current = self.read(user, game)
            if current["rev"] != base:
                return False, current
            # A browser whose clock is ahead must not keep its game on top.
            played = max(current.get("played", 0), min(played, int(time.time() * 1000)))
            new = {"rev": base + 1, "data": data, "played": played}
            folder = self.root / user
            folder.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(dir=folder, prefix=f".{game}.")
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    json.dump(new, f)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, folder / f"{game}.json")
            except BaseException:
                os.unlink(tmp)
                raise
            return True, new


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 60

    def log_message(self, *args):
        pass  # Caddy keeps the access log.

    def reply(self, status, body=b"", kind="application/json", **headers):
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        self.send_response(status)
        if status != 304:
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(body)))
        for name, value in {"Cache-Control": "no-store", **headers}.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        if self.command != "HEAD" and status != 304:
            self.wfile.write(body)

    def user(self):
        name = self.headers.get("Remote-User") or self.server.dev_user
        return name if name and USER.fullmatch(name) else None

    def saves_of(self, user):
        saves = self.server.saves
        return {g: saves.read(user, g) | {"played": saves.played(user, g)} for g in self.server.games}

    def roms_list(self):
        root = self.server.roms
        if not root or not root.is_dir():
            return []
        roms = [
            {"name": p.name, "url": "/nds/roms/" + quote(p.name, safe=""), "size": p.stat().st_size}
            for p in root.iterdir()
            if p.is_file() and p.suffix.lower() == ".nds"
        ]
        return sorted(roms, key=lambda r: r["name"].casefold())

    def rom(self, rel):
        root = self.server.roms
        if not root:
            return self.reply(404, {"error": "not found"})
        try:
            base = root.resolve()
            target = (base / rel).resolve()
            if not target.is_relative_to(base) or target.suffix.lower() != ".nds" or not target.is_file():
                return self.reply(404, {"error": "not found"})
            size = target.stat().st_size
        except (OSError, ValueError):
            return self.reply(404, {"error": "not found"})
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "private, max-age=3600")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with target.open("rb") as f:
                while chunk := f.read(1 << 16):
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True

    def game_page(self, game):
        user = self.user()
        save = {"game": game, "user": user, "rev": 0, "data": None}
        if user:
            save |= self.server.saves.read(user, game)
        # "<" is escaped so that nothing in a save can close the script element.
        tag = INJECT.replace("{save}", json.dumps(save).replace("<", "\\u003c"))
        page = self.server.files[f"/{game}/index.html"][0].decode("utf-8")
        page = page.replace("<head>", "<head>" + tag, 1)
        self.reply(200, page.encode("utf-8"), TYPES[".html"])

    def do_GET(self):
        path = unquote(urlsplit(self.path).path)
        name = path.strip("/")
        if path == "/api/saves":
            user = self.user()
            saves = self.saves_of(user) if user else {}
            return self.reply(200, {"user": user, "saves": saves})
        if path == "/api/nds/roms":
            return self.reply(200, {"roms": self.roms_list()})
        if path.startswith("/nds/roms/"):
            return self.rom(path[len("/nds/roms/"):])
        if path == "/login":
            # Back to the page they came from, and never to another site.
            to = parse_qs(urlsplit(self.path).query).get("to", ["/"])[0]
            ours = to in {f"/{game}/" for game in self.server.games}
            return self.reply(302, Location=to if ours else "/")
        if path == "/logout":
            return self.reply(302, Location=self.server.logout_url)
        if name in self.server.games:
            if not path.endswith("/"):
                return self.reply(308, Location=f"/{name}/")
            return self.game_page(name)
        found = self.server.files.get("/index.html" if path == "/" else path)
        if not found:
            return self.reply(404, {"error": "not found"})
        body, kind, etag = found
        # Always revalidated: a new build must show up on the next visit.
        if self.headers.get("If-None-Match", "").removeprefix("W/") == etag:
            return self.reply(304, ETag=etag, Cache_Control="no-cache")
        self.reply(200, body, kind, ETag=etag, Cache_Control="no-cache")

    do_HEAD = do_GET

    def do_PUT(self):
        # Refusals below leave the body unread, so the connection cannot be reused.
        self.close_connection = True
        prefix, _, game = urlsplit(self.path).path.rpartition("/")
        user = self.user()
        if not user:
            return self.reply(401, {"error": "not signed in"})
        if prefix != "/api/saves" or game not in self.server.games:
            return self.reply(404, {"error": "not found"})
        # Another site cannot send JSON here without a preflight, which this never answers.
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "send JSON"})
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.reply(411, {"error": "length required"})
        if not 0 <= length <= MAX_BODY:
            return self.reply(413, {"error": "too large"})
        try:
            body = json.loads(self.rfile.read(length))
            base, data, played = body["rev"], body["data"], body.get("played", 0)
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "bad save"})
        if type(base) is not int or type(played) is not int or not isinstance(data, str):
            return self.reply(400, {"error": "bad save"})
        self.close_connection = False
        # The page was opened by someone who has since signed out for someone else.
        if body.get("user", user) != user:
            return self.reply(401, {"error": "signed in as someone else"})
        ok, save = self.server.saves.write(user, game, base, data, played)
        self.reply(200, {"rev": save["rev"]}) if ok else self.reply(409, save)


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, web: Path, library: Path, saves: Path, dev_user=None, logout_url="/", roms=None):
        super().__init__(address, Handler)
        self.files = load_files(web) | load_files(library)
        self.games = sorted(
            p.name for p in library.iterdir() if (p / "index.html").is_file()
        )
        self.saves = Saves(saves)
        self.roms = roms
        self.dev_user = dev_user
        self.logout_url = logout_url

    def handle_error(self, request, client_address):
        # A browser closing its connection is not worth a traceback.
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--web", type=Path, required=True)
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--saves", type=Path, required=True)
    parser.add_argument("--roms", type=Path, help="directory of shared .nds ROMs")
    parser.add_argument("--port", type=int, default=8598)
    parser.add_argument("--dev-user", help="answer as this user when there is no login")
    parser.add_argument("--logout-url", default="/", help="where /logout leads")
    a = parser.parse_args()
    server = Server(("127.0.0.1", a.port), a.web, a.library, a.saves, a.dev_user, a.logout_url, a.roms)
    print(f"games: {', '.join(server.games)} on 127.0.0.1:{a.port}", file=sys.stderr)
    server.serve_forever()


if __name__ == "__main__":
    main()
