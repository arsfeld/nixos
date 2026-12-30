"""Make one compatibility tool Steam's default, for every Windows game.

Usage: steam-default-proton TOOL [STEAM_ROOT]

Steam picks a game's tool in this order: the game's own setting, Valve's pin
for that game, a native Linux build, then the global default. The global
default therefore never reaches a game Valve has pinned, so this writes the
global default and also a per-game setting for each game that already has a
Proton prefix (steamapps/compatdata/<id>/pfx). Native games have at most an
empty compatdata directory and are left alone, and so is any game whose tool
was chosen by hand in Steam.

Steam rewrites config.vdf when it exits, so nothing is done while it runs.
Every failure is reported and ignored: this must never stop Steam starting.
"""

import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

# The priorities Steam itself writes for the global default and a game's own setting.
DEFAULT_PRIORITY = "75"
GAME_PRIORITY = "250"
# Prefix directories that are not a game's: none, and Proton Experimental's own.
NOT_GAMES = {"0", "1493710"}

TOKEN = re.compile(r'\s*(?:"((?:[^"\\]|\\.)*)"|([{}]))', re.S)


def parse(text):
    """Parse VDF text into nested lists of [key, value], strings kept escaped."""
    text = text.rstrip()
    root, stack, key, pos = [], [], None, 0
    current = root
    while pos < len(text):
        match = TOKEN.match(text, pos)
        if not match:
            raise ValueError(f"unexpected text at offset {pos}")
        pos = match.end()
        string, brace = match.groups()
        if brace == "{":
            if key is None:
                raise ValueError("block without a name")
            block = []
            current.append([key, block])
            stack.append(current)
            current, key = block, None
        elif brace == "}":
            if key is not None or not stack:
                raise ValueError("unbalanced block")
            current = stack.pop()
        elif key is None:
            key = string
        else:
            current.append([key, string])
            key = None
    if stack or key is not None:
        raise ValueError("file ends inside a block")
    return root


def dump(items, depth=0):
    """Write the nested lists the way Steam does."""
    tabs = "\t" * depth
    out = []
    for key, value in items:
        if isinstance(value, list):
            out.append(f'{tabs}"{key}"\n{tabs}{{\n{dump(value, depth + 1)}{tabs}}}\n')
        else:
            out.append(f'{tabs}"{key}"\t\t"{value}"\n')
    return "".join(out)


def find(items, key):
    """The value for KEY; Steam is not consistent about the case of its keys."""
    for item in items:
        if item[0].lower() == key.lower():
            return item[1]
    return None


def block(items, key):
    """The block called KEY, created if missing."""
    value = find(items, key)
    if value is None:
        value = []
        items.append([key, value])
    if not isinstance(value, list):
        raise ValueError(f"{key} is not a block")
    return value


def steam_running(root):
    """Whether the process in steam.pid is a live Steam."""
    for pid_file in (Path.home() / ".steam/steam.pid", root / "steam.pid"):
        try:
            pid = int(pid_file.read_text().strip())
            if "steam" in Path(f"/proc/{pid}/comm").read_text():
                return True
        except (OSError, ValueError):
            continue
    return False


def prefixed_games(root):
    """App ids with a Proton prefix, in every library folder."""
    libraries = {root}
    try:
        folders = parse((root / "steamapps/libraryfolders.vdf").read_text())
        for _, folder in block(folders, "libraryfolders"):
            path = find(folder, "path") if isinstance(folder, list) else None
            if path:
                libraries.add(Path(path.replace("\\\\", "\\")))
    except (OSError, ValueError) as error:
        print(f"steam-default-proton: library folders: {error}", file=sys.stderr)
    ids = set()
    for library in libraries:
        compatdata = library / "steamapps/compatdata"
        try:
            names = os.listdir(compatdata)
        except OSError:
            continue  # not mounted, or no Windows game there
        ids.update(
            name for name in names
            if name.isdigit() and name not in NOT_GAMES and (compatdata / name / "pfx").is_dir()
        )
    return sorted(ids, key=int)


def apply(config, tool, games):
    """Set the default and the per-game tools; return whether anything changed."""
    before = dump(config)
    steam = block(block(block(config, "InstallConfigStore"), "Software"), "Valve")
    mapping = block(block(steam, "Steam"), "CompatToolMapping")

    def assign(app, priority):
        entry = block(mapping, app)
        entry[:] = [["name", tool], ["config", ""], ["priority", priority]]

    assign("0", DEFAULT_PRIORITY)
    for app in games:
        entry = find(mapping, app)
        # Unticking "force a tool" leaves an entry with an empty name.
        if not isinstance(entry, list) or not find(entry, "name"):
            assign(app, GAME_PRIORITY)
    return dump(config) != before


def main(argv):
    tool = argv[1]
    root = Path(argv[2]) if len(argv) > 2 else Path.home() / ".local/share/Steam"
    path = root / "config/config.vdf"
    if not path.exists() or steam_running(root):
        return  # never logged in yet, or Steam would overwrite the change
    config = parse(path.read_text())
    if not apply(config, tool, prefixed_games(root)):
        return
    shutil.copy2(path, path.with_name("config.vdf.before-default-proton"))
    # Same directory, so the rename is atomic; it keeps the file's 0600-style mode.
    fd, temporary = tempfile.mkstemp(dir=path.parent, prefix=".config.vdf.")
    try:
        with os.fdopen(fd, "w") as file:
            file.write(dump(config))
        shutil.copymode(path, temporary)
        os.replace(temporary, path)
    except BaseException:
        os.unlink(temporary)
        raise
    print(f"steam-default-proton: {tool} is now the default", file=sys.stderr)


if __name__ == "__main__":
    try:
        main(sys.argv)
    except Exception as error:
        print(f"steam-default-proton: left unchanged: {error}", file=sys.stderr)
