import importlib.util
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

spec = importlib.util.spec_from_file_location("sdp", os.environ["SCRIPT"])
sdp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sdp)

CONFIG = '''"InstallConfigStore"
{
\t"Software"
\t{
\t\t"valve"
\t\t{
\t\t\t"Steam"
\t\t\t{
\t\t\t\t"Rate"\t\t"30000"
\t\t\t\t"Path"\t\t"C:\\\\x \\"q\\" {y}"
\t\t\t\t"CompatToolMapping"
\t\t\t\t{
\t\t\t\t\t"10"
\t\t\t\t\t{
\t\t\t\t\t\t"name"\t\t"proton_experimental"
\t\t\t\t\t\t"config"\t\t""
\t\t\t\t\t\t"priority"\t\t"250"
\t\t\t\t\t}
\t\t\t\t\t"20"
\t\t\t\t\t{
\t\t\t\t\t\t"name"\t\t""
\t\t\t\t\t\t"config"\t\t""
\t\t\t\t\t\t"priority"\t\t"250"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
'''


class Test(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.root = Path(self.dir.name) / "Steam"
        self.other = Path(self.dir.name) / "win"
        (self.root / "config").mkdir(parents=True)
        self.config = self.root / "config/config.vdf"
        self.config.write_text(CONFIG)
        for library, app in ((self.root, "10"), (self.root, "20"), (self.root, "0"), (self.root, "1493710"), (self.other, "1466860")):
            (library / "steamapps/compatdata" / app / "pfx").mkdir(parents=True)
        # A native Linux game: Steam still makes the directory, without a prefix.
        (self.root / "steamapps/compatdata/389140").mkdir()
        (self.root / "steamapps/libraryfolders.vdf").write_text(
            f'"libraryfolders"\n{{\n"1"\n{{\n"path" "{self.other}"\n}}\n"2"\n{{\n"path" "/absent"\n}}\n}}\n')
        patch = mock.patch.object(Path, "home", return_value=Path(self.dir.name))
        patch.start()
        self.addCleanup(patch.stop)

    def run_main(self):
        sdp.main(["x", "GE-Proton", str(self.root)])

    def mapping(self):
        node = sdp.parse(self.config.read_text())
        for key in ("InstallConfigStore", "Software", "Valve", "Steam", "CompatToolMapping"):
            node = sdp.find(node, key)
        return {k: (sdp.find(v, "name"), sdp.find(v, "priority")) for k, v in node}

    def test_round_trip_is_exact(self):
        self.assertEqual(sdp.dump(sdp.parse(CONFIG)), CONFIG)

    def test_sets_default_and_games_but_keeps_a_choice(self):
        self.run_main()
        self.assertEqual(self.mapping(), {
            "0": ("GE-Proton", "75"),
            "10": ("proton_experimental", "250"),
            "20": ("GE-Proton", "250"),
            "1466860": ("GE-Proton", "250"),
        })
        self.assertIn('"Path"\t\t"C:\\\\x \\"q\\" {y}"', self.config.read_text())

    def test_second_run_writes_nothing(self):
        self.run_main()
        before = self.config.stat().st_ino
        self.run_main()
        self.assertEqual(self.config.stat().st_ino, before)

    def test_mapping_block_missing(self):
        self.config.write_text('"InstallConfigStore"\n{\n}\n')
        self.run_main()
        self.assertEqual(self.mapping()["0"], ("GE-Proton", "75"))

    def test_running_steam_is_left_alone(self):
        with mock.patch.object(sdp, "steam_running", return_value=True):
            self.run_main()
        self.assertEqual(self.config.read_text(), CONFIG)

    def test_stale_pid_is_not_running(self):
        (Path(self.dir.name) / ".steam").mkdir()
        (Path(self.dir.name) / ".steam/steam.pid").write_text(str(os.getpid()))
        self.assertFalse(sdp.steam_running(self.root))  # python, not steam

    def test_damaged_file_is_left_alone(self):
        self.config.write_text(CONFIG[:-3])
        with self.assertRaises(ValueError):
            self.run_main()
        self.assertEqual(self.config.read_text(), CONFIG[:-3])


if __name__ == "__main__":
    unittest.main()
