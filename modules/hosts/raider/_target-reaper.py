"""Delete Cargo target directories that saw no build for --idle-days."""
import argparse
import os
import shutil
import sys
import time
from pathlib import Path

WORKTREE_GLOBS = ("Code/*/.claude/worktrees/*", ".t3-server/worktrees/*/*")
SKIP_DIRS = {".git", ".devenv", ".direnv", "node_modules"}


def cargo_targets(worktree):
    for root, dirs, _ in os.walk(worktree):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        if "target" not in dirs:
            continue
        path = Path(root, "target")
        if path.is_symlink():
            continue
        # Cargo writes at least one of these; anything else named "target"
        # may be source or a fixture.
        if any((path / m).is_file() for m in ("CACHEDIR.TAG", ".rustc_info.json")):
            dirs.remove("target")
            yield path


def built_since(target, cutoff):
    # Files only: kache's dedup daemon keeps touching the directories.
    for root, _, files in os.walk(target):
        for name in files:
            try:
                if os.lstat(os.path.join(root, name)).st_mtime >= cutoff:
                    return True
            except FileNotFoundError:
                return True  # changing under us, so in use
    return False


def in_use(target):
    prefix = f"{target}/"
    for proc in Path("/proc").glob("[0-9]*"):
        try:
            links = [proc / "cwd", proc / "exe", *(proc / "fd").iterdir()]
            maps = (proc / "maps").read_text(errors="replace")
        except OSError:
            continue  # gone, or another user's
        if prefix in maps:
            return True
        for link in links:
            try:
                if f"{os.readlink(link)}/".startswith(prefix):
                    return True
            except OSError:
                pass
    return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--idle-days", type=float, default=7)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    cutoff = time.time() - args.idle_days * 86400
    failed = False
    for pattern in WORKTREE_GLOBS:
        for worktree in sorted(Path.home().glob(pattern)):
            for target in cargo_targets(worktree):
                if built_since(target, cutoff) or in_use(target):
                    continue
                print("would delete" if args.dry_run else "deleting", target, flush=True)
                if args.dry_run:
                    continue
                try:
                    shutil.rmtree(target)
                except OSError as e:
                    print(f"failed: {e}", file=sys.stderr)
                    failed = True
    return failed


sys.exit(main())
