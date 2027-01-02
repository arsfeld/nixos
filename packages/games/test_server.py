import hashlib
import http.client
import json
import tempfile
import threading
import time
import unittest
import unittest.mock
from pathlib import Path

import server


class ServerTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        (root / "web").mkdir()
        (root / "web/index.html").write_text("home")
        (root / "library/demo/js").mkdir(parents=True)
        (root / "library/demo/index.html").write_text("<html><head></head></html>")
        (root / "library/demo/js/a.js").write_text("1")
        (root / "library/demo/emu.wasm").write_bytes(b"\0asm")
        self.saves = root / "saves"
        self.roms = root / "roms"
        self.roms.mkdir()
        (self.roms / "Pokémon Test (U).nds").write_bytes(b"rom-data")
        (self.roms / "Pokémon Test (U).gbc").write_bytes(b"cart-data")
        (self.roms / "notes.txt").write_text("not a rom")
        self.srv = server.Server(
            ("127.0.0.1", 0), root / "web", root / "library", self.saves, roms=self.roms
        )
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

    def ask(self, method, path, body=None, user="ana", **headers):
        c = http.client.HTTPConnection(*self.srv.server_address, timeout=5)
        if user:
            headers["Remote-User"] = user
        if body is not None:
            headers.setdefault("Content-Type", "application/json")
            body = body if isinstance(body, (str, bytes)) else json.dumps(body)
        c.request(method, path, body, headers)
        r = c.getresponse()
        out = r.read()
        c.close()
        return r.status, dict(r.getheaders()), out

    def put(self, rev, data, **kw):
        status, _, out = self.ask("PUT", "/api/saves/demo", {"rev": rev, "data": data}, **kw)
        return status, json.loads(out)

    def test_save_round_trip_and_conflict(self):
        self.assertEqual(self.put(0, "one"), (200, {"rev": 1}))
        self.assertEqual(self.put(1, "two"), (200, {"rev": 2}))
        self.assertEqual(self.put(1, "stale"), (409, {"rev": 2, "data": "two", "played": 0}))
        got = self.saved()
        self.assertEqual((got["rev"], got["data"]), (2, "two"))
        self.assertEqual([p.name for p in (self.saves / "ana").iterdir()], ["demo.json"])

    def test_how_smoothly_a_game_ran(self):
        send = lambda body, **kw: self.ask("POST", "/api/pace", body, user=None, **kw)[0]
        self.assertEqual(send({"game": "demo", "mean": 16.7}), 204)
        self.assertEqual(send({"game": "demo", "at": "x\n"}), 204)
        log = (self.saves / ".pace.jsonl").read_text().splitlines()
        self.assertEqual([json.loads(line)["game"] for line in log], ["demo", "demo"])
        self.assertEqual(json.loads(log[0])["mean"], 16.7)
        self.assertEqual(send({"game": "other"}), 400)
        self.assertEqual(send([]), 400)
        self.assertEqual(send("{"), 400)
        self.assertEqual(send({"game": "demo", "x": "y" * 3000}), 413)
        self.assertEqual(send({"game": "demo"}, **{"Content-Type": "text/plain"}), 415)
        with unittest.mock.patch.object(server, "PACE_LOG", 10):
            self.assertEqual(send({"game": "demo"}), 204)
        self.assertEqual(len((self.saves / ".pace.jsonl").read_text().splitlines()), 1)
        self.assertEqual(json.loads(self.ask("GET", "/api/saves")[2])["user"], "ana")

    def saved(self):
        return json.loads(self.ask("GET", "/api/saves")[2])["saves"]["demo"]

    def test_when_a_game_was_last_played(self):
        self.assertEqual(self.saved()["played"], 0)
        now = time.time() * 1000
        self.put(0, "a")  # A page from before this was recorded: when it was written will do.
        self.assertLess(abs(self.saved()["played"] - now), 5000)
        for rev, (sent, kept) in enumerate([(5000, 5000), (3000, 5000)], 1):
            self.ask("PUT", "/api/saves/demo", {"rev": rev, "data": "a", "played": sent})
            self.assertEqual(self.saved()["played"], kept)
        self.ask("PUT", "/api/saves/demo", {"rev": 3, "data": "a", "played": int(now * 2)})
        self.assertLess(self.saved()["played"], now + 5000)

    def test_each_user_has_their_own_save(self):
        self.put(0, "ana's")
        self.assertEqual(self.put(0, "bo's", user="bo"), (200, {"rev": 1}))

    def test_guests_play_but_store_nothing(self):
        for user in (None, "../x", ".", "a/b"):
            status, _, out = self.ask("GET", "/api/saves", user=user)
            self.assertEqual((status, json.loads(out)), (200, {"user": None, "saves": {}}))
            status, _, out = self.ask("GET", "/demo/", user=user)
            self.assertEqual(status, 200)
            self.assertIn(b'"user": null, "rev": 0, "data": null', out)
            self.assertEqual(self.put(0, "x", user=user)[0], 401)
        self.assertFalse(self.saves.exists())

    def test_a_page_opened_by_someone_else_cannot_save(self):
        body = {"user": "bo", "rev": 0, "data": "bo's"}
        self.assertEqual(self.ask("PUT", "/api/saves/demo", body)[0], 401)
        self.assertEqual(self.ask("PUT", "/api/saves/demo", body, user="bo")[0], 200)

    def test_login_returns_only_to_our_pages(self):
        for to, back in {
            "": "/", "?to=/demo/": "/demo/", "?to=//evil.example": "/", "?to=/%5Cevil.example": "/",
            "?to=https://evil.example/": "/", "?to=/demo/%0d%0aX: 1": "/", "?to=/nope/": "/",
        }.items():
            status, headers, _ = self.ask("GET", "/login" + to.replace(" ", "%20"))
            self.assertEqual((status, headers["Location"]), (302, back), to)
        self.assertEqual(self.ask("GET", "/logout")[1]["Location"], "/")

    def test_bad_writes(self):
        self.assertEqual(self.ask("PUT", "/api/saves/nope", {"rev": 0, "data": ""})[0], 404)
        for body in ("{", "[]", {"rev": "0", "data": ""}, {"rev": True, "data": ""}, {"rev": 0, "data": "", "played": "1"}, {"rev": 0, "data": {}}):
            self.assertEqual(self.ask("PUT", "/api/saves/demo", body)[0], 400, body)
        plain = {"Content-Type": "text/plain"}
        self.assertEqual(self.ask("PUT", "/api/saves/demo", {"rev": 0, "data": ""}, **plain)[0], 415)
        # Only announced, not sent: the server hangs up without reading it, mid-send if it can.
        size = {"Content-Length": str(server.MAX_BODY + 1)}
        self.assertEqual(self.ask("PUT", "/api/saves/demo", "", **size)[0], 413)

    def test_page_carries_the_save_safely(self):
        self.put(0, '{"a":"</script><b>"}')
        _, headers, out = self.ask("GET", "/demo/")
        self.assertEqual(headers["Cache-Control"], "no-store")
        text = out.decode().split('id="cloud-save">')[1].split("</script>")[0]
        self.assertEqual(json.loads(text)["data"], '{"a":"</script><b>"}')

    def test_shared_roms_are_listed_and_served_to_anyone(self):
        status, _, out = self.ask("GET", "/api/nds/roms", user=None)
        self.assertEqual(status, 200)
        roms = json.loads(out)["roms"]
        self.assertEqual(
            roms,
            [{
                "name": "Pokémon Test (U).nds",
                "url": "/nds/roms/Pok%C3%A9mon%20Test%20%28U%29.nds",
                "size": 8,
            }],
        )
        status, headers, body = self.ask("GET", roms[0]["url"], user=None)
        self.assertEqual((status, body), (200, b"rom-data"))
        self.assertEqual(headers["Content-Type"], "application/octet-stream")
        self.assertEqual(headers["Content-Length"], "8")
        status, headers, body = self.ask("HEAD", roms[0]["url"], user=None)
        self.assertEqual((status, headers["Content-Length"], body), (200, "8", b""))
        self.assertEqual(self.ask("GET", "/nds/roms/notes.txt", user=None)[0], 404)
        self.assertEqual(self.ask("GET", "/nds/roms/%2e%2e/saves/x.nds", user=None)[0], 404)
        self.assertEqual(self.ask("GET", "/nds/roms/missing.nds", user=None)[0], 404)

    def test_shared_gen1recomp_cartridges_are_listed_and_served(self):
        status, _, out = self.ask("GET", "/api/gen1recomp/roms", user=None)
        self.assertEqual(status, 200)
        roms = json.loads(out)["roms"]
        self.assertEqual(
            roms,
            [{
                "name": "Pokémon Test (U).gbc",
                "url": "/gen1recomp/roms/Pok%C3%A9mon%20Test%20%28U%29.gbc",
                "size": 9,
                "sha1": hashlib.sha1(b"cart-data").hexdigest(),
            }],
        )
        status, headers, body = self.ask("GET", roms[0]["url"], user=None)
        self.assertEqual((status, body), (200, b"cart-data"))
        self.assertEqual(headers["Content-Type"], "application/octet-stream")
        self.assertEqual(headers["Content-Length"], "9")
        status, headers, body = self.ask("HEAD", roms[0]["url"], user=None)
        self.assertEqual((status, headers["Content-Length"], body), (200, "9", b""))
        self.assertEqual(self.ask("GET", "/gen1recomp/roms/notes.txt", user=None)[0], 404)
        self.assertEqual(self.ask("GET", "/gen1recomp/roms/%2e%2e/saves/x.gbc", user=None)[0], 404)
        self.assertEqual(self.ask("GET", "/gen1recomp/roms/missing.gbc", user=None)[0], 404)
        self.assertEqual(self.ask("GET", "/gen1recomp/roms/Pok%C3%A9mon%20Test%20%28U%29.nds", user=None)[0], 404)

    def test_fast_resume_states_stay_per_user(self):
        binary = {"Content-Type": "application/octet-stream"}
        self.assertEqual(self.ask("PUT", "/api/nds/state/ADAE", b"saved-state", **binary)[0], 200)
        status, headers, out = self.ask("GET", "/api/nds/state/ADAE")
        self.assertEqual((status, out), (200, b"saved-state"))
        self.assertEqual((headers["Content-Type"], headers["Cache-Control"]),
                         ("application/octet-stream", "no-store"))
        self.assertEqual(self.ask("GET", "/api/nds/state/ADAE", user="bo")[0], 404)
        self.assertEqual(self.ask("GET", "/api/nds/state/ADAE", user=None)[0], 401)
        self.assertEqual(self.ask("PUT", "/api/nds/state/ADAE", b"x", user=None, **binary)[0], 401)
        self.assertEqual(self.ask("PUT", "/api/nds/state/ADAE", b"x")[0], 415)
        self.assertEqual(self.ask("PUT", "/api/nds/state/..%2Fdemo", b"x", **binary)[0], 404)
        self.assertEqual(self.ask("PUT", "/api/nds/state/ADAE", b"", **binary)[0], 413)
        size = {"Content-Length": str(server.MAX_STATE + 1), **binary}
        self.assertEqual(self.ask("PUT", "/api/nds/state/ADAE", "", **size)[0], 413)
        self.assertEqual(self.ask("DELETE", "/api/nds/state/ADAE", user="bo")[0], 200)
        self.assertEqual(self.ask("GET", "/api/nds/state/ADAE")[0], 200)
        self.assertEqual(self.ask("DELETE", "/api/nds/state/ADAE")[0], 200)
        self.assertEqual(self.ask("GET", "/api/nds/state/ADAE")[0], 404)

    def test_static(self):
        self.assertEqual(self.ask("GET", "/", user=None)[2], b"home")
        self.assertEqual(self.ask("GET", "/demo")[0], 308)
        status, headers, _ = self.ask("GET", "/demo/js/a.js")
        self.assertEqual((status, headers["Content-Type"]), (200, "text/javascript; charset=utf-8"))
        self.assertEqual(
            self.ask("GET", "/demo/js/a.js", **{"If-None-Match": headers["ETag"]})[0], 304
        )
        status, headers, _ = self.ask("GET", "/demo/emu.wasm")
        self.assertEqual((status, headers["Content-Type"]), (200, "application/wasm"))
        self.assertEqual(self.ask("GET", "/demo/../../saves")[0], 404)


if __name__ == "__main__":
    unittest.main()
