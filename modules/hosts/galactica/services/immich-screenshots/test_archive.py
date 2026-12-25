"""Unit tests for the Immich screenshot archiver.

Hermetic: no database, no exiftool, no Immich library, so it runs in a Nix build.
"""

import io
import json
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


class NotesTest(unittest.TestCase):
    ROWS = [
        {"id": A, "originalFileName": "label.heic", "keep": False},
        {"id": B, "originalFileName": "beach.heic", "keep": False},
        {"id": C, "originalFileName": "family.heic", "keep": True},
    ]
    SCORES = {A: archive.NOTE_CUTOFF, B: archive.NOTE_CUTOFF - 0.001}

    def go(self, dry_run=False, checked=(), scores=None, update=None):
        self.update = update or mock.Mock(side_effect=lambda ids: ids)
        self.score = scores or mock.Mock(side_effect=lambda ids: {i: self.SCORES[i] for i in ids})
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp) / "notes-checked"
            if checked:
                archive.save_state(state, set(checked))
            with (
                mock.patch.object(archive, "query_note_candidates", return_value=self.ROWS),
                mock.patch.object(archive, "note_scores", self.score),
                mock.patch.object(archive, "archive_assets", self.update),
                redirect_stdout(io.StringIO()) as out,
            ):
                try:
                    archive.run_notes(state, dry_run)
                finally:
                    self.state = archive.load_state(state)
                    self.out = out.getvalue()

    def test_archives_from_the_cutoff_up(self):
        self.go()
        self.update.assert_called_once_with([A])
        self.assertEqual(self.state, {A, B, C})
        self.assertIn(A, self.out)

    def test_kept_photos_are_not_even_scored(self):
        self.go()
        self.score.assert_called_once_with([A, B])

    def test_checked_photos_are_left_alone(self):
        self.go(checked=[A, B])
        self.score.assert_not_called()
        self.update.assert_not_called()
        self.assertEqual(self.state, {A, B, C})

    def test_a_photo_without_a_score_is_retried(self):
        self.go(scores=mock.Mock(return_value={A: 0.1}))
        self.assertEqual(self.state, {A, C})

    def test_dry_run_writes_nothing(self):
        self.go(dry_run=True)
        self.update.assert_not_called()
        self.assertEqual(self.state, set())
        self.assertIn(A, self.out)

    def test_failures_keep_the_state(self):
        with self.assertRaises(OSError):
            self.go(checked=[B], scores=mock.Mock(side_effect=OSError("refused")))
        self.assertEqual(self.state, {B})
        with self.assertRaises(subprocess.CalledProcessError):
            self.go(checked=[B], update=mock.Mock(side_effect=subprocess.CalledProcessError(3, "psql")))
        self.assertEqual(self.state, {B})


class EmbedTest(unittest.TestCase):
    def embed(self, answer):
        with mock.patch.object(archive.urllib.request, "urlopen", return_value=io.BytesIO(answer)) as urlopen:
            result = archive.embed("a photo of a receipt")
        self.request = urlopen.call_args.args[0]
        return result

    def test_asks_for_the_model_and_returns_a_vector(self):
        self.assertEqual(self.embed(b'{"clip": "[0.5,-1]"}'), "[0.5, -1.0]")
        self.assertIn(archive.CLIP_MODEL.encode(), self.request.data)
        self.assertIn(b"a photo of a receipt", self.request.data)

    def test_an_answer_that_is_not_a_vector_is_refused(self):
        with self.assertRaises(ValueError):
            self.embed(json.dumps({"clip": "['x'); drop table asset"}).encode())


class MainTest(unittest.TestCase):
    def test_a_failing_model_does_not_stop_the_screenshots(self):
        with (
            mock.patch.dict(archive.os.environ, {"STATE_DIR": "/state"}),
            mock.patch.object(archive.sys, "argv", ["archive.py"]),
            mock.patch.object(archive, "run") as run,
            mock.patch.object(archive, "run_notes", side_effect=OSError("refused")),
            redirect_stdout(io.StringIO()),
        ):
            self.assertEqual(archive.main(), 1)
        run.assert_called_once_with(Path("/state/checked"), False)

    def test_a_failing_screenshot_pass_does_not_stop_the_notes(self):
        with (
            mock.patch.dict(archive.os.environ, {"STATE_DIR": "/state"}),
            mock.patch.object(archive.sys, "argv", ["archive.py", "--dry-run"]),
            mock.patch.object(archive, "run", side_effect=subprocess.CalledProcessError(3, ["psql"])),
            mock.patch.object(archive, "run_notes") as notes,
            redirect_stdout(io.StringIO()),
        ):
            self.assertEqual(archive.main(), 1)
        notes.assert_called_once_with(Path("/state/notes-checked"), True)


class SqlTest(unittest.TestCase):
    def test_a_bad_id_is_never_scored(self):
        with (
            mock.patch.object(archive, "psql") as psql,
            mock.patch.object(archive, "embed", return_value="[1.0]"),
            self.assertRaises(ValueError),
        ):
            archive.note_scores(["x'; drop table asset; --"])
        psql.assert_not_called()

    def test_a_bad_id_never_reaches_the_database(self):
        with mock.patch.object(archive, "psql") as psql, self.assertRaises(ValueError):
            archive.archive_assets(["x'; drop table asset; --"])
        psql.assert_not_called()


if __name__ == "__main__":
    unittest.main()
