# Telemetry parser validation

Each run is a real headless Claude Code 2.1.341 session started by `scripts/trials/run_trial.sh` with BENCH_API_KEY. `parsed.json` is `scripts/telemetry/parse_trial.py` output; the check compares it with Claude Code's own `result.modelUsage` summary in `stream.jsonl`.

| Run | Model | Transcript lines with usage | API requests (main+sub) | Parsed = CLI totals | Parsed cost | CLI cost |
|---|---|---|---|---|---|---|
| smoke-001 | claude-haiku-5-5 | 4 | 4+0 | True | $0.001746 | $0.001746 |
| smoke-002 | claude-haiku-5-5 | 10 | 5+2 | True | $0.003735 | $0.003735 |
| smoke-003 | claude-opus-5-5 | 4 | 3+0 | True | $0.047292 | $0.047292 |

Reference parser (`measure_code_generation.py`) on smoke-002: see `smoke-002/reference_parser_output.txt` (reports 8 API turns, 176,330 tokens, $0.3037; actual: 5 main + 2 subagent requests, 119,271 tokens, $0.0037 — line duplication plus unknown-model fallback to Opus 4.6 prices).

## Duplicate-block test (pre-pilot)

`scripts/telemetry/test_parse_trial.py` (6 tests, pass): a synthetic transcript in Claude Code's structure, one
response written as 4 lines and one as 2, each line repeating the response's usage, plus a 3-line subagent
response. Usage is counted once per response (main output 250, not 900 per-line; cache read 11,000, not 32,000),
API requests = responses (2 main + 1 subagent; 9 transcript lines), subagent usage separate and included, tool
calls once per `tool_use` id, totals equal to the CLI `result.modelUsage`. Real-transcript evidence of the same
structure: `data/phase0/jsonl_usage_duplication_check.txt` (78 usage lines, 30 responses, 2.66× over-count per line).

Parser additions before the pilot: last record wins if a response's usage ever differs between lines (counted
as `usage_conflicts`, 0 so far); Bash/Grep/Glob commands recorded; `framework_doc_access` lists every file
operation or command touching framework docs/skills/agent-aid paths; `model_check` compares every response's
model with the pinned one. Re-run on smoke-001..003: still equal to the CLI totals.
