# Phase 0–1 Inspection Report: FeltKit vs Wasp vs Next.js

Status: **first deliverable. Inspection only. Awaiting approval.**
Date: 2026-12-10
Reference repository: this fork, inspected at commit `ff937f42545ec1489338e242a018a63d6bdb64f6` (`main` and this branch are identical there).

No application was built, no starter was reconstructed, and no AI benchmark trial was run. The reference implementation was not modified. The only additions to the repository are under `experiment/`.

Labels used throughout:

- **[OBSERVED]**: I verified it directly by running a command or reading code. The evidence is cited.
- **[DOCUMENTED]**: a claim from documentation that I have not yet verified by running code.
- **[INFERRED]**: my reasoning from observed facts.
- **[RECOMMENDATION]**: a proposal that needs your approval.
- **[UNKNOWN]**: not yet determined.

Raw evidence for this report is in `experiment/data/phase0/`. The check scripts are in `experiment/scripts/phase0/`.

---

## 0. Conflict of interest (stated first)

**[OBSERVED]** On npm, `create-feltkit` and `@feltdb/feltkit` are published and maintained by the account that owns this experiment (`npm view create-feltkit maintainers`). The original article was written by Wasp's Developer Relations lead, and it discloses that affiliation. This experiment therefore has the same structural bias as the original, aimed at a different framework.

**[RECOMMENDATION]** Mitigate the bias with the following controls rather than relying on intent:

- Pre-register the specification, prompt, metrics and acceptance tests before any trial.
- Write the acceptance tests against behavior, using adapters, before any FeltKit feature code exists.
- Run the verifier in separate sessions that never see trial results.
- Publish failures and every raw transcript.
- Disclose the conflict at the top of `RESULTS.md`.

---

## 1. What the original experiment actually measures

The experiment has two independent measurements.

### 1a. Static token count (`count_static_tokens.py`)

