"""Unit tests for the Immich screenshot archiver.

Hermetic: no database, no exiftool, no Immich library, so it runs in a Nix build.
"""

import io
import subprocess
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import archive

A = "aaaaaaaa-1111-2222-3333-444455556666"
B = "bbbbbbbb-1111-2222-3333-444455556666"
C = "cccccccc-1111-2222-3333-444455556666"


def row(id=A, name="IMG_1.PNG", path="/lib/1.png"):
    return {"id": id, "originalFileName": name, "originalPath": path}


class NameTest(unittest.TestCase):
    def test_screenshot_names(self):
        for name in ["Screenshot_2016.png", "Screen Shot 2015.png", "screen-shot.jpg", "my_SCREENSHOT.png"]:
            self.assertTrue(archive.named_screenshot(name), name)

    def test_other_names(self):
        for name in ["IMG_1.PNG", "screening.jpg", "Screen Recording.png", "sunscreen.jpg"]:
            self.assertFalse(archive.named_screenshot(name), name)


class MarkerTest(unittest.TestCase):
    def parse(self, stdout):
        done = subprocess.CompletedProcess([], 1, stdout=stdout, stderr="")
        with mock.patch.object(archive.subprocess, "run", return_value=done):
            return archive.read_comments(["/lib/1.png"])

    def test_reads_comments_and_files_without_one(self):
        out = '[{"SourceFile":"/a","UserComment":"Screenshot"},{"SourceFile":"/b"},{"SourceFile":"/c","UserComment":12}]'
        self.assertEqual(self.parse(out), {"/a": "Screenshot", "/b": "", "/c": "12"})

    def test_a_file_with_an_error_is_unread(self):
        self.assertEqual(self.parse('[{"SourceFile":"/a","Error":"File format error"}]'), {})

    def test_no_output_means_nothing_was_read(self):
        self.assertEqual(self.parse(""), {})

    def test_no_paths_does_not_start_exiftool(self):
        with mock.patch.object(archive.subprocess, "run") as run:
            self.assertEqual(archive.read_comments([]), {})
        run.assert_not_called()


class ClassifyTest(unittest.TestCase):
    def test_marker_must_match_exactly(self):
        rows = [row(A, path="/a"), row(B, path="/b"), row(C, path="/c")]
        comments = {"/a": "Screenshot", "/b": "Screenshot of a cat", "/c": ""}
        self.assertEqual(archive.classify(rows, comments), ([rows[0]], [rows[1], rows[2]], []))

    def test_unread_file_is_neither(self):
        self.assertEqual(archive.classify([row()], {}), ([], [], [row()]))

    def test_name_is_enough(self):
        shot = row(name="Screenshot_1.png")
        self.assertEqual(archive.classify([shot], {}), ([shot], [], []))


class StateTest(unittest.TestCase):
    def test_round_trip_and_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "checked"
            self.assertEqual(archive.load_state(path), set())
            archive.save_state(path, {A, B})
            self.assertEqual(archive.load_state(path), {A, B})
            self.assertEqual([p.name for p in Path(tmp).iterdir()], ["checked"])


class RunTest(unittest.TestCase):
    ROWS = [row(A, path="/a"), row(B, path="/b"), row(C, path="/c")]

    def go(self, rows=None, dry_run=False, checked=(), update=None):
        self.update = update or mock.Mock(side_effect=lambda ids: ids)
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "checked"
            if checked:
                archive.save_state(state, set(checked))
            with (
                mock.patch.object(archive, "query_candidates", return_value=rows or self.ROWS),
                mock.patch.object(archive, "read_comments", return_value={"/a": "Screenshot", "/b": ""}),
                mock.patch.object(archive, "archive_assets", self.update),
                redirect_stdout(io.StringIO()) as out,
            ):
                try:
                    archive.run(state, dry_run)
                finally:
                    self.state = archive.load_state(state)
                    self.out = out.getvalue()

    def test_archives_and_remembers_all_but_the_unread(self):
        self.go()
        self.update.assert_called_once_with([A])
        self.assertEqual(self.state, {A, B})
        self.assertIn(A, self.out)

    def test_checked_assets_are_left_alone(self):
        self.go(checked=[A])
        self.update.assert_not_called()
        self.assertEqual(self.state, {A, B})

    def test_dry_run_writes_nothing(self):
        self.go(dry_run=True)
        self.update.assert_not_called()
        self.assertEqual(self.state, set())
        self.assertIn(A, self.out)

    def test_failed_update_keeps_the_state(self):
        with self.assertRaises(subprocess.CalledProcessError):
            self.go(checked=[C], update=mock.Mock(side_effect=subprocess.CalledProcessError(3, "psql")))
        self.assertEqual(self.state, {C})


class SqlTest(unittest.TestCase):
    def test_a_bad_id_never_reaches_the_database(self):
        with mock.patch.object(archive, "psql") as psql, self.assertRaises(ValueError):
            archive.archive_assets(["x'; drop table asset; --"])
        psql.assert_not_called()


if __name__ == "__main__":
    unittest.main()
