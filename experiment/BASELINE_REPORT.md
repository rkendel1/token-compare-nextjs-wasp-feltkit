# Baseline report — Phase 1 (candidate baselines, not frozen)

## Repositories and commits

See `BASELINE_REPOS.md`. Candidate heads: nextjs-bench-app **7c6bbc3**, wasp-bench-app **390cd4d**,
feltkit-bench-app **695784c**. Tags cannot be pushed from this session (proxy 403); commits are the record.

## Versions

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Framework | next 15.6.0-canary.59 (reference pin) | Wasp CLI 0.21.1 (reference's version) | @feltdb/feltkit 0.6.3, create-feltkit 0.6.3 |
| Database | Postgres 16.15 (Drizzle) | Postgres 16.15 (Prisma) | embedded FeltDB |
| Node | 26.15.0 for all; Claude Code 2.1.341 (`environment/infra.txt`) | | |

## Normalizations applied (each a separate commit)

| Id | Repo | Change | Why |
|---|---|---|---|
| N1 | nextjs | Remove Stripe/pricing; migration drops Stripe columns; npm lockfile authoritative | payments excluded by spec; hermetic runs |
| N2 | nextjs | Server-side owner-only check for invite/remove | mandatory security requirement (reference only hid UI controls) |
| W1 | wasp | Remove Stripe/pricing, seeds, webhook; migration | as N1 |
| W2 | wasp | Server-side owner-only check | as N2 |
| F1 | feltkit | Remove `tasks` starter domain (projects/tasks/inbox, native app, theme, webllm deps); commit lockfile | starter code unrelated to spec |
| F2 | feltkit | Build the team SaaS on FeltKit tenancy (roles, invites, removal, activity, dashboard pages) | baseline construction (authorized: `tasks` + teams) |
| F3 | feltkit | Activity page shows own events, limit 10 | match both reference apps (`getActivityLogs where userId`) |

The `crew` starter was scaffolded and recorded for capability inspection only (Phase 0/1 data); it is not a baseline.

## Size (fixed rule; `scripts/static/baseline_size.py`, `data/phase1/baseline_size.jsonl`)

Git-tracked text files minus lockfiles, migrations, `public/`, binaries. cl100k tokens (continuity with the reference, not Claude's tokenizer).

| | Files | Non-blank lines | cl100k tokens |
|---|---|---|---|
| Next.js 7c6bbc3 | 45 | 3,150 | 27,289 |
| Wasp 390cd4d | 36 | 1,941 | 17,401 |
| FeltKit 695784c | 13 | 1,092 | 15,922 |

Caveats: FeltKit's count includes a 4,988-token scaffold `README.md` describing the removed `tasks` app; Next.js and
Wasp READMEs still document Stripe (removed). FeltKit has no vendored UI library (Next.js and Wasp each carry 7
shadcn files, category S). This table is descriptive; the per-file classifier (app / config / vendored / generated)
is Phase 2 work and the input to any static comparison.

## Behavior

Acceptance: Next.js 30/33, Wasp 28/33, FeltKit 32/33 (`data/phase1/acceptance/SUMMARY.md`).
Build: Next.js and FeltKit pass BUILD-1..3; Wasp fails BUILD-1 as imported (`data/phase1/build/SUMMARY.md`).

## Known gaps carried into trials unless the gate decides otherwise

- Next.js: member removal broken for everyone; Remove hidden for first member → SEC-3 not established.
- Wasp: members shown as "Unknown User"; name change not shown; no sign-out / password-change activity; deleted account can sign in; production build refused.
- FeltKit: no account deletion; all activity events client-attested; production mail needs a provider; embedded database (different from Postgres).
- All: stale READMEs.
