# Research questions

Fixed before any trial. Each is answered per arm (A: no aids, B: official aids); arms are not pooled.

- **RQ1 Cost.** Model cost (USD, dated price table) to implement the feature, per framework.
- **RQ2 Work vs. context.** Generated output tokens, context re-read (cache read), new context written to cache, reported separately.
- **RQ3 Correctness.** Share of trials passing all critical checks (ANN-SEC-*, existing SEC-*, PERS, BUILD) and all ANN functional checks. A cheaper framework with lower correctness is reported as such.
- **RQ4 Effort shape.** API requests, tool calls by type, files read/edited/created, subagents, wall-clock.
- **RQ5 Aids.** Within each framework, the B − A difference in RQ1–RQ4. Whether Arm A agents read framework docs shipped in `node_modules`.
- **RQ6 Reproduction.** Whether the reference experiment's Next.js > Wasp cost direction holds with corrected telemetry, five trials and identical settings.

Not asked: which framework is "better"; static token counts as a proxy for AI cost (reported only descriptively).
Outcomes that would count against FeltKit are reported with the same prominence as favourable ones.
