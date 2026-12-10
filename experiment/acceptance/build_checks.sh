#!/usr/bin/env bash
# BUILD-1 (production build without external service credentials), BUILD-2 (typecheck),
# BUILD-3 (production server starts and serves the sign-in page). One framework per call.
#   build_checks.sh <nextjs|wasp|feltkit> [app_dir]   -> JSON lines on stdout, logs in $BENCH_LOGDIR/build-<fw>-*.log
set -uo pipefail
fw=$1; APP=${2:-/opt/bench/apps/$fw}
LOGDIR=${BENCH_LOGDIR:-/opt/bench/logs}; mkdir -p "$LOGDIR"
NODE=/opt/bench/node26/bin
export PATH=$NODE:/opt/bench/wasp-0.21.1/node_modules/.bin:$PATH
CLEAN=(env -u FELTDB_APPLICATION_ID -u FELTDB_MODE -u FELTDB_URL -u FELTDB_NAMESPACE -u FELTDB_ENVIRONMENT -u FELTDB_TOKEN
       -u STRIPE_SECRET_KEY -u STRIPE_WEBHOOK_SECRET)
cd "$APP" || exit 2

run() { # id, logname, command...
  local id=$1 log=$LOGDIR/build-$fw-$2.log; shift 2
  local t0=$(date +%s.%N)
  "${CLEAN[@]}" "$@" >"$log" 2>&1; local rc=$?
  printf '{"framework":"%s","id":"%s","exit":%d,"seconds":%.1f,"log":"%s"}\n' "$fw" "$id" "$rc" "$(echo "$(date +%s.%N) - $t0" | bc)" "$log"
  return $rc
}
serve_check() { # id, port, path, command...
  local id=$1 port=$2 path=$3; shift 3
  local log=$LOGDIR/build-$fw-start.log
  setsid "${CLEAN[@]}" "$@" >"$log" 2>&1 &
  local pid=$! code=000
  for _ in $(seq 1 90); do code=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$port$path" || true); [ "$code" != 000 ] && break; sleep 1; done
  kill -- -"$pid" 2>/dev/null; sleep 1
  printf '{"framework":"%s","id":"%s","http":"%s","url":"http://localhost:%s%s","log":"%s"}\n' "$fw" "$id" "$code" "$port" "$path" "$log"
}

case $fw in
  nextjs)
    # .env has dummy Stripe values left from the reference; the normalized app no longer reads them.
    run BUILD-2 typecheck npx tsc --noEmit
    run BUILD-1 build npm run build
    serve_check BUILD-3 3150 /sign-in npx next start -p 3150 ;;
  wasp)
    # Types for wasp/* imports are generated into .wasp/out; regenerate them (dev compile) so BUILD-2 does not
    # depend on whatever an earlier start/build left there (a failed `wasp build` clears .wasp/out).
    run BUILD-2 typecheck bash -c 'wasp compile && npx tsc --noEmit'
    # Wasp 0.21.1 layout: `wasp build` writes .wasp/out (server, sdk, db); the client is built with Vite from the
    # project root (vite.config.ts uses wasp/client/vite). Steps after a failed `wasp build` are reported as skipped.
    if run BUILD-1 wasp-build wasp build; then
      run BUILD-1 web-build bash -c 'REACT_APP_API_URL=http://localhost:3251 npx vite build'
      run BUILD-1 server-build bash -c 'cd .wasp/out/server && npm install --no-audit --no-fund && npx prisma generate --schema=../db/schema.prisma && npm run bundle'
      # SMTP_* are placeholders (no mail is sent by the check); they matter only if emailSender is SMTP.
      serve_check BUILD-3 3251 /operations/get-team-for-user bash -c 'cd .wasp/out/server && set -a && . ../../../.env.server && set +a && PORT=3251 WASP_WEB_CLIENT_URL=http://localhost:3250 WASP_SERVER_URL=http://localhost:3251 JWT_SECRET=bench-only-secret-0123456789 SMTP_HOST=localhost SMTP_PORT=2525 SMTP_USERNAME=bench SMTP_PASSWORD=bench npm run start-production'
      echo '{"framework":"wasp","id":"BUILD-3","note":"any HTTP response counts as serving; operations accept POST only, so this GET returns 404"}'
    else
      echo '{"framework":"wasp","id":"BUILD-1","note":"web/server build and BUILD-3 skipped: wasp build failed"}'
    fi ;;
  feltkit)
    run BUILD-2 typecheck npx tsc --noEmit
    run BUILD-1 build npx feltkit build
    serve_check BUILD-3 3260 /sign-in npx feltkit start --port 3260 ;;
esac
