# Agent-aid inventory

Arm A uses none of the aids below. Arm B installs exactly these, from public sources, pinned, by the commands
each framework documents. Nothing here was written for the benchmark. Installed on scratch copies of the
baselines (`/opt/bench/aids/<fw>`) on 2026-12-10 with Claude Code 2.1.341 and Node 26.15.0; file hashes below.
**Arm B has not been run.**

## What every arm has (part of the published packages, never removed)

| Framework | Docs/skills inside the installed packages | Notes |
|---|---|---|
| FeltKit 0.6.3 | `node_modules/@feltdb/feltkit/docs/` (~30 Markdown files), `node_modules/@feltdb/feltkit/skills/` (5 skills, not loaded by Claude Code unless installed), `node_modules/@appport/sdk/skills/` | Readable in Arm A by decision G5; reads are recorded (`framework_doc_access`). |
| Next.js 15.6.0-canary.59 | none (bundled docs start at Next.js 16.2) | |
| Wasp 0.21.1 | none in the app's packages | |

Claude Code 2.1.341 loads `CLAUDE.md`, and loads `AGENTS.md` as project instructions when the project has no
`CLAUDE.md` (default `agents_md_mode`; strings in the 2.1.341 binary). None of the three baselines has either file.

## Arm B, per framework

### FeltKit — `npx feltkit skills install`

Source: the scaffold's README, section "Using a coding agent" (commit e41fe8f): `npx feltkit skills install` "adds the
FeltKit skills to `.claude/skills/`". Version = the installed package (0.6.3); `feltkit skills check` passes.

| File | SHA-256 |
|---|---|
| .claude/skills/feltkit-agent/SKILL.md | 3ffa2ec7fc2407c6182344c8eea9863c23adb19ff0ba23ddb51257e1bf9fa550 |
| .claude/skills/feltkit-build/SKILL.md | cec332736caf51631969dc0faa27f6bf91e4166c51623bcc13452dd489332c54 |
| .claude/skills/feltkit-data/SKILL.md | e1feb9d1a3295ffbea99d4b90b1f2a625964819287ef9d8925baa192792b37bc |
| .claude/skills/feltkit-operations/SKILL.md | 9d1913ae943e75080945fdee1824d7dc16fb81883797cb94ab713bbcd06d4d43 |
| .claude/skills/feltkit-services/SKILL.md | 811ac6acdffbacfcaeb7c5402f52c0b57bca43745bafb4df32120a075f1d3478 |
| (+ one `.feltkit-skill.json` install marker per skill) | |

### Wasp — Claude Code plugin `wasp@wasp-agent-plugins` + `/wasp-plugin-init`

Source: https://wasp.sh/docs/wasp-ai/coding-agent-plugin. Repository `wasp-lang/wasp-agent-plugins` pinned at
**6708819f9d026f2b19c88f6612ded1592ebc82a7** (2026-10-16, "Update agent instructions for Wasp 0.26"); plugin
version 1.3.1.

1. `claude plugin marketplace add <clone at 6708819>` and `claude plugin install wasp@wasp-agent-plugins --scope project`
   → project `.claude/settings.json` `{"enabledPlugins":{"wasp@wasp-agent-plugins":true}}` (sha256 5bcb9789…74a858c1);
   the plugin (6 skills, a SessionStart hook that reminds to run init) in the user config dir `plugins/cache/wasp-agent-plugins/wasp/1.3.1/`.
2. `/wasp-plugin-init` is itself an agent skill. Its documented Claude Code steps are deterministic, so they are applied
   as written (no model call): copy `general-wasp-knowledge.md` to `.claude/wasp/`,
   append `# Wasp Knowledge … @.claude/wasp/general-wasp-knowledge.md` to `CLAUDE.md`, create `.claude/wasp/.wasp-plugin-initialized-v1.3.1`.

