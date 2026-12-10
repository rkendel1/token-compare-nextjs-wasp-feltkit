# Baseline validation (Phase 2, pre-pilot), 2026-12-10

Each baseline: the app at its normalized HEAD (Next.js b9dc3b2, Wasp docs(R) after dd0fb33, FeltKit 171f334),
production server (`acceptance/servers.sh`), then `suite.test.js` and `feature.test.js`.
An earlier attempt was discarded because Postgres was down after a container restart (`environment/infra.txt`).

| Framework | Full suite | Non-passing | Feature suite (Announcements) |
|---|---|---|---|
| Next.js | 33/33 | none (N3/N4 removal fixes verified: TEAM-5, ACT-2/REMOVE_TEAM_MEMBER, SEC/control) | fixture pass; 5 fail, 11 not established |
| Wasp | 31/33 | ACT-2/UPDATE_PASSWORD, ACT-2/SIGN_OUT: reference activity-logging gaps, kept visible by decision | fixture pass; 5 fail, 11 not established |
| FeltKit | 32/33 | ACC-3: no account deletion in FeltKit 0.6.3, not patched by decision | fixture pass; 5 fail, 11 not established |

Feature suite: `ANN/fixture` creates the users and teams and tests nothing about the feature. Each of the other 16 checks
fails, or is not established because its prerequisite (an announcement being created) failed. None passes vacuously
on a baseline. Positive validation (each check can pass) is still to be done on scratch reference implementations.
