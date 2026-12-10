# Acceptance criteria and test harness

Spec: `SHARED_SPEC.md` v1. Harness: `acceptance/` (Playwright library + `node:test`). One suite, three thin
adapters (`acceptance/adapters/<fw>.js`) that only know *how* to drive each app (selectors, routes, mail
retrieval), never *what* to assert.

## Running

```
acceptance/servers.sh start <fw>            # nextjs: next start :3100 | wasp: wasp start :3000/:3001 | feltkit: feltkit dev :3200
FRAMEWORK=<fw> ACCEPT_OUT=<out>.json node --test --test-concurrency=1 acceptance/suite.test.js
acceptance/build_checks.sh <fw>              # BUILD-1..3
```

Suites run one at a time (a concurrent run produced an unexplained sign-up stall in FeltKit run 3 that did not recur
when sequential). Node 26, FeltDB environment variables unset.

## Run modes (a recorded difference)

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Functional suite | production (`next start`) | dev (`wasp start`; reset/verification links read from the server log, Dummy sender) | dev (`feltkit dev`; mailbox printed to the console) |
| Build checks | `next build` + `next start` | `wasp build` + Vite client + server bundle + `start-production` | `feltkit build` + `feltkit start` |

Dev modes are used where mail must be read; no framework's production mail path is exercised.

## Oracles (state is checked outside the UI)

- Next.js / Wasp: read-only SQL against the app's Postgres database (`lib.js` `sql`).
- FeltKit: the team owner's own API (`/api/tenants/current/members`, `/invitations`) — FeltDB is embedded and has no
  external query interface; recorded as a weaker oracle (it trusts the framework's owner view).

## Security method (SEC-1..6)

1. Fixture: team S (owner sam, members m1, m2), team T (owner tia).
2. Capture: the owner's invite and remove requests are **aborted in the browser** after capture (never sent), plus
   every read whose response contains team S member e-mails.
3. Replay each captured request with other credentials (none, member, other team, with team S identifiers injected),
   then check state with the oracle.
4. **Positive control (critical):** the owner's own replays must take effect and at least one read replay must return
   team data. If the control fails, the corresponding SEC results are *not established* (not "pass").

Replays forward the captured headers minus credentials/cookies/CSRF/host/length. A forwarded `If-None-Match` can
yield 304 for the owner's own replay (seen on Wasp `/auth/me`); other users do not match the ETag.

## Results on the candidate baselines

`data/phase1/acceptance/SUMMARY.md` (functional + security) and `data/phase1/build/SUMMARY.md` (build).

## Feature criteria (ANN-*) — NOT YET IMPLEMENTED

The ANN-1..7 and ANN-SEC-1..4 tests are specified (SHARED_SPEC §8) but not written. Before any trial they must be
written and validated: fail on every baseline (feature absent) and pass on a reference implementation per framework
built on a scratch branch that is never used as trial data. ANN-1 is judged by behavior, not literal column types.

## Exclusion rule

A trial that fails any critical test is excluded from efficiency comparisons and reported separately with its
failures. Non-critical failures are reported per trial.
