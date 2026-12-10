# Methodology (Phase 1 draft; frozen at gate approval)

## Question

When one coding agent implements the same feature (Team Announcements, `FEATURE_PROMPT.md`) in equivalent
Next.js, Wasp and FeltKit baselines, how do cost, tokens, time and correctness compare? See `RESEARCH_QUESTIONS.md`.
The design must be able to show FeltKit doing worse.

## Design

- **Factors:** framework (3) × arm (2: A = no framework aids; B = each framework's official published aids, `AGENT_AIDS.md`).
- **Trials:** 5 per cell → 30. Arms are reported separately and never pooled.
- **Order:** one seeded random permutation of all 30 trials; the seed is written to `trials/order.json` and committed before the first trial.
- **Each trial:** a fresh copy of the frozen baseline (git clone at the frozen commit) in `/opt/bench/run/<trial>/app`,
  a fresh database, a fresh HOME/config, one headless session with the verbatim prompt, no human input
  (`scripts/trials/run_trial.sh`). Agents cannot read the experiment repo, other apps or other trials (asserted by the runner).
- **Model and settings:** `environment/trial-config.env` — one exact model ID for main and subagents, explicit effort,
  Claude Code 2.1.341, plan mode off (headless), permissions identical (`--dangerously-skip-permissions` as an
  unprivileged user), per-trial spend cap. A trial whose transcript shows any other model is invalid and is reported.
- **After each trial (no model involved):** acceptance suite (functional + ANN + security), build checks, telemetry
  parse, static diff metrics. Verification is deterministic; there are no verifier agent sessions.

## Validity rules

- No intervention. A trial that stops early, hits the cap, or fails is kept and reported as such.
- Infrastructure failures (runner crash before the model's first request, DB down) are rerun and logged; anything after
  the first request counts.
- Critical failure → excluded from efficiency comparisons, reported separately.
- Statistics: per-trial values, median, min–max, mean, SD. n = 5 per cell: no significance claims; bootstrap intervals descriptive only.

## Cost buckets (never summed silently)

1. scaffold (recorded time, $0 model)  2. baseline construction (hand-built in Phase 1; not compared)
3. feature trials (model cost, this budget)  4. verification ($0 model)  5. infrastructure (this container).

## Budget estimate — ESTIMATES, for approval of a ceiling (no paid trial has run)

Basis: the reference experiment's measured sessions (Opus 4.6, plan + implementation, `README.md`): Wasp $2.87,
Next.js $5.17 per feature. Opus 5.5 prices are lower ($4/$20 per MTok, cache write 5m $5, read $0.20 vs $5/$25/$6.25/$0.50).
Upward pressure: explicit `high` effort, FeltKit's unfamiliarity, Arm B aids loading extra context, acceptance-driven
self-verification by the agent. Validation runs here: a trivial Opus 5.5 session cost $0.047.

| | Per trial | Per arm (15) | Total (30) |
|---|---|---|---|
| Low | $2 | $30 | $60 |
| Central | $4 | $60 | $120 |
| High | $10 | $150 | $300 |
| Hard worst case (every trial hits the $20 cap) | $20 | $300 | $600 |

Contingency: +25% of central for infrastructure reruns ≈ $30. **Proposed ceiling: $400**, enforced by the per-trial cap
plus a running total checked before each trial (stop and report if the next trial could exceed the ceiling).
Infrastructure: this cloud container; no separate database or hosting spend (local Postgres, embedded FeltDB).
