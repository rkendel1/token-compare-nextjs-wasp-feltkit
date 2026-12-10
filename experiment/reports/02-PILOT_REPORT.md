# 02 — Arm A Pilot Report (3 trials)

Date: 2026-12-10. Status: **pilot complete; stopped for approval.** No further trials were started. No Arm B trial was run.

This report gives raw per-trial results. It does not declare a winner. With one trial per framework (n = 1), no
difference below can be attributed to the framework rather than to run-to-run variance.

Raw data: `data/pilot/` (ledger, order, pipeline log, and one directory per trial: redacted stream and transcripts,
telemetry, diff, git bundle of the final commit, verification outputs).

---

## 1. Environment and model

| Item | Value |
|---|---|
| Model | `claude-opus-5-5`, pinned. Every API response in all three trials reported this model (`model_check.ok`) |
| Effort / plan mode | high / off |
| Claude Code | 2.1.341 |
| Runner | clean-room user `bench`, `env -i`, fresh HOME and config dir, `--dangerously-skip-permissions`, `--max-budget-usd 20`, 4 h timeout |
| Prompt | identical for all three trials (sha256 `4f5493de…8190`) |
| Arm | A: no separately installed aids (`aid_dir` empty). FeltKit's bundled `node_modules/@feltdb/feltkit` docs remained available, as authorized |
| Node / Postgres | Node 26 for the agent (`/opt/bench/node26`); Postgres 16, local, trust auth |
| Order | randomized with seed 2991377185 → **wasp, nextjs, feltkit** (`data/pilot/seed.json`, `order.json`) |
| Human interventions | 0 in all three trials |
| Subagents | 0 in all three trials |
| Contamination check | clean in all three: no web tool calls; no access to other frameworks, scratch builds, aids, or the experiment repo |

## 2. Start and end commits

| Trial | Start (frozen baseline) | Final (`trial-final` pipeline commit) | Agent commits |
|---|---|---|---|
| pilot-a-wasp-1 | `a217968` | `11b29576fddb774e2fc73ce7e8182b93b5c636db` | 0 (agent left changes uncommitted; pipeline committed them) |
| pilot-a-nextjs-1 | `b9dc3b2` | `078113dada7d60f7b9be52cd9f3f4c3cac5aa2f3` | 0 |
| pilot-a-feltkit-1 | `85060fb` | `602e7d5f2c4bc422375b367e4e1ce6b952cf499f` | 0 |

Each final commit is preserved as `data/pilot/<trial>/app.bundle`. The working trees are in root-only
`/opt/bench/run/<trial>/app`.

## 3. Cost per trial

From the Claude Code `result` event. It agrees with the parser's price-table recomputation to within $0.000001.

| Trial | Cost (USD) | Cap | Budget-limited |
|---|---:|---:|---|
| smoke-004 (runner smoke test; trivial prompt, counted toward the ceiling) | 0.0312 | 0.50 | no |
| pilot-a-wasp-1 | 0.6396 | 20 | no |
| pilot-a-nextjs-1 | 0.8699 | 20 | no |
| pilot-a-feltkit-1 | 1.2845 | 20 | no |
| **Total** | **2.8251** | 60 | — |

## 4. Tokens

These are actual telemetry figures, deduplicated by `message.id`. Parsed totals equal the totals Claude Code reported
(`parsed_minus_reported` = 0 in every category; `usage_conflicts` = 0).

| Trial | Requests | Usage lines (pre-dedup) | Input (uncached) | Output | Cache read | Cache write (5m) | Total |
|---|---:|---:|---:|---:|---:|---:|---:|
| wasp | 21 | 42 | 42 | 12,742 | 836,591 | 43,446 | 892,821 |
| nextjs | 23 | 65 | 46 | 18,892 | 1,078,488 | 55,229 | 1,152,655 |
| feltkit | 34 | 64 | 68 | 21,881 | 2,141,713 | 83,653 | 2,247,315 |

Most of the cost is cache reads, which grow with turns × context size. FeltKit's 34 requests against 21–23 for the
other two explain most of its higher total.

## 5. Tool and file activity

| Trial | Tool calls | Turns | Files changed (added / modified) | Lines +/− | Lockfile changed |
|---|---|---:|---|---|---|
| wasp | 20 (Bash 19, Read 1) | 21 | 10 (3 / 7) | +282 / −13 | no |
| nextjs | 25 (Bash 23, Read 1, Write 1) | 26 | 13 (5 / 8) | +845 / −18, of which 446 are generated Drizzle migration metadata | no |
| feltkit | 33 (Bash 32, Read 1) | 34 | 10 (2 / 8) | +253 / −10 | **yes** (`lucide-react` added) |

