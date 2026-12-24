# Delete Cargo target directories of agent worktrees nobody builds in any more.
#
# Every agent session gets its own worktree, and each one grows its own target/,
# single ones past 100 GB. Nothing removed them when the work was done, and on
# 2026-12-24 they held over 500 GB of /home. Only build output goes: the worktree, its
# branch and any uncommitted files stay. Main checkouts are never touched.
#
# `target-reaper --dry-run` prints what a run would delete.
{
  configurations.nixos.raider.module = {pkgs, ...}: let
    reaper = pkgs.writers.writePython3Bin "target-reaper" {doCheck = false;} ./_target-reaper.py;
  in {
    environment.systemPackages = [reaper];

    systemd.user.services.target-reaper = {
      description = "Delete idle Cargo target directories in agent worktrees";
      serviceConfig = {
        Type = "oneshot";
        ExecStart = "${reaper}/bin/target-reaper --idle-days 7";
        Nice = 19;
        IOSchedulingClass = "idle";
      };
    };

    systemd.user.timers.target-reaper = {
      wantedBy = ["timers.target"];
      timerConfig = {
        OnCalendar = "Sun *-*-* 04:43:00";
        Persistent = true;
      };
    };
  };
}
