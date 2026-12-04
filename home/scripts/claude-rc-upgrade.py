"""Restart claude-rc-* remote-control servers onto the latest Claude Code.

A server fixes its version when it starts, and every session it spawns uses
the same binary, so a new release only arrives on a restart. Restarting keeps
the sessions (bridge-pointer.json reattaches the environment and a session's
process is spawned again on its next message) but kills a turn in flight, so a
unit is restarted only when none of its sessions is working:

- no Bash tool is running: each one, background ones included, is a
  `bash -c source ~/.claude/shell-snapshots/...` inside the unit's cgroup;
- no transcript under the session's project directory was written in the
  last QUIET minutes, which covers streaming and the other tools.

A unit that is busy, or whose build failed, is tried again every RETRY until
DEADLINE; the next day's run starts over.

Usage: claude-rc-upgrade [--dry-run] FLAKEREF PROJECT...
"""

import os
import subprocess
import sys
import time
from pathlib import Path

QUIET = 10 * 60
RETRY = 30 * 60
DEADLINE = 20 * 60 * 60
PROJECTS = Path.home() / ".claude" / "projects"


def log(msg):
    print(msg, flush=True)


def run(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True).stdout.strip()


def latest(flakeref):
    """Build the newest Claude Code; the restart's own `nix run` then reuses it."""
    out = run("nix", "build", "--no-link", "--print-out-paths", "--refresh", flakeref)
    return out.splitlines()[-1]


def unit_procs(unit):
    cg = run("systemctl", "--user", "show", "-p", "ControlGroup", "--value", unit)
    if not cg:
        return []
    procs = []
    for f in Path("/sys/fs/cgroup" + cg).rglob("cgroup.procs"):
        for line in f.read_text().split():
            try:
                cmd = Path(f"/proc/{line}/cmdline").read_bytes().split(b"\0")
                procs.append((int(line), [a.decode(errors="replace") for a in cmd]))
            except OSError:
                pass
    return procs


def store_path(pid):
    exe = os.readlink(f"/proc/{pid}/exe")
    return "/".join(exe.split("/")[:4])


def transcript_dir(cwd):
    return PROJECTS / cwd.replace("/", "-").replace(".", "-")


def busy_reason(procs, now):
    for pid, cmd in procs:
        if any("/.claude/shell-snapshots/" in a for a in cmd):
            return f"a tool is running (pid {pid})"
    for pid, cmd in procs:
        if "--sdk-url" not in cmd:
            continue
        try:
            d = transcript_dir(os.readlink(f"/proc/{pid}/cwd"))
        except OSError:
            continue
        if not d.is_dir():
            continue
        for f in d.rglob("*.jsonl"):
            try:
                age = now - f.stat().st_mtime
            except OSError:
                continue
            if age < QUIET:
                return f"{f.name} written {int(age)}s ago"
    return None


def attempt(unit, target, dry_run):
    """Return True when the unit needs nothing more today."""
    procs = unit_procs(unit)
    servers = [pid for pid, cmd in procs if "remote-control" in cmd]
    if not servers:
        log(f"{unit}: no server running, skipped")
        return True
    current = store_path(servers[0])
    if current == target:
        log(f"{unit}: already on {current}")
        return True
    reason = busy_reason(procs, time.time())
    if reason:
        log(f"{unit}: busy, {reason}; on {current}, will retry")
        return False
    if dry_run:
        log(f"{unit}: idle, would restart {current} -> {target}")
        return True
    log(f"{unit}: idle, restarting {current} -> {target}")
    run("systemctl", "--user", "restart", unit)
    return True


def main():
    args = sys.argv[1:]
    dry_run = "--dry-run" in args
    args = [a for a in args if a != "--dry-run"]
    flakeref, projects = args[0], args[1:]
    pending = [f"claude-rc-{p}" for p in projects]
    start = time.time()
    while True:
        try:
            target = latest(flakeref)
        except subprocess.CalledProcessError as e:
            log(f"build of {flakeref} failed, will retry: {e.stderr.strip()[-500:]}")
        else:
            pending = [u for u in pending if not attempt(u, target, dry_run)]
        if not pending or dry_run:
            return 0
        if time.time() - start + RETRY > DEADLINE:
            log(f"giving up until tomorrow: {' '.join(pending)}")
            return 1
        time.sleep(RETRY)


if __name__ == "__main__":
    sys.exit(main())
