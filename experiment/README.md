# Experiment: FeltKit vs Wasp vs Next.js

Reproduction and extension of the reference experiment in this repository's root (unchanged, pinned at ff937f4):
the same coding agent implements the same feature in equivalent apps built on three frameworks, measured from
corrected telemetry and checked by a shared acceptance and security suite. The design can produce results
unfavourable to any framework, including FeltKit.

**Status:** Phase 1 complete; waiting at the gate (`reports/01-PHASE1_GATE.md`). No benchmark trials have run.

| Document | Content |
|---|---|
| `reports/00-INSPECTION_REPORT.md` | Phase 0: what the reference measured and its defects |
| `reports/01-PHASE1_GATE.md` | Phase 1 results and the decisions needed |
| `RESEARCH_QUESTIONS.md`, `METHODOLOGY.md` | what is asked, design, validity rules, budget estimate |
| `SHARED_SPEC.md`, `ACCEPTANCE_CRITERIA.md` | behavior every baseline must have; how it is tested |
| `CAPABILITY_MATRIX.md` | who provides each behavior (framework / generated / vendored / app / missing / defect) |
| `BASELINE_REPOS.md`, `BASELINE_REPORT.md` | baseline repos, commits, normalizations, sizes, gaps |
| `FEATURE_PROMPT.md`, `trials/prompt.txt` | the verbatim reference prompt |
| `AGENT_AIDS.md` | Arm B aids per framework |
| `MEASUREMENT_SCHEMA.md` | telemetry and outcome fields |
| `acceptance/` | suite, adapters, server and build scripts |
| `scripts/` | telemetry parser, trial runner, static size |
| `data/` | all raw outputs (Phase 0, telemetry validation, Phase 1 acceptance/build/size) |
| `environment/` | infrastructure record, proposed trial config |

Baseline apps: https://github.com/rkendel1/nextjs-bench-app, https://github.com/rkendel1/wasp-bench-app,
https://github.com/rkendel1/feltkit-bench-app.