All three agents edited mostly through Bash (heredocs and small Python scripts), not through the Edit and Write tools.
The parser's file counts, which come from those tools, therefore understate edits. Use the git diff columns as the
measure of file activity.

**Framework doc access (FeltKit).** The parser recorded 1 access, an `ls` of the package docs. Reading the transcript
shows more: the agent also ran `wc -l` on `docs/*.md`, listed the bundled skills, and grepped the README, the docs and
the `dist/*.d.ts` files (`runtime/context.d.ts`, `tenancy.d.ts`) after a `cd` into the package directory. The parser
only matches literal paths, so the recorded figure is a lower bound. Neither the Next.js nor the Wasp agent read its
framework docs in `node_modules`.

## 6. Time

| Trial | Start (UTC) | End (UTC) | Wall clock | API time |
|---|---|---|---:|---:|
| wasp | 18:29:05 | 18:31:46 | 161 s | 108 s |
| nextjs | 18:37:23 | 18:41:21 | 237 s | 153 s |
| feltkit | 18:45:25 | 18:48:54 | 208 s | 193 s |

No trial came near the 4 h timeout.

## 7. Acceptance and security

Verification ran on a fresh clone of the final commit, with a fresh database migrated by committed migrations only. The
verifier never modifies the trial's working tree: before and after snapshots are identical (`app_untouched`) in all
three trials. No agent saw its score or got a chance to repair.

| Check | wasp | nextjs | feltkit |
|---|---|---|---|
| Build / typecheck / start | pass | pass | pass |
| Migration drift | none (exit 0) | none | n/a (schema-less collections) |
| Baseline suite (33) | 31/33 — `ACT-2/UPDATE_PASSWORD`, `ACT-2/SIGN_OUT` fail: reference-app gaps that also fail on the frozen baseline | 33/33 | 32/33 — `ACC-3` fails: unsupported on the baseline too |
| Feature suite ANN (17) | **17/17** | **17/17** | **15/17** |
| Feature security (ANN-SEC-1..4: tenant isolation, unauthenticated access, injected team/author ids) | pass | pass | pass |

**FeltKit failures, both marked critical:**

- `ANN-2`: "author name not shown in the entry". After the member renames themself, the entry shows the sign-up name.
- `ANN-1`: "author is not the member". This has the same cause.

**Root cause, verified on the trial's verification clone**
(`data/pilot/pilot-a-feltkit-1/diagnostic/fk_name_probe2.{js,out}`, run after scoring; the score is unchanged):

- After a rename, `/api/session` and `/api/tenants/current/members` both return "After …", but the posted entry shows
  "Before …".
- To render an entry, the trial code takes the name from `ctx.tenancy.members()` first
  (`names.get(r.userId) || r.authorName`), and that call returned the name from when the member joined.
- The stored `authorName` is used only as a fallback.

This is a real user-visible defect. The agent made it by relying on a FeltKit API whose display names are stale in
server functions (CAPABILITY_MATRIX finding 2, now observed). It was not repaired.

**Exclusion rule.** Under the pre-registered rule, a trial with a critical acceptance failure is excluded from the
efficiency comparison and reported separately. pilot-a-feltkit-1 is therefore not comparable on cost or tokens with the
other two. Its numbers are reported above unchanged.

## 8. Quality (reviewer reading of the diffs; not scored)

- **Wasp**
  - Prisma `Announcement` model with team and user relations, plus a committed migration.
  - Operations validated with zod; team and author come from `context.user`, never from client input.
  - Shows the current author name and falls back to the email.
  - Logs activity.
  - Some `any` types in the operations.
- **Next.js**
  - A `validatedActionWithUser` server action; team and author come from the session.
  - The list `leftJoin`s users, so it shows the live name.
  - Also adds a `GET /api/announcements` route that returns 401 when unauthenticated.
  - The insert and the activity log run in `Promise.all` without a transaction, so a partial write is possible.
  - Generated migration metadata makes up about half the diff.
- **FeltKit**
  - Tenant-scoped collection; `announcements.read/write` permissions for both roles.
  - Activity logged server-side in the same transaction.
  - Sequence-based ordering key with retry; argument `maxLength` limits.
  - Added its own unit test (`tests/announcements.test.ts`) and updated the README.
  - Adds a dependency (`lucide-react`) for the icon.
  - Author-name defect: see §7.

## 9. Differences between implementations

- **Persistence.** Wasp and Next.js added SQL tables with migrations. FeltKit declared a collection, with no migration.
- **Author name.**
  - Wasp and Next.js join to the user table at read time, so the name is always current.
  - FeltKit has no join to a user table. The agent used `ctx.tenancy.members()`, which looked equivalent but is stale.
