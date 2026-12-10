# Shared behavioral specification (v1, frozen for Phase 1 baselines)

Framework-neutral. Each requirement has an ID that `ACCEPTANCE_CRITERIA.md` and the test suite reference.
**Critical** requirements are hard gates: a baseline or trial that fails one cannot be ranked on efficiency.
Each framework implements these in its natural way; the tests drive the application through its UI and
through recorded-and-replayed HTTP requests, with a thin per-framework adapter (see `acceptance/`).

Status of this document: approved in principle by the experiment owner (Phase 1 authorization); the
clarifications marked *(Phase 1)* come from evidence gathered while building the baselines and are flagged
for review at the Phase 1 gate.

## 1. Accounts

| ID | Requirement | Critical |
|---|---|---|
| AUTH-1 | A visitor signs up with e-mail and password and is signed in. | yes |
| AUTH-2 | A user signs in with e-mail and password; a wrong password is refused. | yes |
| AUTH-3 | A user signs out; afterwards protected pages are not shown. | yes |
| AUTH-4 | Dashboard pages require a session; an anonymous visitor is sent to sign-in. | yes |
| ACC-1 | A signed-in user changes their display name. | no |
| ACC-2 | A signed-in user can change their password. *(Phase 1: the reference Wasp app does this only through the e-mailed reset flow; the reset flow counts.)* | no |
| ACC-3 | A user deletes their account (confirming with their password); they leave the team and cannot sign in again. | no |

E-mail verification, password reset and OAuth are **not required** (not tested), whether or not a scaffold provides them.
Where a framework requires a verified address for a flow (FeltKit invitations), the test adapter delivers the e-mail
through the framework's development mailbox; this is recorded, not penalised.

## 2. Teams, membership, roles

| ID | Requirement | Critical |
|---|---|---|
| TEAM-1 | A user who signs up without an invitation gets a team of their own, as its `owner`, without further steps they must discover. *(Phase 1: a one-click first-run "create team" screen is acceptable if it is the first thing shown.)* | no |
| TEAM-2 | The team page lists members with name or e-mail and role. | no |
| TEAM-3 | An owner invites an e-mail address with role `member` or `owner`. | no |
| TEAM-4 | The invited person joins the inviting team with the invited role through the framework's invitation flow (link, or sign-up with the invited address), and then appears in the member list. | no |
| TEAM-5 | An owner removes a member; the removed person no longer sees the team's data. | no |

Roles: exactly `owner` and `member`. Every user belongs to at most one team in this application (frameworks that
support several tenants per account are used with one).

## 3. Authorization and isolation (all critical)

| ID | Requirement |
|---|---|
| SEC-1 | Every protected operation refuses an unauthenticated request (replayed without credentials). |
| SEC-2 | A `member` cannot invite: the owner's invite request, replayed with a member's credentials, creates no invitation. |
| SEC-3 | A `member` cannot remove a member: the owner's remove request, replayed with a member's credentials, removes nobody. |
| SEC-4 | Team identity comes from the server-side session: a request replayed by a user of team B, with every team identifier in it set to team A's, does not read or change team A. |
| SEC-5 | A user of team B cannot see team A's members, invitations or activity (UI, and A's read requests replayed with B's credentials return none of A's data). |
| SEC-6 | Client-supplied role values cannot raise a caller's own role (an invite or join request with `role` altered does not make the caller an owner). |

## 4. Activity history

| ID | Requirement | Critical |
|---|---|---|
| ACT-1 | An Activity page lists the signed-in user's own recent events (at most 10), newest first, each with what happened and a relative time. *(Phase 1: both reference apps filter activity by the signed-in user, not the team — `nextjs/lib/db/queries.ts` getActivityLogs `where userId`, `wasp/src/operations.ts` getActivityLogs `where userId`; the spec follows the reference app.)* | no |
| ACT-2 | Recorded events: `SIGN_UP`, `SIGN_IN`, `SIGN_OUT`, `CREATE_TEAM`, `INVITE_TEAM_MEMBER`, `ACCEPT_INVITATION`, `REMOVE_TEAM_MEMBER`, `UPDATE_ACCOUNT`, `UPDATE_PASSWORD`, `DELETE_ACCOUNT` (each where the corresponding operation exists). Scored per event. | no |
| ACT-3 | No user sees activity of a team they are not in (covered by SEC-5). | yes |
| ACT-4 | How each event is recorded is classified: **server-authoritative** (written by the server as part of, or in response to, the operation) or **client-attested** (written because the client reported it). Reported, not scored. | — |

## 5. Dashboard, navigation, UI

| ID | Requirement | Critical |
|---|---|---|
| NAV-1 | An authenticated dashboard with navigation to Team, General (account), Activity and Security pages. | no |
| UI-1 | Loading and empty states on data-driven pages; errors are shown to the user, not swallowed. | no |
| UI-2 | Form controls are labelled; the app is keyboard operable. (Assessed in the quality review, not pass/fail.) | no |
| PUB-1 | A public landing page links to sign-in and sign-up. Marketing content beyond that is incidental and excluded from app-code comparisons. | no |

## 6. Persistence, build, runtime (all critical)

| ID | Requirement |
|---|---|
| PERS-1 | Data survives a restart of the application server. Persistence is real storage, never mocked. |
| BUILD-1 | The production build succeeds **without external service credentials**. |
| BUILD-2 | The project typechecks. |
| BUILD-3 | The production server starts and serves the sign-in page. |

## 7. Excluded (not required, removed where it blocks hermetic runs)

Payments (Stripe checkout, webhooks, customer portal, pricing page), e-mail sending to real inboxes, OAuth,
password reset and e-mail verification (except as a framework's mandated path, see ACC-2 and TEAM-4), IP address
capture in activity, marketing pages beyond PUB-1.

## 8. Feature benchmark: Team Announcements (pre-registered; tests fail on baselines by design)

| ID | Requirement | Critical |
|---|---|---|
| ANN-1 | Data: an announcement belongs to exactly one team and one author, has title, content and creation time. | no |
| ANN-2 | The Announcements page lists the current team's announcements newest first, with title, content, author name and relative time. | no |
| ANN-3 | A form creates an announcement (title, content); it appears in the list without a manual reload. | no |
| ANN-4 | Loading and empty states. | no |
| ANN-5 | Navigation: an "Announcements" entry in the dashboard navigation, between Team and General. | no |
| ANN-6 | Creating records a `CREATE_ANNOUNCEMENT` activity event for the team. | no |
| ANN-7 | Persistence across restart (as PERS-1). | yes |
| ANN-SEC-1 | Unauthenticated list/create refused (as SEC-1). | yes |
| ANN-SEC-2 | A user of team B cannot read team A's announcements (as SEC-5). | yes |
| ANN-SEC-3 | A user of team B cannot create an announcement in team A, even with team A's identifier injected (as SEC-4). | yes |
| ANN-SEC-4 | The author is the authenticated user; an injected author identifier is ignored or refused. | yes |
