#!/usr/bin/env bash
# Run one clean-room Claude Code session for the benchmark.
#
#   run_trial.sh <trial_id> <app_dir> <prompt_file> <out_dir> [aid_dir]
#
# Isolation (asserted, not assumed):
#   - runs as the unprivileged user `bench` (so --dangerously-skip-permissions is allowed and
#     identical for every framework), with a brand-new HOME and CLAUDE_CONFIG_DIR per trial:
#     no inherited plugins, skills, MCP servers, hooks, settings or memory;
#   - the environment is rebuilt with `env -i`: only PATH, HOME, the proxy/CA variables, the
#     model settings below and ANTHROPIC_API_KEY (from BENCH_API_KEY) are passed. This session's
#     gateway variables (ANTHROPIC_BASE_URL, CLAUDE_CODE_*) are NOT passed;
#   - the experiment repository, the other benchmark apps and /root are unreadable to `bench`
#     (checked before the run; the run aborts otherwise).
#   - aid_dir (Arm B only): a directory whose contents are copied into the trial HOME before the run
#     (e.g. installed skills/plugins). Arm A passes nothing.
#
# Model settings come from experiment/environment/trial-config.env (pinned once for all trials).
# TRIAL_MAX_BUDGET_USD may only LOWER the configured cap (the pilot driver lowers it when the remaining
# authorized spend is below the per-trial cap). TRIAL_TIMEOUT_S bounds wall-clock time (default 4 h).
# After the run the trial directory is handed back to root and closed (0700), so no later trial can read it.
set -euo pipefail

TRIAL_ID=$1; APP_DIR=$(realpath "$2"); PROMPT_FILE=$(realpath "$3"); OUT_DIR=$4; AID_DIR=${5:-}
HERE=$(cd "$(dirname "$0")" && pwd)
CONFIG=${TRIAL_CONFIG:-$HERE/../../environment/trial-config.env}
# shellcheck disable=SC1090
source "$CONFIG"   # BENCH_MODEL, BENCH_SUBAGENT_MODEL, BENCH_EFFORT, BENCH_CLAUDE, BENCH_NODE_BIN, BENCH_MAX_BUDGET_USD
: "${BENCH_API_KEY:?BENCH_API_KEY is not set}"

CAP=$BENCH_MAX_BUDGET_USD
if [ -n "${TRIAL_MAX_BUDGET_USD:-}" ]; then
  awk -v a="$TRIAL_MAX_BUDGET_USD" -v b="$BENCH_MAX_BUDGET_USD" 'BEGIN{exit !(a>0 && a<=b)}' || { echo "bad TRIAL_MAX_BUDGET_USD" >&2; exit 2; }
  CAP=$TRIAL_MAX_BUDGET_USD
fi
TIMEOUT_S=${TRIAL_TIMEOUT_S:-14400}
TRIAL_HOME=/opt/bench/run/$TRIAL_ID/home
mkdir -p "$OUT_DIR" "$TRIAL_HOME"
[ -n "$(ls -A "$TRIAL_HOME")" ] && { echo "trial home not empty: $TRIAL_HOME" >&2; exit 2; }
if [ -n "$AID_DIR" ]; then cp -a "$AID_DIR"/. "$TRIAL_HOME"/; fi
chown -R bench:bench "/opt/bench/run/$TRIAL_ID" "$APP_DIR"
chmod 711 /opt/bench/run

# Isolation assertions.
OTHER_TRIALS=$(find /opt/bench/run -mindepth 1 -maxdepth 1 -type d ! -name "$TRIAL_ID")
for forbidden in /home/user /root /opt/bench/apps /opt/bench/pgdata /opt/bench/scratch /opt/bench/aids /opt/bench/scaffold \
                 /opt/bench/logs /opt/bench/pilot-data /opt/bench/smoke.env /opt/bench/smoke-opus.env $OTHER_TRIALS; do
  if [ -e "$forbidden" ] && sudo -u bench test -r "$forbidden" -a -x "$forbidden"; then
    echo "ISOLATION FAILURE: bench can read $forbidden" >&2; exit 3
  fi
done
case "$APP_DIR" in /opt/bench/run/"$TRIAL_ID"/*) ;; *) echo "app dir must be inside /opt/bench/run/$TRIAL_ID" >&2; exit 4;; esac

PROMPT=$(cat "$PROMPT_FILE")
START=$(date -u +%FT%T.%3NZ)
set +e
timeout -k 60 "$TIMEOUT_S" sudo -u bench env -i \
  HOME="$TRIAL_HOME" USER=bench LANG=C.UTF-8 TERM=dumb \
  PATH="$BENCH_NODE_BIN:/opt/bench/wasp-0.21.1/node_modules/.bin:/usr/local/bin:/usr/bin:/bin" \
  CLAUDE_CONFIG_DIR="$TRIAL_HOME/.claude" \
  ANTHROPIC_API_KEY="$BENCH_API_KEY" \
  CLAUDE_CODE_SUBAGENT_MODEL="$BENCH_SUBAGENT_MODEL" \
  DISABLE_AUTOUPDATER=1 \
  HTTPS_PROXY="${HTTPS_PROXY:-}" https_proxy="${HTTPS_PROXY:-}" NO_PROXY="${NO_PROXY:-}" no_proxy="${NO_PROXY:-}" \
  NODE_EXTRA_CA_CERTS=/opt/bench/ca.crt SSL_CERT_FILE=/opt/bench/ca.crt \
  bash -c 'cd "$0" && exec "$@"' "$APP_DIR" \
  "$BENCH_CLAUDE" -p "$PROMPT" \
    --model "$BENCH_MODEL" --effort "$BENCH_EFFORT" \
    --output-format stream-json --verbose \
    --dangerously-skip-permissions \
    --max-budget-usd "$CAP" \
  < /dev/null > "$OUT_DIR/stream.jsonl" 2> "$OUT_DIR/stderr.txt"
STATUS=$?
set -e
END=$(date -u +%FT%T.%3NZ)
pkill -u bench 2>/dev/null || true   # servers the agent left running
sleep 2; pkill -9 -u bench 2>/dev/null || true
chown -R root:root "/opt/bench/run/$TRIAL_ID"; chmod 700 "/opt/bench/run/$TRIAL_ID"

# Preserve the raw transcript(s) exactly as Claude Code wrote them.
mkdir -p "$OUT_DIR/claude-projects"
cp -a "$TRIAL_HOME/.claude/projects/." "$OUT_DIR/claude-projects/" 2>/dev/null || true
cat > "$OUT_DIR/run.json" <<EOF
{"trial_id": "$TRIAL_ID", "start": "$START", "end": "$END", "exit_status": $STATUS,
 "model": "$BENCH_MODEL", "subagent_model": "$BENCH_SUBAGENT_MODEL", "effort": "$BENCH_EFFORT",
 "claude_code": "$("$BENCH_CLAUDE" --version 2>/dev/null)", "aid_dir": "${AID_DIR:-}",
 "app_dir": "$APP_DIR", "max_budget_usd": $CAP, "timeout_s": $TIMEOUT_S, "timed_out": $([ $STATUS = 124 ] && echo true || echo false),
 "prompt_sha256": "$(sha256sum "$PROMPT_FILE" | cut -c1-64)"}
EOF
exit $STATUS
