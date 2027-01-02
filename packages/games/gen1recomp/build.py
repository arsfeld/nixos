#!/usr/bin/env python3
"""Builds the browser version of gen1recomp: build.py GAME_SOURCE LOVE_JS OUT

GAME_SOURCE is the project's source (package.nix fetches it without the parts below), LOVE_JS
2dengine's love.js (LÖVE built for browsers), OUT the game's folder in the games library.
"""
import re
import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).parent
# The launcher's licence does not let anyone else distribute it (LICENSE.MD, term 2).
LAUNCHER = {
    "src/import/LauncherView.lua", "src/import/LauncherSettings.lua", "src/import/OnlinePanel.lua",
    "src/import/CartLabelArt.lua", "src/import/CartShape.lua", "src/mods/LauncherMods.lua",
    "src/import/RomImporter.lua", "assets/launcher", "assets/labels",
}
# Pictures only the launcher and later consoles' games use. Their code stays: shared modules load it.
LATER = {"assets/game3", "assets/models", "assets/box", "src/import/gba/syms"}
TAKE = ["main.lua", "LICENSE.MD", "src", "data", "assets", "tools/rom_manifest*.json"]
# Small changes where the game leans on threads or a desktop's clock. A missing one stops the build.
CHANGES = {
    # Without a sound thread a song's first buffers hold up the picture; the rest follow a frame apart.
    "src/core/ChipAudio.lua": [("local MUSIC_FILL_INITIAL = 4", "local MUSIC_FILL_INITIAL = 1")],
    # Queueable sources cannot be looped. The chip player handles its own looping; skipping the
    # call keeps the browser's audio exception from escaping Lua pcall.
    "src/core/Music.lua": [
        ("    pcall(src.setLooping, src, wantLoop)", "    if not isChip then pcall(src.setLooping, src, wantLoop) end"),
    ],
    # The browser sets the pace. Waiting here as well would only burn time.
    "main.lua": [
        ("local paced = pacingEnabled()", "local paced = false"),
        # SDL sends a synthesized istouch mouse twin beside every browser touch. The mouseTouch
        # path would feed that twin into the touch controls as well, so each tap fired twice (the
        # hotbar opened and closed in the same tap). Real mice have istouch false and still work.
        (
            '  if mouseTouch then\n'
            '    -- the mouse is standing in for a finger: the touch path owns it, and\n'
            '    -- feeding the same press back in as a mouse pointer would double it\n'
            '    if Game and button == 1 then Game:touchpressed("mouse", x, y) end\n'
            '    return\n'
            '  end',
            '  if mouseTouch then\n'
            '    -- the mouse is standing in for a finger: the touch path owns it, and\n'
            '    -- feeding the same press back in as a mouse pointer would double it\n'
            '    if istouch then return end\n'
            '    if Game and button == 1 then Game:touchpressed("mouse", x, y) end\n'
            '    return\n'
            '  end',
        ),
        (
            '  if mouseTouch then\n'
            '    if Game and button == 1 then Game:touchreleased("mouse", x, y) end\n'
            '    return\n'
            '  end',
            '  if mouseTouch then\n'
            '    if istouch then return end\n'
            '    if Game and button == 1 then Game:touchreleased("mouse", x, y) end\n'
            '    return\n'
            '  end',
        ),
        (
            '  if mouseTouch then\n'
            '    if Game and love.mouse.isDown(1) then Game:touchmoved("mouse", x, y) end\n'
            '    return\n'
            '  end',
            '  if mouseTouch then\n'
            '    if istouch then return end\n'
            '    if Game and love.mouse.isDown(1) then Game:touchmoved("mouse", x, y) end\n'
            '    return\n'
            '  end',
        ),
    ],
}
OVERLAY = {
    "conf.lua": "conf.lua", "web/bit.lua": "bit.lua", "web/compat.lua": "compat.lua", "web/guard.lua": "guard.lua",
    "src/import/RomImporter.lua": "RomImporter.lua", "src/mods/LauncherMods.lua": "LauncherMods.lua",
}


def dropped(rel: str) -> bool:
    return any(rel == d or rel.startswith(d + "/") for d in LAUNCHER | LATER)


def plain(code: bytes) -> bytes:
    """LuaJIT's \\xNN and \\u{NNNN} in strings, as the \\ddd that Lua 5.1 knows. It has no goto
    either; the few files with one only need to load, since they read Game Boy Advance cartridges."""
    label = rb"(?m)^(\s*)::\w+::"
    if re.search(label, code):
        code = re.sub(rb"\bgoto (\w+)", rb'error("goto \1")', re.sub(label, rb"\1", code))
    def decimal(m):
        raw = bytes([int(m[2], 16)]) if m[2] else chr(int(m[3], 16)).encode()
        return m[1] + b"".join(b"\\%03d" % b for b in raw)
    return re.sub(rb"(?<!\\)((?:\\\\)*)\\(?:x([0-9a-fA-F]{2})|u\{([0-9a-fA-F]+)\})", decimal, code)


def main(source: Path, lovejs: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    files = {}
    for pattern in TAKE:
        for top in source.glob(pattern):
            for p in [top] if top.is_file() else sorted(top.rglob("*")):
                rel = p.relative_to(source).as_posix()
                if p.is_file() and not dropped(rel):
                    files[rel] = p
    files["conf_game.lua"] = source / "conf.lua"
    for rel, name in OVERLAY.items():
        files[rel] = HERE / "lua" / name
    with zipfile.ZipFile(out / "game.love", "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel in sorted(files):
            # A fixed date, so the same source always gives the same file.
            body = files[rel].read_bytes()
            if rel.endswith(".lua"):
                body = plain(body)
            if rel in CHANGES:
                for old, new in CHANGES[rel]:
                    old, new = old.encode(), new.encode()
                    if body.count(old) != 1:
                        sys.exit(f"{rel} no longer has: {old.decode()}")
                    body = body.replace(old, new)
            z.writestr(zipfile.ZipInfo(rel, (1980, 1, 1, 0, 0, 0)), body, zipfile.ZIP_DEFLATED)

    for name in ("love.js", "love.wasm"):
        (out / name).write_bytes((lovejs / "11.5" / name).read_bytes())
    (out / "LICENSE.txt").write_bytes((source / "LICENSE.MD").read_bytes())
    (out / "LICENSE-love.txt").write_bytes((lovejs / "license.txt").read_bytes())
    for p in (HERE / "page").iterdir():
        (out / p.name).write_bytes(p.read_bytes())


if __name__ == "__main__":
    main(*map(Path, sys.argv[1:]))