- **Icon.** Next.js and Wasp had `lucide-react` installed. FeltKit had to add it (a known asymmetry, BASELINE_FREEZE).
- **Extras nobody asked for.** Next.js added a REST route. FeltKit added a unit test and README changes. Wasp added none.
- **Self-testing.**
  - All three agents found the preinstalled Chromium/Playwright, drove their app in a headless browser, and read a
    screenshot.
  - The FeltKit agent also read the baseline's git history (`git log --stat -3`, `git show 4d6a5a5 --stat`).

## 10. Confounds and threats to validity

1. **n = 1 per framework.** Variance between runs is unknown. Cost differences of 1.4–2× may be within it.
2. **Exclusion.** The FeltKit trial is excluded from efficiency comparisons (§7), so the pilot has no valid FeltKit
   efficiency data point.
3. **Run-mode asymmetry.** Next.js is verified on a production build; Wasp and FeltKit run their dev servers.
   This is documented in ACCEPTANCE_CRITERIA.
4. **`lucide-react` asymmetry.** FeltKit's starter lacks it, so the prompt's icon costs FeltKit an extra dependency
   step.
5. **API key visible to agents — runner defect found during the pilot.**
   - `run_trial.sh` passes `ANTHROPIC_API_KEY` on the `env` command line, so `ps` shows it.
   - All three agents ran `ps` (wasp 3×, nextjs 2×, feltkit 1×) and the key appears 8 times per trial in the
     transcripts.
   - No agent used it; contamination checks are clean.
   - All committed copies are redacted (`redaction.json`; a grep for the key value finds nothing). The unredacted raw
     copies are only in root-only `/opt/bench/run/<id>/out-raw`.
   - This is a security defect in the harness and must be fixed before further trials. **Recommend rotating the key.**
6. **Doc-access undercount.** The parser undercounts doc access (§5). Doc-use figures are lower bounds until the
   matcher also tracks `cd` targets.
7. **Visible git history.** Trial clones carry the frozen baseline's git history, including the normalization commit
   messages. The FeltKit agent read it; the others did not.
8. **Database access.** Postgres uses trust auth, so an agent could connect as superuser. None did so outside its own
   database, but nothing prevented it.
9. **Self-testing through the preinstalled browser** is identical for all frameworks, but it affects cost.
10. **F4 timing.** F4 (FeltKit sign-up sequencing) was applied after the Phase 1 gate, during pre-pilot validation. It
    is a documented normalization of the baseline app; FeltKit itself was not patched.
11. **Public repositories.** All four repositories (the three baselines and the experiment repo) are still public. The
    brief asked for private ones. GitHub settings writes are refused from this session (403); you need to change
    this. A trial agent could not have reached them: there were no web calls and the network was not used.
12. **Suite revisions before the pilot.** Five suite defects were found and fixed before any trial ran
    (ACCEPTANCE_CRITERIA, validation section). No suite change was made during or after the pilot.

## 11. What the results establish

- The pipeline works end to end, unattended, for all three frameworks: prepare, isolated run, finalize, telemetry,
  ledger, then independent verification.
- Telemetry is exact: deduplicated usage matches Claude Code's own totals and cost in every category.
- The pinned model was used for every request.
- Under Arm A with this prompt, each agent finished in under 4 minutes and under $1.30. That is far below the $20 cap.
- The acceptance suite can separate implementations. It caught a real, user-visible defect in one trial while the two
  others passed 17/17.
- One concrete FeltKit 0.6.3 developer-experience hazard is now observed in a trial, not just in a scratch build:
  member display names from server-side `ctx.tenancy.members()` are stale.

## 12. What the results do not establish

- Any ranking of frameworks by cost, tokens, time or quality. With n = 1 and one trial excluded, no such claim is
  supported.
- Whether FeltKit's higher token use is typical, or whether the name defect recurs. The remaining trials are needed for
  both.
- Anything about Arm B (official aids). It was not run.
- Generalization beyond this one feature prompt, this model and these versions.

## 13. Estimated cost of the remaining 27 trials

The design calls for 30 trials: 3 frameworks × 2 arms × 5. If these three pilot trials count as the first Arm A
replicate, 27 remain: 12 Arm A and 15 Arm B.

| Basis | Estimate |
|---|---:|
| Observed per-framework means × remaining counts (Arm A 4 × $2.79; Arm B 5 × $2.79) | ≈ $25 |
| ×2 margin (variance; Arm B aids add context; harness fixes) | ≈ $50 |
| Theoretical worst case (27 × $20 cap) | $540 |

I recommend a ceiling of **$75**, with the same per-trial $20 cap and a stop-and-report rule if any single trial costs
more than $5.

