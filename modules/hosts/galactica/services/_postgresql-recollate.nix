# Repairs text indexes after a glibc update; the script says how and why. It runs each time
# PostgreSQL starts, because a new glibc always means a new PostgreSQL build and a restart.
# The first run was by hand on 2026-12-25, for glibc 2.42 to 2.44: seconds for most
# databases and 41 minutes for bitmagnet's 18 GB. Watch one with
# `journalctl -fu postgresql-recollate`.
{
  config,
  pkgs,
  ...
}: {
  systemd.services.postgresql-recollate = {
    description = "Rebuild PostgreSQL text indexes after a collation change";
    wantedBy = ["postgresql.service"];
    requires = ["postgresql.service"];
    after = ["postgresql.service"];
    path = [config.services.postgresql.finalPackage];
    serviceConfig = {
      Type = "oneshot";
      ExecStart = "${pkgs.python3}/bin/python3 ${./_postgresql-recollate.py}";
      User = "postgres";
      Group = "postgres";
    };
  };
}
