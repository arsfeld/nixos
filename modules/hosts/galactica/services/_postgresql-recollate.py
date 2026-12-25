"""Rebuild text indexes after a glibc update has changed how text sorts.

An index on libc-collated text is ordered by the glibc that built it. When glibc's collation
version changes, Postgres warns on every connection, and lookups can miss rows if the order
really did change. For each database whose recorded version is out of date, rebuild those
indexes and then record the new version. With nothing out of date it does nothing.

REINDEX CONCURRENTLY keeps the database usable. A database that fails (duplicate keys, say)
keeps its old version, so the next start tries again.
"""

import subprocess
import sys

OUTDATED = """
select datname from pg_database
where datallowconn and datcollversion <> pg_database_collation_actual_version(oid)
order by pg_database_size(oid)
"""

# An interrupted REINDEX CONCURRENTLY leaves an invalid copy, which would be reindexed too.
LEFTOVERS = r"""
select format('drop index concurrently %s', indexrelid::regclass)
from pg_index join pg_class c on c.oid = indexrelid
where not indisvalid and relname ~ '_cc(new|old)\d*$'
"""

# 950 and 951 are the C and POSIX collations, which never change.
TEXT_INDEXES = """
select format('reindex index concurrently %s', i.indexrelid::regclass)
from pg_index i join pg_class c on c.oid = i.indexrelid
where c.relkind = 'i' and c.relpersistence = 'p'
  and exists (select 1 from unnest(i.indcollation::oid[]) x where x not in (0, 950, 951))
order by pg_relation_size(i.indexrelid)
"""


def psql(database: str, sql: str) -> str:
    return subprocess.run(
        ["psql", "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-d", database],
        input=f"set client_min_messages = error;\nset maintenance_work_mem = '1GB';\n{sql};\n",
        stdout=subprocess.PIPE,
        text=True,
        check=True,
    ).stdout


def recollate(database: str) -> None:
    # In turn: the leftovers must be gone before the indexes are listed.
    for query in (LEFTOVERS, TEXT_INDEXES):
        for statement in psql(database, query).splitlines():
            print(f"{database}: {statement}", flush=True)
            psql(database, statement)
    quoted = '"' + database.replace('"', '""') + '"'
    psql(database, f"alter database {quoted} refresh collation version")
    print(f"{database}: done", flush=True)


failed = []
for name in psql("postgres", OUTDATED).splitlines():
    try:
        recollate(name)
    except subprocess.CalledProcessError:
        failed.append(name)
if failed:
    sys.exit(f"not repaired: {', '.join(failed)}")
