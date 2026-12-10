#!/usr/bin/env bash
# Arm A pilot: one trial per framework, randomized order, hard per-trial and total spend limits.
#
#   PILOT_SEED=<int> pilot.sh            (BENCH_API_KEY must be set; frozen commits from environment/frozen-baselines.env)
#
# Spend rules (user-authorized): <= $20 per trial (Claude Code --max-budget-usd), <= $60 for the pilot.
# Before each trial the cumulative spend in data/pilot/ledger.jsonl is checked. If the remaining authorized
# amount is below the per-trial cap, the trial's cap is lowered to (remaining - $1 margin for the last
# request's overshoot); if that is below $5 the pilot stops. A trial that reaches its cap is NOT restarted
# or continued: it is finalized, verified and reported as budget-limited.
# The driver itself makes no model calls.
set -euo pipefail
: "${BENCH_API_KEY:?}" "${PILOT_SEED:?}"
HERE=$(cd "$(dirname "$0")" && pwd); EXP=$(cd "$HERE/../.." && pwd)
source "$EXP/environment/frozen-baselines.env"   # FROZEN_nextjs, FROZEN_wasp, FROZEN_feltkit
source "$EXP/environment/trial-config.env"
# Results are written OUTSIDE the (public) repository while the pilot runs, so no trial agent could fetch an earlier
# trial's results; they are copied into data/pilot/ after the last trial.
DATA=${PILOT_DATA:-/opt/bench/pilot-data}; mkdir -p "$DATA"; chmod 700 "$DATA"; LEDGER=$DATA/ledger.jsonl; touch "$LEDGER"
TOTAL_CAP=60; MARGIN=1; MIN_CAP=5

ORDER=$(python3 -c "import random; l=['feltkit','wasp','nextjs']; random.Random($PILOT_SEED).shuffle(l); print(' '.join(l))")
echo "{\"seed\": $PILOT_SEED, \"order\": \"$ORDER\", \"decided_at\": \"$(date -u +%FT%TZ)\"}" > "$DATA/order.json"
echo "order: $ORDER"

spent() { python3 -c "import json;print(round(sum(json.loads(l)['cost_usd'] for l in open('$LEDGER') if l.strip()),4))"; }

for FW in $ORDER; do
  ID=pilot-a-$FW-1; OUT=$DATA/$ID
  [ -e "$OUT/run.json" ] && { echo "$ID already ran; never re-run"; continue; }
  SPENT=$(spent)
  CAP=$(python3 -c "r=$TOTAL_CAP-$SPENT; print(min($BENCH_MAX_BUDGET_USD, round(r-$MARGIN,2)) if r-$MARGIN<$BENCH_MAX_BUDGET_USD else $BENCH_MAX_BUDGET_USD)")
  if python3 -c "import sys; sys.exit(0 if $CAP < $MIN_CAP else 1)"; then
    echo "STOP: spent \$$SPENT of \$$TOTAL_CAP; remaining cap \$$CAP < \$$MIN_CAP"; exit 10; fi
  echo "== $ID  spent so far \$$SPENT  cap \$$CAP  $(date -u +%T)"
  mkdir -p "$OUT"
  FROZEN_VAR=FROZEN_$FW
  "$HERE/prepare_trial.sh" "$ID" "$FW" "${!FROZEN_VAR}"
  cp "/opt/bench/run/$ID/prepare.json" "$OUT/"

  # Same services for every trial: Postgres up, benchmark ports free, a local SMTP sink on 2525.
  for f in nextjs wasp feltkit; do "$EXP/acceptance/servers.sh" stop $f >/dev/null 2>&1 || true; done
  fuser -k 2525/tcp >/dev/null 2>&1 || true
  setsid python3 "$EXP/acceptance/smtp_sink.py" "/opt/bench/logs/sink-$ID.log" 2525 >/dev/null 2>&1 & SINK=$!

  set +e
  TRIAL_MAX_BUDGET_USD=$CAP "$HERE/run_trial.sh" "$ID" "/opt/bench/run/$ID/app" "$EXP/trials/prompt.txt" "$OUT"
  RC=$?
  set -e
  kill "$SINK" 2>/dev/null || true

  # Raw copy outside the repository (root-only); the committed copy has the API key redacted if it appears.
  cp -a "$OUT" "/opt/bench/run/$ID/out-raw"
  python3 "$HERE/redact.py" "$OUT" > "$OUT/redaction.json"

  "$HERE/finalize_trial.sh" "$ID" "$OUT"
  python3 "$EXP/scripts/telemetry/parse_trial.py" "$OUT" > "$OUT/telemetry.json" 2> "$OUT/telemetry.stderr" || true
  python3 - "$OUT" "$ID" "$FW" "$CAP" "$RC" >> "$LEDGER" <<'EOF'
import json, sys
out, tid, fw, cap, rc = sys.argv[1:]
cap = float(cap); res = {}
for line in open(f"{out}/stream.jsonl"):
    try: e = json.loads(line)
    except ValueError: continue
    if e.get("type") == "result": res = e
t = json.load(open(f"{out}/telemetry.json")) if open(f"{out}/telemetry.json").read().strip() else {}
reported = res.get("total_cost_usd")
computed = (t.get("cost_usd") or {}).get("computed_from_price_table")
cost = reported if reported is not None else computed
limited = ("budget" in str(res.get("subtype", "")).lower()) or (cost is not None and cost >= 0.98 * cap)
print(json.dumps({"trial_id": tid, "framework": fw, "cost_usd": cost, "cost_source": "claude_code_result" if reported is not None else "computed",
                  "cap_usd": cap, "budget_limited": limited, "result_subtype": res.get("subtype"), "exit": int(rc)}))
EOF
  tail -1 "$LEDGER"
  "$HERE/verify_trial.sh" "$ID" "$FW" "$OUT" || echo "verify exited non-zero"
done
echo "PILOT DONE  total spent \$$(spent)"
