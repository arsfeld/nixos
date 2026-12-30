import http.client
import json
import tempfile
import threading
import unittest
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
        self.saves = root / "saves"
        self.srv = server.Server(
            ("127.0.0.1", 0), root / "web", root / "library", self.saves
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
            body = body if isinstance(body, str) else json.dumps(body)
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
        self.assertEqual(self.put(1, "stale"), (409, {"rev": 2, "data": "two"}))
        _, _, out = self.ask("GET", "/api/saves")
        self.assertEqual(
            json.loads(out), {"user": "ana", "saves": {"demo": {"rev": 2, "data": "two"}}}
        )
        self.assertEqual([p.name for p in (self.saves / "ana").iterdir()], ["demo.json"])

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
        for body in ("{", "[]", {"rev": "0", "data": ""}, {"rev": True, "data": ""}, {"rev": 0, "data": {}}):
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

    def test_static(self):
        self.assertEqual(self.ask("GET", "/", user=None)[2], b"home")
        self.assertEqual(self.ask("GET", "/demo")[0], 308)
        status, headers, _ = self.ask("GET", "/demo/js/a.js")
        self.assertEqual((status, headers["Content-Type"]), (200, "text/javascript; charset=utf-8"))
        self.assertEqual(
            self.ask("GET", "/demo/js/a.js", **{"If-None-Match": headers["ETag"]})[0], 304
        )
        self.assertEqual(self.ask("GET", "/demo/../../saves")[0], 404)


if __name__ == "__main__":
    unittest.main()
