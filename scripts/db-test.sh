#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Spins up a throwaway local PostgreSQL 16 (+pgvector), applies the Supabase
# shim, all migrations and the seed, then runs the database test suite.
#
#   npm run test:db              # full run (start -> migrate -> test -> stop)
#   KEEP_DB=1 npm run test:db    # leave the cluster running for inspection
#   scripts/db-test.sh --exec <cmd>   # run <cmd> against the migrated DB instead of tests
#
# If DATABASE_URL_TEST is already set, no cluster is started: the shim/migrations
# are applied to that (empty!) database instead. Never point it at production.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PGTEST_PORT:-54329}"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
RUN_AS=()
if [[ "$(id -u)" == "0" ]]; then RUN_AS=(runuser -u postgres --); fi

cleanup() {
  if [[ -n "${PGDATA_DIR:-}" && -z "${KEEP_DB:-}" ]]; then
    "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" -m fast stop >/dev/null 2>&1 || true
    rm -rf "$PGDATA_DIR"
  fi
}
trap cleanup EXIT

if [[ -z "${DATABASE_URL_TEST:-}" ]]; then
  PGDATA_DIR="$(mktemp -d /tmp/bahith-pgtest.XXXXXX)"
  [[ ${#RUN_AS[@]} -gt 0 ]] && chown postgres "$PGDATA_DIR"
  "${RUN_AS[@]}" "$PG_BIN/initdb" -D "$PGDATA_DIR" -U postgres --auth=trust -E UTF8 --locale=C.UTF-8 >/dev/null
  "${RUN_AS[@]}" "$PG_BIN/pg_ctl" -D "$PGDATA_DIR" -o "-p $PORT -k $PGDATA_DIR -c listen_addresses=127.0.0.1 -c wal_level=logical" -l "$PGDATA_DIR/log" -w start >/dev/null
  psql "postgresql://postgres@127.0.0.1:$PORT/postgres" -qAt -c "create database bahith_test" >/dev/null
  export DATABASE_URL_TEST="postgresql://postgres@127.0.0.1:$PORT/bahith_test"
  echo "▶ Local Postgres started on :$PORT"
fi

PSQL=(psql "$DATABASE_URL_TEST" -v ON_ERROR_STOP=1 -q -X)

"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase-shim.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "  ↳ migrate $(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null
done
echo "  ↳ seed supabase/seed.sql"
"${PSQL[@]}" -f "$ROOT/supabase/seed.sql" >/dev/null

if [[ "${MIGRATE_ONLY:-}" == "1" ]]; then
  echo "✔ migrations applied"
  exit 0
fi

cd "$ROOT"
if [[ "${1:-}" == "--exec" ]]; then
  shift
  "$@"
  exit $?
fi
npx vitest run --config vitest.db.config.mts "$@"
