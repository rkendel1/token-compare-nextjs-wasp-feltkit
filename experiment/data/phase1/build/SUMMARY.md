# Phase 1 build checks — candidate baselines (pre-freeze)

Script: `experiment/acceptance/build_checks.sh <fw>` (Node 26, FeltDB/Stripe env unset). Logs: `logs/`.

| Check | Next.js 7c6bbc3 | Wasp 390cd4d | FeltKit 695784c |
|---|---|---|---|
| BUILD-2 typecheck | pass (`tsc --noEmit`) | pass (`wasp compile && tsc --noEmit`) | pass |
| BUILD-1 production build, no external credentials | pass (`next build`) | **FAIL**: `wasp build` → "app.emailSender must not be set to Dummy when building for production." | pass (`feltkit build`) |
| BUILD-3 production server serves | pass (200 /sign-in on :3150) | not run (build failed) | pass (200 /sign-in on :3260) |

## Wasp: the reference app cannot be built for production as imported

`main.wasp:27-29` sets `emailSender: { provider: Dummy }` (reference code). Wasp 0.21.1 refuses production builds with it.

Tested, **not applied** (temporary edit, reverted; baseline working tree verified clean): `provider: SMTP` with
credentials supplied only at runtime (placeholders `SMTP_HOST/PORT/USERNAME/PASSWORD`, no mail sent) →
typecheck pass, `wasp build` pass, client `vite build` pass, server bundle pass, `start-production` listening
on :3251 (GET on an operation → 404; operations are POST). Results: `wasp-with-smtp-proposal.jsonl`,
`logs/wasp-smtp-proposal/`. Proposed as normalization **N-W3** for the gate.

Comparable facts for the other two (for the gate, not asymmetrically normalized):
- FeltKit builds and starts in production without a mail provider, but production invitation/verification
  mail needs one (Mailerport); in production the dev mailbox is unavailable. Not exercised by BUILD-*.
- Next.js reference sends no invitation mail at all (invite id only in DB).

## Harness fixes made while running these checks (before any recorded result)

- Wasp 0.21.1 output layout: server under `.wasp/out/server`, client built with Vite from the project root
  (script previously assumed `.wasp/build/web-app`).
- Wasp BUILD-2 regenerates `wasp/*` types first (`wasp compile`); a failed `wasp build` clears `.wasp/out`, which
  had made a later typecheck fail for reasons unrelated to the app.
- Steps after a failed `wasp build` are reported as skipped, not as additional failures.
