# Measurement schema

## Per-trial telemetry — `bench.trial-telemetry/1` (`scripts/telemetry/parse_trial.py`)

Validated against Claude Code's own totals on three real sessions (`data/telemetry-validation/SUMMARY.md`: parsed = CLI, tokens and cost).

| Field | Meaning |
|---|---|
| `run.*` | trial id, start/end (UTC), exit status, model, subagent model, effort, Claude Code version, aid dir, app dir, prompt SHA-256 |
| `api_requests.main/subagents` | unique `message.id` count (transcript lines are deduplicated by message id) |
| `tokens.{main,subagents,combined}.{input,output,cache_read,cache_write_5m,cache_write_1h}` | from the transcript's own tier fields |
| `tokens.generated_output` / `context_reread_cache_read` / `new_context_written_to_cache` / `uncached_input` | the four quantities reported separately; never collapsed into one "total tokens" headline |
| `tokens_by_model`, `models_seen` | per-model usage; validity check against the pinned model |
| `cost_usd.computed_from_price_table` | dated price table `scripts/telemetry/prices.json` |
| `cost_usd.claude_code_reported` | CLI's own figure, recorded alongside |
| `tool_calls.main.<Tool>`, `tool_calls.subagents_total` | tool use by name |
| `files.read/edited/written` (+ counts) | unique paths |
| `subagents[]` | per subagent: model, requests, tokens, tools |
| `usage_conflicts` | duplicated message ids with differing usage (should be 0) |
| `validation.*` | parser totals vs CLI `result.modelUsage` |

## Per-trial outcome (to be produced by the trial pipeline, Phase 2)

- `acceptance.json`: every check id → pass / fail / not established, with detail (same format as `data/phase1/acceptance/*.json`).
- `build.jsonl`: BUILD-1..3.
- `diff.json`: files changed/added, non-blank lines added/removed, cl100k tokens added, dependencies added.
- `aid_reads.json` (Arm A and B): which framework-documentation paths the agent read (e.g. `node_modules/@feltdb/feltkit/docs/*`), from `files.read`.
- Wall-clock from `run.start/end`; active model time from the stream's per-request timing where available.

## Static baseline metrics

`scripts/static/baseline_size.py` (fixed rule, descriptive). The per-file classifier (app / config / vendored /
generated / starter-unmodified, rule recorded per file) is Phase 2 work.
