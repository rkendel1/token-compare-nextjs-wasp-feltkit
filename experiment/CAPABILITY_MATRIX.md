# Capability matrix — Phase 1 baselines

Who provides each SHARED_SPEC behavior in each candidate baseline. Evidence is a file/line in the baseline
repo, or an acceptance result in `data/phase1/acceptance/<fw>.json`. Baselines: nextjs-bench-app 7c6bbc3,
wasp-bench-app 390cd4d, feltkit-bench-app 695784c.

Categories (fixed before classification):

- **F** framework-provided: behavior implemented in the published framework package; the app only configures it.
- **G** generated: code the framework generates at build time (not in the app repo).
- **S** starter/vendored: code copied into the repo by a starter or a component-library CLI (e.g. shadcn). **Counted as app code, never as a framework capability.**
- **A** app code: hand-written in the baseline.
- **M** missing: not available through published APIs; recorded, not patched.
- **D** defect: present but broken in the baseline (reference code; see `data/phase1/acceptance/SUMMARY.md`).

| Spec | Next.js 15.6 canary | Wasp 0.21.1 | FeltKit 0.6.3 |
|---|---|---|---|
| AUTH-1 sign-up (email+password) | A — `lib/auth/session.ts` (bcrypt, JWT), `app/(login)/actions.ts` signUp | F — `main.wasp:6-25` `auth.methods.email`; UI forms A (`src/auth/AuthPages.tsx`) | F — `auth.accounts` (`feltkit/app.ts`); form A (`src/App.tsx` AuthForm); client `signUp` F |
| AUTH-2 sign-in / sessions | A — JWT cookie `lib/auth/session.ts:25-60` | F — Wasp sessions | F — `fk_session` cookie + CSRF header |
| AUTH-3 sign-out | A | F | F (`signOut`) |
| AUTH-4 protected pages | A — `middleware.ts` | F — `authRequired: true` on pages | A — route guard in `src/App.tsx` using `useAuth` F |
| Password policy | A (zod min 8) | F (Wasp default) | F (min 12, framework default) |
| E-mail verification | — (none) | F configured (`main.wasp:14`), Dummy sender in dev | F (`verify: "optional"`), dev mailbox |
| TEAM-1 team on sign-up | A | A — `src/auth/hooks.ts:3` onAfterSignup | A — `createTenant` (F) called by app on sign-up |
| Roles owner/member | A — `team_members.role` | A — `TeamMember.role` | F — `auth.tenant.roles` |
| TEAM-3 invite | A | A | F — client `invite` → link; REST `/api/tenants/current/invitations` |
| TEAM-4 accept invite | A — sign-up with `inviteId` | A — onAfterSignup hook | F — `AcceptInvitation` component + `/api/invitations/accept` (requires verified address) |
| TEAM-2 list members | A | **D** — e-mail blanked, "Unknown User" (`src/operations.ts:83-89`) | F — `ctx.tenancy.members()` (query wrapper A) |
| TEAM-5 remove member | **D** — never works (`memberId: z.number()` on string form data, `actions.ts:352-354`); button hidden for first member (`page.tsx:110`) | A | F — `removeMember` |
| Owner-only invite/remove (SEC-2/3) | A — normalization N2 | A — normalization W2 | F — permission check in framework (403 observed) |
| Tenant isolation (SEC-4/5) | A — every query scoped by `teamId` from session | A | F — `{tenant: true}` collections, `app.requireTenant` |
| Client-supplied role ignored (SEC-6) | A | A | F |
| ACC-1 change name | A | **D** — name field shows e-mail (`src/dashboard/GeneralPage.tsx:48`) | F — `updateProfile` |
| ACC-2 change password | A | F — reset-password flow only (no in-app change) | F — `changePassword` |
| ACC-3 delete account | A (soft delete + sign-in blocked) | **D** — `deletedAt` set (`src/operations.ts:161`), sign-in still works | **M** — no deletion API in 0.6.3 |
| ACT-1/2 activity log | A — `logActivity` in actions (all 10 event types) | A — hooks + operations; **M-ish**: no logout hook, password change via reset not logged | A — `feltkit/activity.ts` collection; **all events client-attested** except owner checks on INVITE/REMOVE |
| PERS-1 persistence | Postgres 16 (Drizzle) | Postgres 16 (Prisma) | embedded FeltDB (framework-managed local store) — **different database** |
| UI components | S — shadcn `components/ui/*` (7 files) | S — same 7 shadcn files | A — plain CSS `src/styles.css`; no component library, no `lucide-react` |
| BUILD-1 production build without external creds | pass | **fails as imported** (Dummy e-mail sender refused) | pass |

## Notes

- Every **F** cell for FeltKit was exercised by the acceptance suite (pass) except password policy (observed on sign-up refusal of an 8-character password) and e-mail verification (exercised indirectly: invitation acceptance requires it and passed).
- FeltKit production mail requires a provider (Mailerport); the dev mailbox prints to the `feltkit dev` console. Not exercised by BUILD-*.
- Reference defects (**D**) are not fixed; normalizations proposed for the gate are listed in `reports/01-PHASE1_GATE.md`.

## Pre-pilot update (frozen baselines; `BASELINE_FREEZE.md`)

The table above is the Phase 1 state. Changes approved at the gate and applied as separate commits:

| Row | Next.js | Wasp | FeltKit |
|---|---|---|---|
| TEAM-5 member removal | **D → A** (N3: `memberId` parsed from form data; N4: Remove button shown) | | |
| TEAM-2 members listed | | **D → A** (W4: e-mail from auth identity) | |
| ACC-1 change name | | **D → A** (W5) | |
| ACC-3 delete account | | **D → A** (W6: deleted account cannot sign in) | M (unchanged, not patched) |
| BUILD-1 | | **fail → pass** (W3: SMTP sender; local sink in the benchmark) | |
| Sign-up (TEAM-1) | | | **D → A** (F4, found pre-pilot): ~7% of browser sign-ups lost the session |

### Framework findings recorded during pre-pilot validation (FeltKit 0.6.3; not patched)

1. **Session-rotation race.** A `GET /api/session` that starts before a session rotation (creating, switching, joining a
   workspace) can return after it and re-set the ended session in the cookie; the next call is 401. Triggered by
   `createTenant()` right after `signUp()` (FeltKit's React auth layer re-reads the session on every change).
   Evidence: `data/phase2/feltkit-signup-race/`. Application code must sequence around it (F4).
2. **Member display names are a snapshot.** `ctx.tenancy.members()` returns the name at join time, not the current
   profile name; showing an author's current name needs app code. *First reported by the scratch implementation;
   observed in pilot trial pilot-a-feltkit-1 (2026-12-10): after a rename, `/api/session` and REST
   `/api/tenants/current/members` both returned the new name, while the entry, which shows the `members()` name
   first, showed the sign-up name. Evidence: `data/pilot/pilot-a-feltkit-1/diagnostic/`. This is inferred from the
   trial's rendering code; `members()` was not called in isolation.*
3. **Record ids are strings; no auto-increment.** An integer id needs `ctx.db.sequence()` and app code. *Reported by
   the scratch implementation; not independently re-verified.*
4. **No `lucide-react`** in the starter: the prompt's Megaphone icon requires adding a dependency (other two have it).
