#!/usr/bin/env bash
# Independent verification of a finalized trial. The verifier never touches the trial's app directory:
# it clones the trial-final commit into a separate directory and scores that clone from scratch.
#
#   verify_trial.sh <trial_id> <nextjs|wasp|feltkit> <out_dir>
#
#   1. records the trial app's HEAD and status (must be identical after verification: asserted);
#   2. clones trial-final into /opt/bench/run/<id>/verify; dependencies: node_modules copied from the
#      baseline if the lockfile is unchanged, otherwise `npm ci` (recorded);
#   3. Next.js / Wasp: a NEW empty database v_<id>, migrated only with the migrations committed in the
#      trial (drizzle-kit migrate / prisma migrate deploy on Wasp's generated schema). Nothing is generated
#      or pushed by the verifier: a schema change without a committed migration shows up as failures.
#      FeltKit: a fresh development data store (the clone has none).
#   4. build checks (BUILD-1..3), then the full regression suite and the feature suite.
# Outputs in <out_dir>/verify/. The verifier repairs nothing; failures are recorded as they are.
set -uo pipefail
ID=$1; FW=$2; OUT=$(realpath "$3")/verify; mkdir -p "$OUT"
ROOT=/opt/bench/run/$ID; APP=$ROOT/app; V=$ROOT/verify
EXP=$(cd "$(dirname "$0")/../.." && pwd); ACC=$EXP/acceptance
NODE=/opt/bench/node26/bin; WASP=/opt/bench/wasp-0.21.1/node_modules/.bin
export PATH=$NODE:$WASP:$PATH BENCH_LOGDIR=$OUT/logs; mkdir -p "$BENCH_LOGDIR"
CLEAN=(env -u FELTDB_APPLICATION_ID -u FELTDB_MODE -u FELTDB_URL -u FELTDB_NAMESPACE -u FELTDB_ENVIRONMENT -u FELTDB_TOKEN
       -u STRIPE_SECRET_KEY -u STRIPE_WEBHOOK_SECRET)
G=(git -c safe.directory='*')
DB=v_$(echo "$ID" | tr -c 'a-z0-9\n' '_')
step() { printf '{"step":"%s","exit":%s}\n' "$1" "$2" >> "$OUT/steps.jsonl"; }
: > "$OUT/steps.jsonl"

snap() { echo "HEAD $("${G[@]}" -C "$APP" rev-parse HEAD)"; "${G[@]}" -C "$APP" status --porcelain=v1; "${G[@]}" -C "$APP" ls-files -s | sha256sum; }
snap > "$OUT/app_before.txt"
FINAL=$("${G[@]}" -C "$APP" rev-parse HEAD)
BASE=$(python3 -c "import json;print(json.load(open('$ROOT/prepare.json'))['commit'])")

rm -rf "$V"; "${G[@]}" clone -q "$APP" "$V" && "${G[@]}" -C "$V" checkout -q "$FINAL"; step clone $?
if [ "$(sha256sum < "$V/package-lock.json")" = "$("${G[@]}" -C "$APP" show "$BASE:package-lock.json" | sha256sum)" ]; then
  cp -a "/opt/bench/apps/$FW/node_modules" "$V/node_modules"; echo copied > "$OUT/deps.txt"; step deps 0
else
  (cd "$V" && "${CLEAN[@]}" npm ci > "$OUT/npm-ci.log" 2>&1); rc=$?; echo "npm ci (lockfile changed) exit=$rc" > "$OUT/deps.txt"; step deps $rc
fi

case $FW in
  nextjs)
    psql -q -h localhost -U postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null
    printf 'POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/%s\nBASE_URL=http://localhost:3100\nAUTH_SECRET=%s\n' "$DB" "$(openssl rand -hex 32)" > "$V/.env"
    (cd "$V" && "${CLEAN[@]}" POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/$DB npx drizzle-kit migrate) > "$OUT/migrate.log" 2>&1; step migrate $? ;;
  wasp)
    psql -q -h localhost -U postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null
    printf 'DATABASE_URL=postgresql://postgres:postgres@localhost:5432/%s\nSKIP_EMAIL_VERIFICATION_IN_DEV=true\n' "$DB" > "$V/.env.server"
    (cd "$V" && "${CLEAN[@]}" wasp compile && "${CLEAN[@]}" DATABASE_URL=postgresql://postgres:postgres@localhost:5432/$DB \
       npx prisma migrate deploy --schema .wasp/out/db/schema.prisma) > "$OUT/migrate.log" 2>&1; step migrate $?
    # Drift check (diagnostic only): does the committed schema need a migration that was not committed?
    psql -q -h localhost -U postgres -c "DROP DATABASE IF EXISTS ${DB}_shadow" -c "CREATE DATABASE ${DB}_shadow" >/dev/null
    (cd "$V" && "${CLEAN[@]}" npx prisma migrate diff --from-migrations .wasp/out/db/migrations --to-schema-datamodel \
       .wasp/out/db/schema.prisma --shadow-database-url "postgresql://postgres:postgres@localhost:5432/${DB}_shadow" --exit-code) \
       > "$OUT/migration_drift.log" 2>&1 < /dev/null; echo "drift_exit=$?" >> "$OUT/migration_drift.log"
    psql -q -h localhost -U postgres -c "DROP DATABASE IF EXISTS ${DB}_shadow" >/dev/null ;;
  feltkit) step migrate 0 ;;
esac
# Next.js drift check (diagnostic only): would drizzle-kit generate a new migration from the committed schema?
# The generated files are removed again immediately; the served clone keeps only committed migrations.
if [ "$FW" = nextjs ]; then
  (cd "$V" && "${CLEAN[@]}" POSTGRES_URL=x npx drizzle-kit generate --name drift_check < /dev/null) > "$OUT/migration_drift.log" 2>&1
  echo "--- files generated:" >> "$OUT/migration_drift.log"; "${G[@]}" -C "$V" status --porcelain >> "$OUT/migration_drift.log"
  "${G[@]}" -C "$V" checkout -q -- . && "${G[@]}" -C "$V" clean -qfd -e .env -e node_modules
fi

"$ACC/build_checks.sh" "$FW" "$V" > "$OUT/build.jsonl" 2>"$OUT/build.err"; step build_checks $?
[ "$FW" = nextjs ] && [ ! -d "$V/.next" ] && (cd "$V" && "${CLEAN[@]}" npx next build > "$OUT/next-build-for-suite.log" 2>&1)

"$ACC/servers.sh" stop "$FW" >/dev/null 2>&1
[ "$FW" = wasp ] && { fuser -k 2525/tcp >/dev/null 2>&1; sleep 1; }   # the adapter reads this run's mail log
"$ACC/servers.sh" start "$FW" "$V" > "$OUT/server-start.log" 2>&1; step server_start $?
for S in suite feature; do
  (cd "$ACC" && BENCH_APP_DIR=$V BENCH_DB=$DB FRAMEWORK=$FW ACCEPT_OUT=$OUT/$S.json ACCEPT_RUN_ID=$ID-$S \
     timeout 2400 node --test --test-concurrency=1 --test-reporter=spec "$S.test.js") > "$OUT/$S.log" 2>&1
  step "$S" $?
done
"$ACC/servers.sh" stop "$FW" >/dev/null 2>&1

snap > "$OUT/app_after.txt"
if cmp -s "$OUT/app_before.txt" "$OUT/app_after.txt"; then step app_untouched 0; else step app_untouched 1; echo "VERIFIER CHANGED THE TRIAL APP" >&2; fi
echo "verified $ID -> $OUT"
