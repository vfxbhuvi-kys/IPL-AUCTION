#!/usr/bin/env bash
# Runs supabase/tests/*.sql on a throwaway local Postgres built from the migrations. Needs Postgres installed.
set -eu
bin=${PG_BIN:-/usr/lib/postgresql/16/bin}
root=$(cd "$(dirname "$0")/.." && pwd)
dir=$(mktemp -d)
cp -r "$root/supabase/migrations" "$root/supabase/tests" "$dir"
cat > "$dir/stub.sql" <<'SQL'
-- The parts of Supabase the migrations expect.
create role anon; create role authenticated; create role service_role;
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
create publication supabase_realtime;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
SQL
cat > "$dir/run.sh" <<SQL
set -e
cd "$dir"
"$bin/initdb" -A trust -D d >/dev/null
"$bin/pg_ctl" -D d -o "-k $dir -c listen_addresses=" -l log start >/dev/null
trap '"$bin/pg_ctl" -D d stop >/dev/null' EXIT
psql() { "$bin/psql" -q -h "$dir" -d postgres -v ON_ERROR_STOP=1 "\$@"; }
psql -f stub.sql 2>/dev/null
for f in migrations/*.sql; do
  # Supabase's publication already holds these two tables when 0010 removes them.
  case \$f in */0010_*) psql -c 'alter publication supabase_realtime add table public.auction_players, public.auction_bids' 2>/dev/null;; esac
  psql -f \$f >/dev/null 2>err || { cat err; exit 1; }
done
for f in tests/*.sql; do psql -o /dev/null -f \$f; done
SQL
# Postgres refuses to run as root.
if [ "$(id -u)" = 0 ]; then chown -R postgres "$dir"; su postgres -c "bash $dir/run.sh"; else bash "$dir/run.sh"; fi
rm -rf "$dir"
