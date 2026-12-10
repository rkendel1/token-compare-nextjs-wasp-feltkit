#!/usr/bin/env bash
# Start/stop/restart one framework's app server for the acceptance suite.
#   servers.sh start|stop|restart|status <nextjs|wasp|feltkit> [app_dir]
# Modes (recorded in ACCEPTANCE_CRITERIA.md): nextjs = production build (`next start`);
# wasp = `wasp start` with SMTP (W3) delivering to acceptance/smtp_sink.py ($LOGDIR/mail.log);
# feltkit = `feltkit dev` (development mailbox needed for invitation e-mail verification).
set -euo pipefail
cmd=$1; fw=$2
APP=${3:-/opt/bench/apps/$fw}
LOGDIR=${BENCH_LOGDIR:-/opt/bench/logs}; mkdir -p "$LOGDIR"
LOG=$LOGDIR/$fw.log; PIDF=$LOGDIR/$fw.pid
NODE=/opt/bench/node26/bin
HERE=$(cd "$(dirname "$0")" && pwd)
# The container defines FELTDB_* (remote FeltDB); never let them reach an app under test.
CLEAN=(env -u FELTDB_APPLICATION_ID -u FELTDB_MODE -u FELTDB_URL -u FELTDB_NAMESPACE -u FELTDB_ENVIRONMENT -u FELTDB_TOKEN)

case $fw in
  nextjs)  PORT=3100; URL=http://localhost:3100/sign-in ;;
  wasp)    PORT=3001; URL=http://localhost:3000/login ;;
  feltkit) PORT=3200; URL=http://localhost:3200/sign-in ;;
  *) echo "unknown framework $fw" >&2; exit 2 ;;
esac

ensure_postgres() { # the benchmark cluster does not start on container boot
  if ! (exec 3<>/dev/tcp/127.0.0.1/5432) 2>/dev/null; then
    sudo -u postgres /usr/lib/postgresql/16/bin/pg_ctl -D /opt/bench/pgdata -l /opt/bench/pgdata/server.log start >/dev/null
    echo "postgres started"
  fi
}

start() {
  ensure_postgres
  cd "$APP"
  case $fw in
    nextjs)  setsid "${CLEAN[@]}" PATH=$NODE:$PATH npx next start -p 3100 >>"$LOG" 2>&1 & ;;
    wasp)    # W3: SMTP e-mail provider; mail goes to the local sink (experiment infrastructure), read by the adapter.
             if ! (exec 3<>/dev/tcp/127.0.0.1/2525) 2>/dev/null; then
               setsid python3 "$HERE/smtp_sink.py" "$LOGDIR/mail.log" 2525 >>"$LOGDIR/smtp_sink.log" 2>&1 &
               sleep 1; fi
             setsid "${CLEAN[@]}" PATH=$NODE:/opt/bench/wasp-0.21.1/node_modules/.bin:$PATH \
               SMTP_HOST=127.0.0.1 SMTP_PORT=2525 SMTP_USERNAME=bench SMTP_PASSWORD=bench wasp start >>"$LOG" 2>&1 & ;;
    feltkit) setsid "${CLEAN[@]}" PATH=$NODE:$PATH npx feltkit dev --port 3200 >>"$LOG" 2>&1 & ;;
  esac
  echo $! >"$PIDF"
  for _ in $(seq 1 180); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$URL" || true)
    if [ "$code" = 200 ]; then
      if [ "$fw" != wasp ] || [ "$(curl -s -o /dev/null -w '%{http_code}' -X POST http://localhost:3001/operations/get-team-for-user || true)" != 000 ]; then
        echo "$fw up"; return 0; fi
    fi
    sleep 1
  done
  echo "$fw did not start; see $LOG" >&2; return 1
}
stop() {
  if [ -f "$PIDF" ]; then kill -- -"$(cat "$PIDF")" 2>/dev/null || true; rm -f "$PIDF"; fi
  for p in $PORT 3000; do [ "$fw" = wasp ] || [ "$p" = "$PORT" ] || continue
    fuser -k "$p"/tcp 2>/dev/null || true; done
  sleep 2; echo "$fw stopped"
}
case $cmd in
  start) start ;; stop) stop ;; restart) stop; start ;;
  status) curl -s -o /dev/null -w "%{http_code}\n" "$URL" ;;
esac