- **[OBSERVED]** It uses tiktoken `cl100k_base` (the GPT-4 tokenizer, not Claude's) over **hand-curated file lists**. There are 47 Next.js files and 32 Wasp files, grouped into categories. "App-specific" means the total minus 7 shadcn `components/ui/*` files.
- **[OBSERVED] Reproduction** with tiktoken 0.14.0 and Python 3.13 (`data/phase0/static_tokens_ff937f4.txt`):

| Metric | Published (README) | Reproduced at `ff937f4` | Δ |
|---|---|---|---|
| Next.js total tokens | 30,329 | 30,329 | 0 |
| Next.js app-specific | 26,325 | 26,325 | 0 |
| Wasp total tokens | 19,601 | 19,605 | +4 |
| Wasp app-specific | 15,929 | 15,933 | +4 |
| Files / lines | 47/3,997 vs 32/2,499 | identical | 0 |
| App-specific reduction | 40% | 39.5% (the script prints 39%) | rounding |

  The 4-token Wasp discrepancy is small and still unexplained. It is most likely a whitespace edit made after the README numbers were taken. It does not change any conclusion.

- **[OBSERVED] Material finding: the AI trial and the static count describe different Wasp apps.**
  - Commit `ff937f4` ("parity update", 2026-03-25) added 329 lines to the Wasp app: invitation acceptance, `onAfterLogin`, security page, payment operations. It then rewrote the README static numbers from 43% to 40%.
  - The AI-generation numbers come from runs documented by 2026-03-02 (`83ae9b9`), so they ran against the **pre-parity** Wasp app.
  - At `83ae9b9` I reproduce 14,975 app-specific tokens, a 43% reduction (`data/phase0/static_tokens_83ae9b9_pre_parity.txt`).
  - The README still says the 41% token reduction "tracks closely with the 40% fewer app-specific tokens". At the time of the AI trial, the Wasp app was smaller and lacked features that the Next.js app had, so that pairing is not valid.
- **[OBSERVED] File inclusion asymmetries** in the curated lists:
  - Next.js counts `lib/db/setup.ts`, an interactive Stripe/Docker/env setup script (1,458 tokens), plus `seed.ts` and `docker-compose.yml`.
  - Wasp excludes `eslint.config.js`, `.prettierrc`, `.waspignore`, `src/vite-env.d.ts` and `.env.server.example`.
  - Both exclude migrations and lockfiles. Next.js ships **two** lockfiles (`package-lock.json` and `pnpm-lock.yaml`).
  - `globals.css` counts as "app" on both sides, but the two files differ by about 2,000 tokens (2,965 vs 956) for reasons of style, not framework.

### 1b. AI code generation (`measure_code_generation.py`, `code-generation-test.md`)

- **[OBSERVED]** It parses Claude Code JSONL transcripts and sums `usage` over `type == "assistant"` lines. It reports input, output, cache-read and cache-write tokens, "API turns", tool counts, files read, edited and created, subagent usage, wall-clock time (first to last timestamp) and cost from a hard-coded price table.
- **[OBSERVED] Defect: over-counting.** Claude Code writes **one JSONL line per content block** (thinking, text, tool_use), and each line repeats the full `usage` of the same API response. The script sums per line.
  - On this session's own transcript, run with the current CLI (2.1.341): 78 usage lines, 30 actual API responses, 27 responses spanning more than one line, all with identical usage.
  - Summing per line gives 11,061,071 tokens. Summing per `message.id` gives 4,163,869. That is a **2.66× over-count** (`scripts/phase0/check_jsonl_usage_duplication.py`, `data/phase0/jsonl_usage_duplication_check.txt`).
  - "API turns" is therefore a count of lines, not requests.
  - **[UNKNOWN]** I cannot confirm that the CLI version used in March 2026 wrote the same format, because the raw transcripts were never published. If it did, every absolute number in the README is inflated. The Next.js/Wasp **ratio** is also biased whenever the two runs had different response shapes (for example, more parallel tool calls), and the size of that bias cannot be recovered.
- **[OBSERVED] Other measurement issues:**
  1. "Total tokens" is around 95% cache reads. The article calls it "total input and output tokens", which it is not. Cache reads are re-billed context, not work.
  2. Pricing assumes the 5-minute cache tier. Current Claude Code transcripts show `ephemeral_1h_input_tokens`, and the 1-hour tier is priced differently. Cost must be computed from the tier fields actually recorded.
  3. When subagent JSONL files are missing, subagent tokens are printed but **left out of the grand total**.
  4. Wall-clock time runs from first to last timestamp, which includes human time spent approving plan-mode prompts.
  5. Unknown models fall back to Opus pricing without a warning.
- **[OBSERVED] Protocol facts:**
  - The feature was Team Announcements, using one framework-neutral prompt.
  - The protocol involved **plan mode**: `EnterPlanMode` and `ExitPlanMode` (×2) appear in both runs. The Next.js planning run also includes **`AskUserQuestion` ×1**. Plan approval and that question are human interventions, and they were not reported as such.
- **[OBSERVED]** The repository contains **no transcripts, no generated feature code and no verification results**. The article (fetched 2026-12-10) describes the work as "a single feature test, not a comprehensive benchmark", and it describes no check that the feature works.
- **[OBSERVED]** `wasp/CLAUDE.md`, which pointed to `.claude/wasp/knowledge/general-wasp-knowledge.md`, was deleted in `4d1523e` (2026-02-25). **[UNKNOWN]** It is not known whether the Wasp trial ran with Wasp knowledge files available to the agent.

## 2. What the original methodology gets right

- It uses a single framework-neutral prompt that never names a framework, ORM or API style.
- It uses the same model, a fresh session per run, a "do not intervene" rule, and an exit right after "done" to avoid contaminating the transcript.
- It is aware of subagent model drift: it pins `CLAUDE_CODE_SUBAGENT_MODEL` and verifies it afterwards.
- It measures from real telemetry (transcripts), not estimates. It separates output tokens (work written) from context re-reads (cache), which is the right lens for the claim being tested.
- It separates shared UI (shadcn) from app-specific code.
- It discloses training-data familiarity favoring Next.js, and the author's affiliation.
- It publishes its scripts. The static count is reproducible within 4 tokens.

## 3. Potential sources of bias (in the original, and carried into ours)

1. **n = 1 per framework.** There is no variance estimate. One Next.js run asked the user a question and the Wasp run did not. Run-to-run variance of agentic sessions is easily ±30%.
2. **Comparison drift.** The AI trial ran on the pre-parity Wasp app, while the README pairs it with post-parity static numbers (section 1a).
3. **Telemetry over-count** of uncertain size, possibly asymmetric between frameworks (section 1b).
4. **Unpublished transcripts.** The AI results cannot be reproduced or re-analyzed.
5. **No correctness gate.** A cheaper run that produced a broken or insecure feature would still have "won".
6. **Unreported human input** in plan mode.
7. **Tokenizer:** `cl100k` is not the tokenizer that Claude bills by. It is fine for relative static comparison, but it is wrong for cost.
8. **Curated file lists** with inclusion asymmetries (section 1a).
9. **Port authorship.** The Next.js app is Vercel's starter. The Wasp port was written by the Wasp author, and parity was not independently verified.
10. **Shared security gap.** **[OBSERVED]** Neither reference app enforces team roles. In `wasp/src/operations.ts` (`removeTeamMember`, `inviteTeamMember`) and `nextjs/app/(login)/actions.ts` (lines 365–455), any member can remove members or invite an `owner`. The upstream README advertises "RBAC with Owner and Member roles".
11. **Training-data familiarity:** strongest for Next.js, weaker for Wasp, and essentially none for FeltKit, which was first published in 2026. This works **against** FeltKit unless agent aids are supplied (see blocker D3).
12. **Version skew.** The reference uses `next 15.6.0-canary.59` and `wasp ^0.21.0`. The current releases are `next 16.5.1` and `wasp 0.26.1`.
13. **Experimenter affiliation**, in both the original and this experiment (section 0).

## 4. What FeltKit currently publishes on npm

**[OBSERVED]** from the registry and the tarballs, downloaded and inspected without executing them (`data/phase0/npm_*.json`).

| Package | Version | Published | Integrity (matches registry) | Notes |
|---|---|---|---|---|
| `create-feltkit` | 0.6.3 (`latest` and `pending`) | 2026-12-09 | `sha512-oVJYs2gK…Xh5Kw==` · sha256 `65bbe633…cfe3a` | 97 files; `engines.node >=26`; depends only on `@feltdb/feltkit@0.6.3` (its README says it "has no dependencies") |
| `@feltdb/feltkit` | 0.6.3 | 2026-12-09 | `sha512-gCuWlcth…uU5RDrsFag==` · sha256 `d757db47…127ea` | 617 files, 12.9 MB unpacked; bin `feltkit`; `engines.node >=26` |

- **[OBSERVED] Supply chain:**
  - Both packages carry npm registry signatures but **no provenance attestations**. Next 16.5.1 and Wasp CLI 0.26.1 have both.
  - 55 versions of each package were published in 2026.
  - Several dependencies use **ranges**: `@feltdb/core >=0.26.0 <1.0.0`, `@appport/services >=0.23.0 <1.0.0`, `mailerport >=0.1.0 <1.0.0`. Reproducibility therefore depends on committing the lockfile.
- **[OBSERVED] Peer dependencies:** `react >=18`, `vite >=5`, `eve >=2.0.0`, `@authboundry/local >=0.1.1`.
- **[OBSERVED] Exports:**
  - `.`: `feltkit()`, schema `s`, collections, `query`, `mutation`, `auditTrail`
  - `./client`, `./react`, `./server`, `./testing` (`createTestApp`)
  - `./native`, `./eve`, `./agent`, `./boards`, `./extension`, `./worker`
- **[OBSERVED] CLI commands** include `create`, `dev`, `build`, `start`, `test`, `inspect`, `deploy`, `docs`, `codegen`, `measure`, `skills`.
- **[OBSERVED] Three starters in create-feltkit 0.6.3:**

| Starter | Default? | Contents (excluding `_generated`) | Tenancy? | Tests |
|---|---|---|---|---|
| `crew` (`template/`) | **Yes (in code)** | 47 text files, ~2,654 TS/TSX/CSS lines; workspaces plus an eve agent, Boards, decisions, context, missions | Yes (`auth.tenant`, 5 roles, invitations) | `tests/crew.test.ts` (4 tests) |
| `tasks` | README says it is the default, but the code disagrees | 19 files, ~1,434 lines; projects and tasks | **No** (accounts only, global roles) | 8 tests |
| `managed` | No | 13 files, ~344 lines; inventory API on Managed FeltDB | No | 11 tests (2 live) |

- **[OBSERVED] Documentation drift:**
  - `create-feltkit/README.md` says `tasks` is the default, but `bin/create.js` defaults to `crew`.
  - The README also describes a `foundation` starter and a `feltkit compose` command that **do not exist in 0.6.3**. There is no `template-foundation/`, and `compose` does not appear in `dist/cli/main.js`. A stray maintainer note is embedded inside the README's logo `<p>` tag.
- **[DOCUMENTED, partly OBSERVED in types and starter code]** Platform capabilities:
  - **Auth:** password, magic link, Google, GitHub, OIDC, and a sign-in broker.
  - **Sessions:** HttpOnly cookie with CSRF header.
  - **Tenancy:** workspaces, roles, invitations, switching.
  - **React screens:** `SignIn`, `AcceptInvitation`, `CreateTenant`, `TenantSwitcher`, `TenantSettings`, `AccountSettings` (`docs/AUTH.md`, `dist/react/index.d.ts`).
  - **Data and audit:** declarative roles and permissions; transactional business audit trail (`app.auditTrail`, `docs/TRANSACTIONS.md` §9); operational activity log (`_feltkit_activity`, "best effort and trimmed", `dist/runtime/activity.d.ts`).
  - **Persistence:** an embedded FeltDB under `.feltkit/<env>/state`, so no Postgres is needed.
  - **Testing:** `createTestApp()` runs the app in-process against an isolated FeltDB instance.
- **[OBSERVED] Not found:**
  - No auth lifecycle hooks (in the style of `onAfterSignup` or `onSignIn`) in `dist/app.d.ts` or `AUTH.md`.
  - **[UNKNOWN]** Whether sign-up and sign-in can be written to a **user-visible, team-scoped** activity feed (both reference apps log `SIGN_UP` and `SIGN_IN`). If they cannot, this is a candidate **gap**. It must be verified by running the code, not assumed.
  - No billing or payments capability. Stripe appears only in the providers documentation.
- **[OBSERVED] Agent aids:**
  - FeltKit ships Claude Code skills (`npx feltkit skills install`, `skills/feltkit-*`).
  - Wasp offers an optional agent plugin (`wasp-lang/wasp-agent-plugins`), according to its quick-start page.
  - **[UNKNOWN]** Whether `create-next-app@16.5.1` writes an `AGENTS.md`.
- **[OBSERVED]** FeltKit ships `feltkit measure`, a measurement tool written by the subject of this experiment. **[RECOMMENDATION]** Do not use it for cross-framework metrics. Record its output only as supplementary FeltKit data.

## 5. What the three frameworks provide out of the box

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Current version | `next`/`create-next-app` 16.5.1 (2026-12-07) | `@wasp.sh/wasp-cli` 0.26.1 (2026-10-23) | 0.6.3 (2026-12-09) |
| Node | `>=20.9.0` | `>=24.22.1` | `>=26` |
| Install | `npx create-next-app` | `npm i -g @wasp.sh/wasp-cli` | `npm create feltkit@latest` |
| Auth | None in the framework; the SaaS starter hand-writes JWT + bcrypt (about 4,950 tokens) | Framework: email, social, session management, generated auth UI forms | Package: accounts, sessions, CSRF, OAuth, React screens [DOCUMENTED] |
| Teams, roles, invitations | None in the framework; written in the starter | None in the framework; written in the app (`onAfterSignup` creates the team) | Package: `auth.tenant` [DOCUMENTED] |
| Database | None; the starter uses Drizzle and Postgres from Docker | Prisma and Postgres (`wasp start db` needs Docker) | Embedded FeltDB; no external database |
| Operations / API | Server actions, route handlers | Declared `query`/`action` with `context.user`, `context.entities` | `app.query`/`app.mutation` with `access:`, tenant-scoped collections |
| Activity log | Written by hand | Written by hand | `auditTrail` primitive plus an operational log; user-facing feed is app code [INFERRED] |
| Tests | None in the starter or framework | None in the reference app | `feltkit test`, `createTestApp`; starters include tests |
| Payments | Hand-written Stripe | Hand-written Stripe | Not provided |

The existing Next.js and Wasp references were never run in this inspection. **[UNKNOWN]** Their build status on Node 26 is to be verified in Phase 3.

## 6. Proposed shared application specification (draft for `SHARED_SPEC.md`)

The specification is framework-neutral. Each item is marked **R** (required) or **X** (excluded, as incidental to the original starter).

1. **Accounts (R):**
   - sign-up with email and password
   - sign-in
   - sign-out
   - change password (requires the current one)
   - delete account (soft delete; removes team membership)
   - edit name and email

   Excluded (**X**): email verification, password reset, OAuth.

   Rationale: the Next.js reference has none of them, and the comparison must not reward or punish extras. Each framework may keep them if its scaffold provides them, but they are not tested.
2. **Teams (R):**
   - every user belongs to exactly one team
   - sign-up without an invitation creates a team in which the user is `owner`
   - sign-up with a pending invitation joins that team with the invited role
3. **Membership (R):**
   - list the members with name, email and role
   - invite by email with the role `member` or `owner`
   - remove a member
4. **Authorization (R, stronger than the reference):**
   - all dashboard data and operations require authentication
   - team identity is always derived on the server
   - **only owners may invite or remove members**
   - a user cannot remove themselves through the remove operation

   This tightens the reference (section 3, item 10). It is **decision D5**.
5. **Activity (R):**
   - a team-scoped, user-visible, newest-first list of events
   - events: `SIGN_UP`, `SIGN_IN`, `SIGN_OUT`, `UPDATE_PASSWORD`, `UPDATE_ACCOUNT`, `DELETE_ACCOUNT`, `CREATE_TEAM`, `INVITE_TEAM_MEMBER`, `REMOVE_TEAM_MEMBER`, `ACCEPT_INVITATION`
   - each entry shows the actor and a relative time

   The IP address field is excluded (**X**).
6. **Dashboard (R):**
   - authenticated layout with sidebar navigation: Team, General, Activity, Security
   - a team page showing members, an invite form and a remove action
   - Desktop and mobile layout.
7. **Public (R, minimal):** a landing page with sign-in and sign-up links. Excluded (**X**): marketing copy, the terminal animation, the pricing page.
8. **Payments: X.** Stripe checkout, webhook, customer portal and plans are excluded. They are incidental, and they need external accounts that would make runs non-hermetic.
9. **Styling (R):**
   - Tailwind-class or equivalent design quality
   - accessible labels, keyboard operation, visible focus

   Pixel parity is not required. Each framework uses its natural component approach.
10. **Tests (R at the acceptance level):** the shared black-box acceptance suite (section 8) must pass. Framework-native tests are optional, and they are measured but not required.
11. **Build (R):**
    - `dev` starts
    - production `build` succeeds
    - production `start` serves the app
    - typecheck is clean
    - one documented command each for database setup and seeding

**Feature benchmark (Phase 4):** Team Announcements, following your Phase 4 list exactly.

- Server-derived team.
- Activity type `CREATE_ANNOUNCEMENT`.
- Navigation entry placed between Team and General.
- **[RECOMMENDATION]** Reuse the original prompt nearly verbatim, so that results stay comparable with the article. Make two changes:
  - replace "auto-increment integer primary key" with "a unique identifier"; FeltKit and Wasp do not naturally use integer keys, and the type is an incidental detail
  - name the Megaphone icon only where `lucide-react` is present, or else say "a megaphone icon"

## 7. Proposed capability matrix (skeleton; evidence filled in at Phase 1 run-verification)

Classes: 1 Framework · 2 Published package · 3 Starter · 4 App code · 5 External · 6 Missing · 7 Not required.

| Capability | Next.js | Wasp | FeltKit | Evidence status |
|---|---|---|---|---|
| Password auth and sessions | 4 (starter-derived code) | 1 | 2 | FK [DOCUMENTED]; Wasp `main.wasp` auth block [OBSERVED] |
| Auth UI screens | 4 | 1 (generated forms) + 4 (layout) | 2 (`SignIn`) | FK types [OBSERVED], behavior unverified |
| Route protection | 4 (`middleware.ts`) | 1 (`authRequired`) | 2 | |
| Team creation on sign-up | 4 | 4 (`onAfterSignup`) | 2 (`CreateTenant`, `create: "anyone"`) [DOCUMENTED] | Note: FeltKit requires an explicit create step; equivalence to be decided |
| Invitations | 4 | 4 | 2 (`tenant.invitations`, `AcceptInvitation`) | |
| Role enforcement | 6 → 4 | 6 → 4 | 2 (`roles`, `access:`) | References lack it [OBSERVED] |
| Database and persistence | 5 (Postgres) + 4 (Drizzle schema) | 1 (Prisma, `wasp db`) + 5 (Postgres) | 2 (embedded FeltDB) | |
| Migrations | 4 (drizzle-kit) | 1 | 2 [UNKNOWN mechanism] | |
| Activity feed (user-visible) | 4 | 4 | 2 (`auditTrail`) + 4 (query, page); auth events **6?** | Must be verified |
| Dashboard layout and navigation | 4 | 4 | 4 | |
| UI components | 3 (shadcn copied) | 3 (shadcn copied) | 4 / 2 (fk styles) [UNKNOWN] | |
| Testing harness | 6 | 6 | 2 (`createTestApp`) | |
| Payments | 7 | 7 | 7 | Excluded |
| Email sending | 7 | 7 | 7 | Excluded with verification and reset |

A classification is not final until its **[OBSERVED]** evidence is recorded in `CAPABILITY_MATRIX.md` with a file and line or a test result.

## 8. Measurement plan (draft for `METHODOLOGY.md` and `MEASUREMENT_SCHEMA.md`)

**Static code metrics**, using one script for all three frameworks:

- **Inclusion by rule, not by list:**
  - every git-tracked file outside generated directories, lockfiles, binary assets and `public/`
  - each file classified as *framework config*, *app source*, *shared UI (vendored component library)*, *tests*, *generated* or *starter-provided-unmodified*, with the rule recorded per file in a manifest
- **Tokenizers:**
  - primary: Anthropic token counting for Claude (the `count_tokens` API, if available in this environment)
  - secondary: `cl100k` for continuity with the article
  - both reported, with their versions recorded
- **Also reported:** lines of code (non-blank), file count, direct and transitive dependency count from the lockfile, installed size.

**Trial telemetry**, from a corrected parser written and unit-tested against a recorded fixture before any trial:

- Deduplicate by `message.id`. Count API requests as unique IDs.
- Collect input, output, cache-read, cache-write-5m and cache-write-1h tokens separately, using the transcript's own tier fields.
- Collect tool calls by name; unique files read, edited and created; and Bash commands.
- Collect subagent count, models and tokens, using their own deduplicated JSONL files. The total is always included, never estimated.
- Record model IDs per request.
- Record wall-clock time, active model time and human-wait time separately.
- Record cost from a dated price table. Cost reported by the CLI is recorded too, where present.
- Record each intervention: timestamp, text, reason.

**Separation of cost buckets** (never summed silently):

1. scaffold
2. baseline construction
3. feature implementation
4. verification (separate sessions)
5. runtime infrastructure (database, Docker)

**Quality gates:**

- Run the shared acceptance suite (black-box HTTP and browser via Playwright, with thin per-framework adapters for sign-up, sign-in and seeding).
- Run security tests: unauthenticated access, cross-team read and create, client-supplied `teamId` ignored, member-not-owner refused.
- Run build, typecheck and start.
- A trial that fails a critical test is excluded from efficiency rankings and reported separately.

**Statistics:**

- Five trials per framework.
- Report per-trial results, mean, median, minimum, maximum and standard deviation.
- No significance claims at n = 5. Report effect sizes with ranges, and a bootstrap interval as descriptive only.

**Order:** a seeded random permutation of 15 trials, with the seed recorded before the first run.

## 9. Blockers and unresolved decisions

**Blockers (infrastructure, observed in this container):**

- **B1. Node 26 is not installed here** (Node 22.23.5 is). v26.15.0 (LTS "Lithium", 2026-12-07) is downloadable from nodejs.org. Installing it into the experiment workspace is a deterministic step I can take after approval.
- **B2. There is no Docker daemon** (`/var/run/docker.sock` is missing).
  - Both Postgres-based apps need Postgres. `wasp start db` specifically needs Docker.
  - The Postgres 16 client is installed and the server package is available through apt, so a native Postgres can stand in.
  - This is an environment difference from the reference protocol. It is documented as runtime infrastructure, not app code.
- **B3. Trial runner (unverified).** Claude Code CLI 2.1.341 is present. Two options for running isolated trials:
  - (a) headless `claude -p` in clean per-trial directories, with a clean config (no inherited plugins, skills, MCP servers or hooks from this environment, which would contaminate the trial)
  - (b) separate cloud sessions per trial

  For each option I must still verify that it authenticates, that it writes complete JSONL with usage, and that permissions can be made identical.
- **B4. Model pinning.** Use one exact model ID for the main agent and one for subagents, verified per request after each trial. Which model is your choice (D1).

**Decisions needed from you:**

- **D1. Model and settings:**
  - the exact model ID (for example `claude-opus-5-5`)
  - the subagent model
  - effort setting
  - plan mode on or off

  **[RECOMMENDATION]** Off: run a single implementation session, because plan approval is human input.
- **D2. Baseline construction.** Choose one:
  - (a) Next.js = the official `nextjs/saas-starter`, pinned, minus Stripe; Wasp = the reference port, upgraded to 0.26 and Node 26, minus Stripe; FeltKit = a new equivalent app built on published packages. Construction cost is reported but not compared.
  - (b) All three baselines are built by AI from `SHARED_SPEC.md` in measured sessions. This makes "baseline cost" comparable, but it adds variance.

  **[RECOMMENDATION]** (a) for the trials. Optionally add (b) as a separate measured experiment.
- **D3. Agent aids:**
  - FeltKit skills, the Wasp agent plugin and Next.js `AGENTS.md` all affect results, and FeltKit has the least training-data exposure.

  **[RECOMMENDATION]** Run two arms:
  - **vanilla:** only what the scaffold writes by default
  - **official aids:** each framework's documented agent setup

  This needs 30 trials instead of 15. If that is too costly, run vanilla only, and disclose that the choice disadvantages FeltKit.
- **D4. FeltKit starter.**
  - `crew` (the default) carries an agent, Boards and decisions, which are irrelevant to the spec and inflate context.
  - `tasks` lacks tenancy.
  - **[RECOMMENDATION]** Scaffold `crew` to record what the default delivers, then build the baseline from `tasks` with `auth.tenant` enabled by configuration, removing unrelated starter code. Record every removal.
- **D5. Role enforcement.** Require owner-only invite and remove (stronger than both references)? **[RECOMMENDATION]** Yes. It is production-relevant, and the difference it creates is a genuine capability difference to measure.
- **D6. FeltKit auth-event activity.** If FeltKit cannot log `SIGN_UP` and `SIGN_IN` to a team feed through published APIs, how should it be handled? **[RECOMMENDATION]**
  - Record it as **Missing** in the matrix.
  - Let the app implement the nearest honest equivalent with app code, measured.
  - Do not patch the framework.
- **D7. Where the app repositories live.** Choose one:
  - (a) three new private GitHub repositories (I create them only on your explicit request)
  - (b) local git repositories under the experiment workspace, archived as `git bundle` files in `data/`

  Either way, trial agents must see only their own app directory. **[RECOMMENDATION]** (a), so that frozen baselines and trial branches are durable outside this ephemeral container.
- **D8. Budget.** 15 trials, or 30 with D3's two arms, plus verifier sessions. The original's single combined run cost about $3–5 at March 2026 Opus 4.6 prices. Please confirm a cost ceiling.

## 10. Proposed experiment directory structure

The reference content at the repository root stays byte-identical. Its tree is pinned in `experiment/data/phase0/reference_tree_ff937f4.txt`.

```
token-compare-nextjs-wasp-feltkit/        # this repo; reference files at root are never modified
├── (reference: README.md, nextjs/, wasp/, count_static_tokens.py, measure_code_generation.py, …)
└── experiment/
    ├── README.md  METHODOLOGY.md  RESEARCH_QUESTIONS.md  SHARED_SPEC.md
    ├── CAPABILITY_MATRIX.md  BASELINE_REPORT.md  FEATURE_PROMPT.md
    ├── ACCEPTANCE_CRITERIA.md  MEASUREMENT_SCHEMA.md  RESULTS.md
    ├── environment/          # node/npm/CLI versions, OS, lockfile hashes, model IDs (captured, never typed)
    ├── scripts/
    │   ├── phase0/           # reference checks (present)
    │   ├── static/           # rule-based file classifier + token/LOC counter (+ tests)
    │   ├── telemetry/        # de-duplicating transcript parser (+ fixture tests)
    │   ├── trials/           # randomizer, clean-room launcher, post-trial capture
    │   └── report/           # aggregation and statistics
    ├── acceptance/
    │   ├── spec/             # framework-neutral behavioral tests (Playwright + HTTP)
    │   └── adapters/{nextjs,wasp,feltkit}/   # thin: start, seed, sign-up/sign-in hooks only
    ├── data/
    │   ├── phase0/           # present: static counts, npm metadata, hashes, reference tree
    │   ├── baselines/        # per framework: manifest, metrics JSON, commit hash
    │   └── trials.csv        # one row per trial, generated from trials/
    ├── trials/<framework>/<NN>/
    │   ├── transcript.jsonl  subagents/  env.json  order.json
    │   ├── interventions.md  final.patch  final_commit.txt
    │   └── acceptance.json   quality-review.md
    └── reports/
        └── 00-INSPECTION_REPORT.md   # this file
apps (per D7): feltkit-app/, wasp-app/, nextjs-app/  # separate repos; baseline tag per framework
```

---

### What I did and did not do

- **Done:**
  - read every file in the reference repository and its git history
  - reproduced the static counts at two commits
  - verified the transcript parser's assumptions on a real Claude Code transcript
  - downloaded the FeltKit tarballs and verified their integrity against the registry
  - inspected the published FeltKit code, types, docs and starters
  - queried the registry for Next.js and Wasp
  - read the article, the upstream starter and the Wasp quick start through a fetch agent
- **Not done:**
  - running any of the three frameworks
  - installing Node 26
  - running any starter's tests
  - verifying any FeltKit documented capability at runtime

  Every [DOCUMENTED] item above still needs that verification in Phase 1, before the capability matrix is finalized.
