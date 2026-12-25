# Fakes a glibc collation change (the version Postgres recorded no longer matches) and
# restarts PostgreSQL, as a deploy with a new glibc does. The mismatched database must get
# its text indexes rebuilt and its version refreshed; nothing else may be touched.
{
  name = "postgresql-recollate";

  nodes.machine = {
    imports = [../modules/hosts/galactica/services/_postgresql-recollate.nix];
    services.postgresql = {
      enable = true;
      ensureDatabases = ["stale" "fine" "broken"];
    };
  };

  testScript = ''
    def sql(db, query):
        return machine.succeed(f"sudo -u postgres psql -X -At -v ON_ERROR_STOP=1 -d {db} -c \"{query}\" 2>/dev/null").strip()

    def filenode(db, index):
        return sql(db, f"select relfilenode from pg_class where relname = '{index}'")

    def mismatched():
        return sql("postgres", "select coalesce(string_agg(datname, ',' order by datname), ''') from pg_database "
                   "where datallowconn and datcollversion <> pg_database_collation_actual_version(oid)")

    def restart():
        machine.succeed("systemctl restart postgresql.service")
        machine.wait_until_succeeds("test $(systemctl show -P SubState postgresql-recollate) != start")

    machine.wait_for_unit("postgresql.target")
    machine.wait_until_succeeds("test $(systemctl show -P Result postgresql-recollate) = success")

    for db in ("stale", "fine"):
        sql(db, "create table t (id int primary key, name text, code text collate \\\"C\\\")")
        sql(db, "insert into t select i, 'n' || i, i from generate_series(1, 100) i")
        sql(db, "create index name_idx on t (name)")
        sql(db, "create index code_idx on t (code)")
    # What an interrupted REINDEX CONCURRENTLY leaves behind.
    sql("stale", "create index name_idx_ccnew on t (name)")
    sql("stale", "update pg_index set indisvalid = false where indexrelid = 'name_idx_ccnew'::regclass")
    before = {(db, i): filenode(db, i) for db in ("stale", "fine") for i in ("name_idx", "code_idx", "t_pkey")}

    sql("postgres", "update pg_database set datcollversion = '0.1' where datname = 'stale'")
    assert mismatched() == "stale", mismatched()
    restart()

    assert mismatched() == "", mismatched()
    after = {k: filenode(*k) for k in before}
    changed = {k for k in before if before[k] != after[k]}
    assert changed == {("stale", "name_idx")}, changed
    assert sql("stale", "select count(*) from pg_class where relname like '%_ccnew%'") == "0"

    # Duplicate keys, the damage a collation change can hide: the unit fails, the version
    # stays old so the next start retries, and the other databases are still repaired.
    sql("broken", "create table t (name text)")
    sql("broken", "insert into t values ('a'), ('a')")
    sql("broken", "create index u on t (name)")
    sql("broken", "update pg_index set indisunique = true where indexrelid = 'u'::regclass")
    sql("postgres", "update pg_database set datcollversion = '0.1' where datname in ('broken', 'stale')")
    restart()
    machine.succeed("test $(systemctl show -P Result postgresql-recollate) = exit-code")
    assert mismatched() == "broken", mismatched()
  '';
}
