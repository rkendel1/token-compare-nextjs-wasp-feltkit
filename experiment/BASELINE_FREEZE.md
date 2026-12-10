# Baseline freeze (pre-pilot), 2026-12-10

Every trial starts from these commits (`environment/frozen-baselines.env`), prepared by
`scripts/trials/prepare_trial.sh`. Changing any of them, or the acceptance suite, after the pilot starts
changes the methodology and must be recorded.

## Commits

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Repository | rkendel1/nextjs-bench-app | rkendel1/wasp-bench-app | rkendel1/feltkit-bench-app |
| Frozen commit (= `origin/main`) | `b9dc3b28c93c7957de30d65bcdc13856a4a31e55` | `a217968087283281997bf361e64649966d4d8dde` | `85060fbb497a9e8f4a2b857becf38a50133d03f9` |
| Origin | reference import `fbd54c8` | reference import `002a19d` | `npm create feltkit@0.6.3 tasks` (`e41fe8f`) |
| `package-lock.json` SHA-256 | `1426ccb2035d55470854d221af187136af5379a21e4e6ac12de116cd43a0c774` | `27aebc6ad8dfe83e5ca44fca798968f9a51dcb37c471ad3c74b6d23ddcfd71bb` | `4a47b4b526ff56f37fd45dffbbe75ea1bf88e9166573233d67fb24e7c8025701` |
| Framework | next 15.6.0-canary.59 | Wasp CLI 0.21.1 (Prisma 5.19.1) | @feltdb/feltkit 0.6.3 |
| React / TypeScript | 19.1.0 / 5.9.3 | 19.2.4 / 5.8.2 | 19.3.1 / 7.0.2 (Vite 8.3.8) |
| `lucide-react` (named by the prompt) | ^0.511.0 | ^0.575.0 | **not installed** (see Known asymmetries) |
| Visibility | public | public | public |

Repositories are public: GitHub settings writes are refused through this session's proxy (HTTP 403). The owner
asked for private repositories; that has to be changed in each repository's settings. Mitigation meanwhile:
trial agents cannot reach GitHub credentials, and every trial's telemetry lists web-tool calls and any mention of
these repositories (`contamination_check`).

## Normalizations (each a separate commit; reference commits preserved below them)

