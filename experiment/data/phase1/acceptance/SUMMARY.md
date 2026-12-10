# Phase 1 acceptance results — candidate baselines (pre-freeze)

One suite version (`experiment/acceptance/`, after the positive-control fix), run sequentially on 2026-12-10: Wasp → FeltKit → Next.js. Raw: `<fw>.json`, `<fw>.log`. Earlier runs: `history/`.

| | Next.js (`next start`) | Wasp (`wasp start`) | FeltKit (`feltkit dev`) |
|---|---|---|---|
| Baseline commit | nextjs-bench-app 7c6bbc3 | wasp-bench-app 390cd4d | feltkit-bench-app 695784c |
| Pass / fail (33 checks) | 30 / 3 | 28 / 5 | 32 / 1 |
| Positive control (SEC/control) | **FAIL** (remove) | pass | pass |

## Failures, classified

Every failure below was investigated. "Reference defect" = present in the imported reference code, not introduced by normalization; none has been fixed (decisions are for the Phase 1 gate).

| Framework | Check | Cause | Class | Evidence |
|---|---|---|---|---|
| Next.js | TEAM-5 | Remove control rendered only for members at index > 1 | Reference defect | `app/(dashboard)/dashboard/page.tsx:110` |
| Next.js | ACT-2/REMOVE_TEAM_MEMBER | Depends on TEAM-5 | Dependent | — |
| Next.js | SEC/control | **Removing a member never works for anyone**: `removeTeamMemberSchema` is `z.object({ memberId: z.number() })` but form data is a string → "Expected number, received string". Present in reference commit fbd54c8. | Reference defect | `app/(login)/actions.ts:352-354`; reproduced with zod directly |
| Wasp | TEAM-2 | Member e-mail blanked (`email: ''`), names absent → "Unknown User" | Reference defect | `src/operations.ts:83-89` |
| Wasp | ACC-1 | Name input's defaultValue is the e-mail; saved name never shown (update returns 200) | Reference defect | `src/dashboard/GeneralPage.tsx:48` |
| Wasp | ACT-2/UPDATE_PASSWORD | Password change (reset flow) not logged | Reference gap | no logActivity on that path |
| Wasp | ACT-2/SIGN_OUT | Logout not logged | Reference gap | no logout hook |
| Wasp | ACC-3 | Deletion sets `User.deletedAt` only; login doesn't check it → deleted user can still sign in | Reference defect | `src/operations.ts:161`; POST /auth/email/login 200 |
| FeltKit | ACC-3 | No account-deletion operation in FeltKit 0.6.3 (client API, REST routes, components) | Framework gap | adapter reports UNSUPPORTED |

## Consequences for the security results

- **Next.js SEC-3 ("a member cannot remove a member") is NOT ESTABLISHED.** It passes only because removal is broken for everyone; the positive control detected this. SEC-2 (invite) is established: the owner's invite replay took effect.
- Wasp and FeltKit: positive controls passed for invite, remove and team reads, so SEC-1..6 passes are meaningful.
- All FeltKit activity events are client-attested (ACT-4 note): a member can record fabricated non-owner events. The owner-only events (INVITE/REMOVE) are server-checked.

## Harness notes (recorded, not changed between final runs)

- Replays forward the captured request's headers minus credentials; a conditional `If-None-Match` is forwarded, so the owner's `/auth/me` replay on Wasp returned 304 (empty). Other users' replays do not match the ETag and receive full bodies, so leak checks are unaffected.
- Run modes differ (production for Next.js; dev servers for Wasp and FeltKit, for the dev mailbox / e-mail log). Build-mode checks are separate (BUILD-1..3).

## Proposed normalizations for the gate (not applied)

- **N3 (Next.js):** `memberId: z.coerce.number()` — makes removal work at all; required for TEAM-5 and to establish SEC-3.
- **N4 (Next.js):** render Remove for every non-self member (index > 1 → not the current user) — TEAM-5.
- Wasp ACC-1/TEAM-2/ACC-3 and logging gaps: leave as recorded reference defects, or normalize — gate decision. Normalizing reduces the feature trials' confounds; leaving them keeps the reference baseline untouched. The user's instruction ("Do not silently rewrite them") permits either only with an explicit decision.
