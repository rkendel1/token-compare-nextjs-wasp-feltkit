# Phase 1 gate report

Status: **waiting for approval. No benchmark trial has run; no paid trial spend beyond telemetry validation ($0.05).**

## What is done (with evidence)

| Deliverable | State | Evidence |
|---|---|---|
| Node 26, Postgres 16, pinned Claude Code | done | `environment/infra.txt` |
| Corrected telemetry parser | done, validated = CLI totals on 3 real sessions | `data/telemetry-validation/SUMMARY.md` |
| Clean-room trial runner | done (isolation asserted) | `scripts/trials/run_trial.sh` |
| Model pin | `claude-opus-5-5` reported by the API in every response (init, each message, modelUsage) | `data/telemetry-validation/smoke-003/stream.jsonl` |
| Three baseline repos (public, approved) | candidate heads 7c6bbc3 / 390cd4d / 695784c | `BASELINE_REPOS.md`, `BASELINE_REPORT.md` |
| FeltKit `crew` recorded, baseline from `tasks` + teams | done, every change a commit | `BASELINE_REPORT.md` F1–F3 |
| Shared spec, capability matrix | done | `SHARED_SPEC.md`, `CAPABILITY_MATRIX.md` |
| Shared acceptance + security suite run on all three | done | `data/phase1/acceptance/SUMMARY.md` |
| Build checks on all three | done | `data/phase1/build/SUMMARY.md` |
| Agent-aid inventory | draft (nothing installed yet) | `AGENT_AIDS.md` |
| Methodology, measurement schema, research questions, feature prompt, budget estimate | drafts for approval | `METHODOLOGY.md`, `MEASUREMENT_SCHEMA.md`, `RESEARCH_QUESTIONS.md`, `FEATURE_PROMPT.md` |
| Trial config | proposed | `environment/trial-config.env` |

## Results in one table

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Acceptance (33) | 30 pass | 28 pass | 32 pass |
| Security positive control | **fails (removal broken)** → SEC-3 not established | pass | pass |
| Build/typecheck/serve | pass | **production build refused** (Dummy mail sender) | pass |
| Size (files / lines / cl100k) | 45 / 3,150 / 27,289 | 36 / 1,941 / 17,401 | 13 / 1,092 / 15,922 |

## What is NOT done

- **ANN-* feature tests are specified but not written.** They must be written and validated (fail on baselines, pass on a scratch reference implementation per framework) before trials. No model spend.
- Arm B aids not installed/recorded yet (commands from official docs only).
- Per-file static classifier (Phase 2).
- Baselines not frozen (freeze follows the decisions below and a clean re-run).

## Decisions needed

| # | Decision | Options | Recommendation |
|---|---|---|---|
| G1 | Next.js member removal (broken in reference) | (a) N3 `memberId: z.coerce.number()` + N4 show Remove for every non-self member; (b) leave broken, SEC-3 not established for Next.js | **(a)**: the security requirement cannot be verified otherwise |
| G2 | Wasp reference defects (TEAM-2 names, ACC-1 name display, ACC-3 deleted user can sign in, no sign-out/password activity) | (a) fix each as a separate measured commit so all baselines pass the existing suite; (b) leave, and trials start from known failures | **(a)** for TEAM-2, ACC-1, ACC-3 (correctness/security); logging gaps either way. FeltKit ACC-3 stays **Missing** (no API; not patched) |
| G3 | Wasp production build | (a) N-W3 `emailSender: SMTP` (credentials only at runtime; tested: all build steps pass); (b) leave, BUILD-1 fails for Wasp in every trial | **(a)** |
| G4 | Stale READMEs (FeltKit: `tasks` app, ~5k tokens; Next.js/Wasp: Stripe) | (a) replace all three with a short factual README of the same structure; (b) leave as-is | **(a)**: agents read READMEs; stale text is a confound on all three |
| G5 | FeltKit ships docs + skills inside its npm package (readable in Arm A) | (a) leave readable, record reads; (b) hide in Arm A | **(a)**, report as a confound |
| G6 | `lucide-react` absent in FeltKit (prompt requires it) | (a) keep prompt verbatim, agent installs it; (b) add the dependency to the baseline | **(a)**: the reference task is unchanged; recorded as unfavourable to FeltKit |
| G7 | Next.js aids for the pinned 15.6 canary | (a) `agents-md` codemod + `npx skills add vercel/next.js`; (b) upgrade Next.js | **(a)**; upgrading changes the baseline |
| G8 | Trial settings | `claude-opus-5-5` main + subagents, effort `high`, Claude Code 2.1.341, cap $20/trial | as proposed |
| G9 | Spending ceiling | estimate: central $120, high $300, worst case $600 (30 trials) | **$400** with a running-total stop |
| G10 | Proceed with pre-trial work (G1–G4 if approved, ANN tests, aids install, freeze, re-run suite) | — | yes; no model spend, then a final short report before trial 1 |

Trials will not start until G9 is approved explicitly and the final pre-trial report has been reviewed.
