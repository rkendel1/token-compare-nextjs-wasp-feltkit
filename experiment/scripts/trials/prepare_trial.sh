#!/usr/bin/env bash
# Prepare a trial workspace from a frozen baseline. Identical procedure for every framework.
#
#   prepare_trial.sh <trial_id> <nextjs|wasp|feltkit> <frozen_commit>
#
# Produces /opt/bench/run/<trial_id>/app:
#   - the files of the baseline repository at <frozen_commit>, as a NEW git repository with ONE commit on
#     branch `main` and no remote. History is removed (user decision 5, after the pilot, where one agent
#     read the baseline's normalization history). The commit is deterministic: fixed author, committer,
#     dates and message, so every trial of a framework starts from the same hash. Its tree hash is
#     asserted equal to <frozen_commit>'s tree, so the content is exactly the frozen baseline.
#     Set TRIAL_KEEP_HISTORY=1 only to reproduce the pilot procedure (full-history clone);
#   - dependencies installed: node_modules copied from the baseline after asserting identical lockfiles
#     (equivalent to `npm ci`, without network variance); Wasp additionally gets `wasp compile`, which
#     generates its project and installs that project's dependencies;
#   - Next.js / Wasp: an empty database `t_<trial_id>` migrated to the baseline schema with the baseline's
#     own migrations, and the env file the README describes (.env / .env.server) pointing at it;
#     FeltKit: no setup (its development data store is created on first start, inside the app);
#   - no build outputs (.next, dist) and no agent aids (Arm A).
set -euo pipefail
ID=$1; FW=$2; COMMIT=$3
BASE=/opt/bench/apps/$FW
ROOT=/opt/bench/run/$ID; APP=$ROOT/app
NODE=/opt/bench/node26/bin; WASP=/opt/bench/wasp-0.21.1/node_modules/.bin
export PATH=$NODE:$WASP:$PATH
CLEAN=(env -u FELTDB_APPLICATION_ID -u FELTDB_MODE -u FELTDB_URL -u FELTDB_NAMESPACE -u FELTDB_ENVIRONMENT -u FELTDB_TOKEN
       -u STRIPE_SECRET_KEY -u STRIPE_WEBHOOK_SECRET)
DB=t_$(echo "$ID" | tr -c 'a-z0-9\n' '_')
[ -e "$ROOT" ] && { echo "trial dir exists: $ROOT" >&2; exit 2; }
mkdir -p "$ROOT"; chmod 700 "$ROOT"

FROZEN_TREE=$(git -C "$BASE" rev-parse "$COMMIT^{tree}")
if [ "${TRIAL_KEEP_HISTORY:-0}" = 1 ]; then
  HISTORY=full
  git clone -q "$BASE" "$APP"
  git -C "$APP" checkout -q -B main "$COMMIT"
  git -C "$APP" remote remove origin
  [ "$(git -C "$APP" rev-parse HEAD)" = "$COMMIT" ] || { echo "HEAD mismatch" >&2; exit 3; }
else
  HISTORY=none
  mkdir -p "$APP"
  git -C "$BASE" archive --format=tar "$COMMIT" | tar -x -C "$APP"
  git -C "$APP" init -q -b main
  git -C "$APP" add -A
  GIT_AUTHOR_NAME=bench GIT_AUTHOR_EMAIL=bench@bench.invalid GIT_AUTHOR_DATE=2026-01-01T00:00:00Z \
  GIT_COMMITTER_NAME=bench GIT_COMMITTER_EMAIL=bench@bench.invalid GIT_COMMITTER_DATE=2026-01-01T00:00:00Z \
    git -C "$APP" -c commit.gpgsign=false commit -q -m "Initial commit"
  [ "$(git -C "$APP" rev-parse 'HEAD^{tree}')" = "$FROZEN_TREE" ] || { echo "tree differs from frozen baseline" >&2; exit 3; }
  [ "$(git -C "$APP" rev-list --count HEAD)" = 1 ] || { echo "history not removed" >&2; exit 3; }
fi
START_COMMIT=$(git -C "$APP" rev-parse HEAD)
[ -z "$(git -C "$APP" status --porcelain)" ] || { echo "clone not clean" >&2; exit 3; }

a=$(sha256sum "$APP/package-lock.json" | cut -c1-64); b=$(git -C "$BASE" show "$COMMIT:package-lock.json" | sha256sum | cut -c1-64)
[ "$a" = "$b" ] || { echo "lockfile differs from baseline" >&2; exit 3; }
cp -a "$BASE/node_modules" "$APP/node_modules"

case $FW in
  nextjs)
    psql -q -h localhost -U postgres -c "CREATE DATABASE $DB" >/dev/null
    printf 'POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/%s\nBASE_URL=http://localhost:3000\nAUTH_SECRET=%s\n' \
      "$DB" "$(openssl rand -hex 32)" > "$APP/.env"
    (cd "$APP" && "${CLEAN[@]}" POSTGRES_URL=postgresql://postgres:postgres@localhost:5432/$DB npx drizzle-kit migrate) >"$ROOT/prepare.log" 2>&1 ;;
  wasp)
    psql -q -h localhost -U postgres -c "CREATE DATABASE $DB" >/dev/null
    printf 'DATABASE_URL=postgresql://postgres:postgres@localhost:5432/%s\nSMTP_HOST=127.0.0.1\nSMTP_PORT=2525\nSMTP_USERNAME=bench\nSMTP_PASSWORD=bench\nSKIP_EMAIL_VERIFICATION_IN_DEV=true\n' \
      "$DB" > "$APP/.env.server"
    (cd "$APP" && "${CLEAN[@]}" wasp compile && "${CLEAN[@]}" DATABASE_URL=postgresql://postgres:postgres@localhost:5432/$DB \
       npx prisma migrate deploy --schema .wasp/out/db/schema.prisma) >"$ROOT/prepare.log" 2>&1 ;;
  feltkit) : >"$ROOT/prepare.log" ;;
  *) echo "unknown framework" >&2; exit 2 ;;
esac
for f in .env .env.server; do [ -f "$APP/$f" ] && cp "$APP/$f" "$ROOT/prepared$f"; done
[ -z "$(git -C "$APP" status --porcelain)" ] || { echo "setup left tracked changes:" >&2; git -C "$APP" status --porcelain >&2; exit 3; }

cat > "$ROOT/prepare.json" <<EOF
{"trial_id": "$ID", "framework": "$FW", "commit": "$START_COMMIT", "frozen_commit": "$COMMIT", "frozen_tree": "$FROZEN_TREE",
 "history": "$HISTORY", "database": "$([ "$FW" = feltkit ] && echo "" || echo "$DB")",
 "lockfile_sha256": "$a", "prepared_at": "$(date -u +%FT%TZ)"}
EOF
echo "prepared $ID ($FW @ ${COMMIT:0:7}) db=$DB"