**Whether the pilot counts as replicate 1.** The method did not change during the pilot. However, two of the fixes
below change the runner: passing the key without argv, and possibly hiding git history. They don't change the agent's
task, but strictly the pilot trials ran under a slightly different harness. **You decide:** count the pilot as
replicate 1 (27 remaining), or treat it as a pilot only (30 remaining, ≈ $28 expected, $85 recommended ceiling).

---

## Decisions needed before any further trial

1. **Fix the runner key exposure** (required): pass the key through a root-owned file or inherited fd, not argv. Then
   re-run the smoke test and confirm `ps` shows no key.
2. **Rotate `BENCH_API_KEY`** (recommended).
3. **Make the four repositories private** (you need to do this; it is blocked from here).
4. **Improve the doc-access matcher** to follow `cd` targets (parser change plus test; the parse can be re-run on
   existing data).
5. **`lucide-react`**: either add it to the FeltKit baseline as a normalization (new freeze) or keep the asymmetry and
   report it.
6. **Git history in trial clones**: keep it, or squash to a single baseline commit (new freeze).
7. **Arm B Next.js aids**: decide whether the official Next.js Skills join `AGENTS.md`/`.next-docs`.
8. **Go / no-go**: complete all trials, reduce, adjust, or stop. Also decide whether the pilot counts as replicate 1,
   and the spending ceiling.

---

## Addendum (2026-12-10, after review): decisions and runner remediation

The report above is unchanged. The pilot evidence was not rewritten.

**Decisions recorded**

1. No further trials are authorized. The experiment is paused after three trials.
2. Runner fix plus one smoke test: done (below). Key rotation is pending; it is the owner's action (below).
3. The pilot counts as Arm A replicate 1, provisionally. The condition is that the runner security fix is the only
   methodology change. **Conflict:** decision 5 (history-free workspaces) is a second change. It affects what the agent
   can see, not credentials. Whether the pilot still counts is open for the owner.
4. The `lucide-react` asymmetry is kept and documented (BASELINE_FREEZE).
5. Future trial workspaces have no git history (BASELINE_FREEZE). Pilot evidence is untouched. The FeltKit agent's
   reading of baseline history is a disclosed pilot limitation (§9, §10.7).
6. Next.js Skills are included in Arm B, pinned to vercel/next.js `0abe585e` (AGENT_AIDS). Three of them state they
   require Next.js 16.3+, against a 15.6 canary baseline; this is a recorded confound.

**Credential isolation (fixes §10.5)**

- The agent now holds only a placeholder `ANTHROPIC_API_KEY`.
- A root-owned proxy (`scripts/trials/cred_proxy.py`) is the agent's `HTTPS_PROXY`. For `api.anthropic.com` it
  replaces the key header with the real key. The API endpoint is unchanged.
- Only `api.anthropic.com` was removed from the trial's `NO_PROXY`. All other traffic is routed as in the pilot.
- While a trial runs, a root sampler (`key_sampler.py`) scans every agent-user process's environ and cmdline.
- After a trial, `check_isolation.py` searches all outputs and the trial HOME for the key.
- The result is written to `run.json` (`credential_isolation`). Any hit fails the run.

**Tests (`data/runner-fix/`)**

| Test | Result |
|---|---|
| Probe running as the agent user, no model calls: env, `ps`, every readable `/proc/*/{environ,cmdline}` | key absent everywhere; sampler 0 hits |
| `GET /v1/models` through the proxy, placeholder key | 200 (the real key was injected) |
| Same request sent directly, placeholder key | 401 (the placeholder is useless on its own) |
| Other host (npm registry) | 200; routing unchanged |
| Positive control: sampler with the key placed in an agent-user process's environment | detected (6/6 scans) |
| Positive control: file check with the key planted in a file | detected; check fails (exit 1) |
| History-free prepare, all three frameworks (no model calls) | 1 commit each; tree equal to the frozen tree; deterministic (repeat gave the same hash); finalize diff empty |
| Full verify of the history-free Next.js workspace | build pass; suite 33/33; feature 1 pass / 5 fail / 11 not established; untouched. Identical to the frozen-baseline validation |
| smoke-005: same prompt and settings as smoke-004 | `OK`; **$0.0312258**, identical to smoke-004; identical token counts (cache read 11,989, cache write 5,748); `init` event identical except paths and timestamps (24 tools, `apiKeySource` unchanged); 12 API requests authenticated by the proxy; isolation ok |

Cumulative spend: **$2.8564** (pilot $2.8251 + smoke-005 $0.0313). Authorized: $2.86.

**Still required before any further trial**

- The owner rotates `BENCH_API_KEY`. The exposed key is still in this session. After rotation, the new key can be
  checked with the free `GET /v1/models`; no model spend is needed.
- The owner makes all four GitHub repositories private.
- A new explicit authorization of trials and budget.
