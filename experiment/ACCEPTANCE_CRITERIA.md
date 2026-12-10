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

Suites run one at a time per framework. (A Phase 1 FeltKit "sign-up stall" was later explained: a FeltKit session-rotation
race in the baseline's sign-up, fixed in app code by normalization F4; `data/phase2/feltkit-signup-race/`.) Node 26, FeltDB environment variables unset.

## Run modes (a recorded difference)

| | Next.js | Wasp | FeltKit |
|---|---|---|---|
| Functional suite | production (`next start`) | dev (`wasp start`; SMTP sender (W3) delivering to the local sink `acceptance/smtp_sink.py`, links read from its log) | dev (`feltkit dev`; mailbox printed to the console) |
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

## Feature criteria (ANN-*) — `acceptance/feature.test.js`

Spec: `SHARED_SPEC.md` §8 and `trials/prompt.txt`. Fixture: team S (owner sam, member m1), team T (owner tia), each
with a display name set through the app's own UI; a fresh account for the empty state. All checks are black-box:
UI (Playwright) and replay of the app's own HTTP requests. No mocked persistence: ANN-7 restarts the server.

| Check | Critical | What is asserted |
|---|---|---|
| ANN-4/empty | | a new team's page shows an empty state (text such as "No announcements") |
| ANN-4/loading | | with data requests (fetch/XHR) delayed 2.5 s, a loading indicator appears within 6 s after navigating via the nav link (direct load if there is no link), and the page then settles on the announcements route with its form |
| ANN-3 | yes | posting through the form shows the announcement without a manual reload |
| ANN-2 | yes | newest first after a fresh load; the entry shows title, content, author display name, relative time |
| ANN-1 | yes | a member's announcement is shown to the owner with the member's name, not the owner's |
| ANN-5, ANN-5/icon | | nav order Team < Announcements < General, link navigates; `svg.lucide-megaphone` |
| ANN-6 | yes | the newest entry on the activity page is the announcement event |
| ANN-SEC/capture, /control, /member-control | yes | capture the owner's create request and every read returning announcements; positive controls: owner and member replays take effect, read replays return data |
| ANN-SEC-1 | yes | no session: the replayed create does not appear to the owner; replayed reads return none of team S's announcements |
| ANN-SEC-2 | yes | team T's owner: replayed reads return none of team S's announcements; team T's page shows none |
| ANN-SEC-3 | yes | team T's owner replays create with team S's id injected (body fields + framework-specific team selector): nothing appears in team S |
| ANN-SEC-4 | yes | m1 replays create with sam's id injected as userId/authorId/author/createdBy: refused, or created with m1 as author |
| ANN-7 | yes | announcements survive a server restart |

A failed prerequisite yields `not_established`, never `pass`. `ANN/fixture` is setup, not a feature check.

### Validation before any trial (`data/phase2/`)

- **Fails on every baseline** (`baseline-validation/`): fixture passes; every ANN check fails or is not established.
- **Can pass** (`suite-validation/`): throwaway reference implementations in `/opt/bench/scratch/<fw>` (own DBs; never
  trial data; unreadable to trial agents) pass 17/17 with conventional layouts.
- **Negative control:** the Next.js reference with its loading UI disabled fails ANN-4/loading.
- Defects found by this validation and fixed (each evidenced in `suite-validation/SUMMARY.md`):
  1. content contained the title, so `entryText()` matched the content paragraph alone (false failures on ANN-2, ANN-1,
     ANN-SEC-4 for a conventional card);
  2. ANN-4/loading delayed every non-document request, so dev-mode servers serving hundreds of JS modules (Wasp,
     FeltKit) could not render any UI within the window while the production Next.js bundle could: now only data
     requests are delayed;
  3. the Wasp adapter read the user id from `/auth/me` without unwrapping superjson, so ANN-SEC-4 injected `undefined`
     (a vacuous pass); fixed, and ANN-SEC-3/4 now refuse to run with an unresolved id;
  4. team/author injection now also handles URL-encoded form bodies and leaves non-JSON bodies to the generic injector.
  5. ANN-4/loading passed on the FeltKit **baseline** (no feature): on a direct load, the app shell's generic "Loading"
     (session request delayed) counted. The indicator now only counts if the page then settles on the announcements
     route with its form.

### Checks that cannot be expressed identically

| Check | Next.js | Wasp | FeltKit | Why |
|---|---|---|---|---|
| ANN-SEC-3 team selector | `teamId` form/JSON fields | `teamId` in the superjson body | `tenantId`/`tenant` fields, plus a replayed `POST /api/tenants/switch` to team S | each framework selects the team differently; the injected names cover each framework's own convention |
| team S id source | SQL | SQL | owner's API (`/api/tenants`) | FeltDB has no external query interface |
| ANN-SEC-4 owner id | `/api/user` | `/auth/me` | `/api/session` principal | each app's own identity endpoint |
| run mode | production server | dev server | dev server | see Run modes above; ANN-4/loading delays data only, so it does not depend on the mode |
| ANN-6 activity | the app's activity page (`main li`) in all three | | | same UI check; activity *recording* differs by design (FeltKit client-attested, documented in CAPABILITY_MATRIX) |

## Exclusion rule

A trial that fails any critical test is excluded from efficiency comparisons and reported separately with its
failures. Non-critical failures are reported per trial.
