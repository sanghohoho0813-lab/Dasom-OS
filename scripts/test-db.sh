#!/usr/bin/env bash
# DASOM OS DB/RLS 검증 (Q03 서버 권한, Q05 빈 DB/마이그레이션)
# 로컬 PostgreSQL 16에 임시 클러스터를 만들고, Supabase의 auth 스키마를 최소 스텁으로 흉내 낸 뒤
# 실제 migrations/*.sql을 적용하고 tests/db/rls_test.sql을 실행한다.
# 실제 Supabase(GoTrue/PostgREST) 동작 검증은 아니다.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
WORK="$(mktemp -d /tmp/dasom-pg-XXXXXX)"
PORT="${PGPORT_TEST:-54329}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then
  RUN_AS="runuser -u postgres --"
  chown postgres "$WORK"
fi

cleanup() {
  $RUN_AS "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

$RUN_AS "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
$RUN_AS "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" start >/dev/null

PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" -d postgres -c "create database dasom_test"
"${PSQL[@]}" -d dasom_test -f "$ROOT/tests/db/auth_stub.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "apply: $(basename "$f")"
  "${PSQL[@]}" -d dasom_test -f "$f"
done
# 재실행 안전성(멱등) 확인: 한 번 더 적용
for f in "$ROOT"/supabase/migrations/*.sql; do
  "${PSQL[@]}" -d dasom_test -f "$f"
done
echo "migrations re-applied (idempotent)"
"${PSQL[@]}" -d dasom_test -f "$ROOT/tests/db/rls_test.sql"
echo "DB/RLS tests passed"
