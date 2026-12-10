# Feature prompt — Team Announcements (PROPOSED, frozen at gate approval)

Source: the reference experiment's prompt, `code-generation-test.md` (commit ff937f4), copied verbatim.
The trial prompt file is `trials/prompt.txt`, byte-identical to the block below; SHA-256 `4f5493dec1de55bf6dd5cd345a97ff6dadee796f8f8eea3c0c1f59a9207c8190`, recorded in
every trial's `run.json` (`prompt_sha256`).

```
Add a Team Announcements feature to this app.

1. DATA MODEL: Create an Announcement entity/table with these fields:
   - id: auto-increment integer primary key
   - teamId: foreign key to Team (required)
   - userId: foreign key to User (the author, required)
   - title: string, required
   - content: text, required
   - createdAt: timestamp, defaults to now

2. BACKEND: Create two operations:
   - getAnnouncements: fetch all announcements for the current user's team, ordered by createdAt descending, include the author's name. Requires auth.
   - createAnnouncement: accepts { title: string, content: string }, creates announcement for the user's team, logs activity with action "CREATE_ANNOUNCEMENT". Requires auth.

3. FRONTEND: Create a new dashboard page at /dashboard/announcements that:
   - Lists announcements in Card components showing title, content, author name, and relative time
   - Has a form at the top to post a new announcement (title input, content textarea, submit button)
   - Shows loading and empty states
   - Uses the existing dashboard layout, styling, and component patterns

4. NAVIGATION: Add "Announcements" to the dashboard sidebar nav using the Megaphone icon from lucide-react, between "Team" and "General".

5. ACTIVITY: Add CREATE_ANNOUNCEMENT as a new logged activity type.

Follow the existing patterns in the codebase for all of the above.
```

## Fit with each baseline (facts, for the gate)

| Prompt element | Next.js | Wasp | FeltKit |
|---|---|---|---|
| "auto-increment integer primary key", "foreign key" | Postgres/Drizzle: native | Postgres/Prisma: native | FeltDB documents have framework IDs; tenancy replaces a Team table. The agent must interpret. |
| "Team", "User" entities | tables exist | entities exist | no Team/User tables (framework tenancy/accounts) |
| "Card components" | `components/ui/card.tsx` (shadcn) | same | none (plain CSS) |
| "Megaphone icon from lucide-react" | installed (0.511) | installed (0.575) | **not installed**: agent must add a dependency |
| `/dashboard/*` page, nav "between Team and General" | yes | yes | yes (`src/App.tsx:155-158`) |
| Activity type list | `ActivityType` enum | activity types in code | `CLIENT_EVENTS` enum (`feltkit/activity.ts`) |

The prompt is relational-database-shaped and component-library-shaped, as in the reference. Keeping it verbatim
preserves comparability with the published experiment and is unfavourable to FeltKit on the first and fourth
rows; that is a property of the reference task, recorded rather than removed. Gate decision G6 covers the
`lucide-react` row.

## Acceptance

`ACCEPTANCE_CRITERIA.md` → ANN-1..7, ANN-SEC-1..4 (SHARED_SPEC §8). Field-level requirements are judged by
behavior (ANN-1: an announcement belongs to one team and one author, has title, content, creation time), not by
literal column types, so a FeltKit implementation is not failed for using framework IDs.