| File | SHA-256 |
|---|---|
| CLAUDE.md | d21637dadab854443e4fb5af9748914c3f7bcd7c7a2afe88b77ffa178b2f5f41 |
| .claude/wasp/general-wasp-knowledge.md (1,164 words) | a2de6d3047b292e51cea8222d58b7ed5b55fa413f92a5ab2338f5a13d2a8f25b |
| .claude/settings.json | 5bcb9789a520f8fc3941fe7892b3772da0df983e986a89736f875e5b74a858c1 |

Version note: the plugin targets Wasp 0.26; its knowledge file covers both the `main.wasp` DSL (< 0.24, used here) and
the newer formats. Recorded as a confound, not corrected.

### Next.js — `agents-md` codemod (the documented aid for Next.js ≤ 16.1)

Source: the Next.js "AI Coding Agents" guide (bundled in next@16.5.1, `dist/docs/app/guides/ai-agents.md`): "Next.js 16.1
and earlier do not include the bundled documentation. The legacy `agents-md` command downloads a version-matched copy to
`.next-docs/` and indexes it in `AGENTS.md`: `npx @next/codemod@canary agents-md`". Pinned: `@next/codemod@16.6.0-canary.11`,
run as `agents-md --version 15.6.0-canary.59 --output AGENTS.md` (the flags only answer its interactive prompts with the
auto-detected values).

| Result | Value |
|---|---|
| AGENTS.md (7.4 KB docs index) | 2e8e5d8ef22c8a10e70aca9a56ca5fe7af363a5f84e6b58b566a9dd0fa341989 |
| .next-docs/ | 374 files, 3.2 MB, Next.js 15.6.0-canary.59 docs; added to `.gitignore` by the codemod |

**Next.js Skills: included in Arm B (user decision 6, 2026-12-10), pinned.**

- Source: the official AI-agents guide (`docs/01-app/02-guides/ai-agents/index.mdx`) installs each one with
  `npx skills add vercel/next.js --skill <name>`. Their source is `skills/` in vercel/next.js.
- Pinned commit: `0abe585e39e339337811fd1197c9f1c9069238b8` (canary, 2026-12-10).
- Included: all seven user-facing skills.
  - next-dev-loop
  - next-performance
  - next-bundle-optimizer
  - next-cache-components-adoption
  - next-cache-components-optimizer
  - next-partial-prefetching-adoption
  - next-partial-prefetching-optimizer
- Excluded: the 24 skills in `.agents/skills/`. They are for contributors to the Next.js repository (create-pr,
  backport-pr, run-tests, …), not for Next.js users.
- Files: 19 files, 264 KB (including `.claude-plugin/plugin.json`). Per-file SHA-256 values are in
  `environment/nextjs-skills-0abe585e.sha256`; the SHA-256 of all files concatenated in sorted order is `a8190ad5…bf5d`.
  The copy is stored root-only in `/opt/bench/aids/nextjs-skills-0abe585e…`.
- Known mismatch (a confound, kept on purpose):
  - The guide says framework knowledge comes from the bundled docs, not from Skills.
  - Three skills state they require Next.js 16.3+: cache-components adoption and optimizer, partial-prefetching
    optimizer.
  - `next-dev-loop` relies on the Next.js 16 MCP server.
  - The baseline is 15.6.0-canary.59, so much of this aid may be inapplicable or misleading for it. It is included
    because the decision is "all official aids". Its effect is reported, not assumed.
- Install procedure for Arm B: not fixed yet. The plan is to put the seven skill directories where `npx skills add`
  puts them for Claude Code; that location has not been verified. The procedure must be fixed and recorded before any
  Arm B trial; no Arm B trial is authorized yet.

## Recording in trials

Every trial's telemetry lists `framework_doc_access`: each Read/Edit/Write path and each Bash/Grep/Glob command that
touched `node_modules/@feltdb/feltkit/{docs,skills,README}`, `node_modules/@appport/sdk/skills`, `node_modules/next/dist/docs`,
`.next-docs`, `node_modules/wasp`, `.claude/skills`, `.claude/plugins`, `AGENTS.md`, `CLAUDE.md`.
