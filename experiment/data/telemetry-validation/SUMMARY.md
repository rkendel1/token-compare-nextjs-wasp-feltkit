# Telemetry parser validation

Each run is a real headless Claude Code 2.1.341 session started by `scripts/trials/run_trial.sh` with BENCH_API_KEY. `parsed.json` is `scripts/telemetry/parse_trial.py` output; the check compares it with Claude Code's own `result.modelUsage` summary in `stream.jsonl`.

| Run | Model | Transcript lines with usage | API requests (main+sub) | Parsed = CLI totals | Parsed cost | CLI cost |
|---|---|---|---|---|---|---|
| smoke-001 | claude-haiku-5-5 | 4 | 4+0 | True | $0.001746 | $0.001746 |
| smoke-002 | claude-haiku-5-5 | 10 | 5+2 | True | $0.003735 | $0.003735 |
| smoke-003 | claude-opus-5-5 | 4 | 3+0 | True | $0.047292 | $0.047292 |

Reference parser (`measure_code_generation.py`) on smoke-002: see `smoke-002/reference_parser_output.txt` (reports 8 API turns, 176,330 tokens, $0.3037; actual: 5 main + 2 subagent requests, 119,271 tokens, $0.0037 — line duplication plus unknown-model fallback to Opus 4.6 prices).