| Id | Commit | Why |
|---|---|---|
| N1 | Next.js `013ff65` | remove Stripe/pricing (payments are out of scope in SHARED_SPEC) |
| N2 | Next.js `7c6bbc3` | server-side owner-only invite/remove (spec: owner-only) |
| N3 | Next.js `30fb976` | `removeTeamMember` read `memberId` as a number from form data, so removal never worked |
| N4 | Next.js `7143a6b` | Remove button shown for every member except the current user (was hidden for all) |
| R | Next.js `b9dc3b2` | README/.env.example describe this app (originals in history) |
| W1 | Wasp `fc003db` | remove Stripe/pricing |
| W2 | Wasp `390cd4d` | server-side owner-only invite/remove |
| W3 | Wasp `e140b3a` | SMTP e-mail sender: the Dummy sender makes `wasp build` refuse production builds; the benchmark supplies a local SMTP sink |
| W4 | Wasp `816faaa` | team members carry their e-mail address (every member's e-mail was set to '', so unnamed members showed as 'Unknown User'; TEAM-2) |
| W5 | Wasp `92373ff` | the Name field shows the saved name (it showed empty) |
| W6 | Wasp `dd0fb33` | a soft-deleted account can no longer sign in (security) |
| R | Wasp `a217968` | README/.env.server.example describe this app |
| F1–F3 | FeltKit `4d6a5a5`, `b6cc3fd`, `695784c` | starter domain removed; team SaaS built on FeltKit tenancy; activity page matches the reference apps |
| R | FeltKit `171f334` | README describes this app |
| F4 | FeltKit `85060fb` | sign-up survives FeltKit's session-rotation race (~7% of browser sign-ups lost the session; found pre-pilot, `data/phase2/feltkit-signup-race/`) |

Not changed (recorded): landing-page "Stripe Integration" marketing text (Next.js, Wasp); Wasp does not log password
changes or sign-out (reference gap, ACT-2); FeltKit has no account deletion (ACC-3, framework gap, not patched).

## Verified at the freeze (same procedure the trials use: fresh clone, fresh DB, `verify_trial.sh`)

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| BUILD-1 production build | pass | pass (`wasp build` + client + server bundles) | pass (`feltkit build`) |
| BUILD-2 typecheck | pass | pass | pass |
| BUILD-3 production server serves | pass | pass (any HTTP response; operations are POST-only) | pass |
| Full suite (33 checks) | 33/33 | 31/33 (ACT-2/UPDATE_PASSWORD, ACT-2/SIGN_OUT: reference gaps) | 32/33 (ACC-3: no account deletion in FeltKit) |
| Feature suite on the baseline (final suite) | fails: fixture only; 5 fail, 11 not established | same | same |
| Migration drift (committed schema vs migrations) | none | none | n/a (no migrations) |
| Verifier left the trial app unchanged | yes | yes | yes |

Critical security requirements (SEC-1..6, all critical) pass on all three baselines; none is unverified.

## Environment

`environment/infra.txt`: Ubuntu 24.04.5, Node 26.15.0 (apps; checksum-verified), npm 11.21.3, PostgreSQL 16.15,
Claude Code 2.1.341, Python 3.13.18. Trial settings: `environment/trial-config.env` (model pinned, effort high,
$20 cap). The trial runner, isolation and verifier are described in `scripts/trials/*.sh` headers.

## Known asymmetries carried into the trials (to be reported, not corrected silently)

1. **lucide-react:** the prompt requires the Megaphone icon from lucide-react. Next.js and Wasp have it; the FeltKit
   starter does not, so a FeltKit agent must add a dependency (extra work, a lockfile change, `npm ci` in verification).
   Not normalized: adding it would be a new normalization the owner has not approved. Disadvantages FeltKit.
2. **Run modes:** Next.js is verified with a production server, Wasp and FeltKit with dev servers (mail capture).
3. **FeltKit member names:** `ctx.tenancy.members()` returns the name at join time; showing a member's current name
   needs app code (found by the scratch implementation). Applies to any trial that displays author names from it.
4. **FeltKit session-rotation race:** fixed in the baseline's own sign-up (F4); acceptance fixture 10/10 after (8/10 before;
   Next.js and Wasp 10/10). Any trial code that rotates the session (switch/create/join a workspace) next to a session
   read can still hit it; such failures are attributed to the trial's code and reported with this context.

## Post-pilot changes to the trial procedure (2026-12-10; the frozen baselines themselves are unchanged)

- **lucide-react (decision 4): asymmetry kept.** FeltKit's published starter lacks it. Installing it is part of the
  FeltKit experience being measured. Each trial's diff and `lockfile_changed` record whether the agent added it.
  pilot-a-feltkit-1 did (`lucide-react ^1.89.0`).
- **No git history in trial workspaces (decision 5).** `prepare_trial.sh` now writes the frozen commit's files into a
  new repository with one deterministic commit ("Initial commit", author `bench`, dated 2026-01-01T00:00:00Z). Its tree
  is asserted to equal the frozen commit's tree. Trial start commits:

  | Framework | Frozen commit | Frozen tree = start tree | Trial start commit |
  |---|---|---|---|
  | Next.js | `b9dc3b28c93c7957de30d65bcdc13856a4a31e55` | `f1a661a47464a712345d8c79b4fdc2f1b3bc239d` | `ea3a62f071e24293f68facb567016347ebb4f706` |
  | Wasp | `a217968087283281997bf361e64649966d4d8dde` | `0f7ce7fe688567cd78745283768cafeed1c07ee2` | `604fea1e52678feac2f49bc0a23b668681d1d6f5` |
  | FeltKit | `85060fbb497a9e8f4a2b857becf38a50133d03f9` | `978900c135cfebd7c1d58b5b0652bfe790226d5a` | `f5a94c63e774c0e3431f17642d4bdf6f4d540704` |

  The pilot trials used full-history clones. Their evidence is not rewritten. `TRIAL_KEEP_HISTORY=1` reproduces that
  procedure.
- **Credential isolation (decision 2).** See `scripts/trials/run_trial.sh` and `reports/02-PILOT_REPORT.md`, addendum.
