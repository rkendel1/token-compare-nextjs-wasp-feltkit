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
