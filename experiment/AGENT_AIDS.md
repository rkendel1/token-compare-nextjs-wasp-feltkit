# Agent-aid inventory (Arm B) — DRAFT, Phase 1

Status: draft. Install commands below come from each project's own docs (sources listed). **None has been installed or run yet.** Each is to be installed into a scratch copy and recorded (files written, versions/commits) before the Phase 1 gate. Nothing here is invented for the benchmark.

## What each framework publishes

| Framework | Published aid | Install (per official docs) | Pinning | Verified locally |
|---|---|---|---|---|
| FeltKit 0.6.3 | Claude skills **shipped inside the npm package** `@feltdb/feltkit/skills/` (feltkit-agent, feltkit-build, feltkit-data, feltkit-operations, feltkit-services; `.claude-plugin/` manifest) | `npx feltkit skills install` → copies to `<project>/.claude/skills` (`dist/cli/skills.js`) | Versioned with the package (0.6.3) | Files present in `node_modules` (listed); install not yet run |
| FeltKit 0.6.3 (transitive) | `@appport/sdk/skills/appport` skill | Not installed by any documented FeltKit command found so far | Package version | Files present |
| Wasp 0.21.1 | `wasp-lang/wasp-agent-plugins` Claude Code plugin (skills: wasp-plugin-init, wasp-plugin-help, add-feature, expert-advice — count varies by directory) | `claude plugin marketplace add wasp-lang/wasp-agent-plugins` then `claude plugin install wasp@wasp-agent-plugins --scope project`, then `/wasp-plugin-init` (writes Wasp knowledge into CLAUDE.md/AGENTS.md) | Git repo, **not version-matched to the Wasp CLI**: pin a commit | Not yet |
| Next.js (reference pins `15.6.0-canary.59`) | Bundled docs + managed `AGENTS.md` (**Next 16.2+/16.3+ only**); legacy `agents-md` codemod for ≤16.1 (downloads version-matched docs to `.next-docs/`); Skills via `npx skills add vercel/next.js` | depends on decision below | Codemod: version-matched; skills: repo commit | Not yet |

## Asymmetries the gate must decide (not decided here)

1. **Docs already in the dependency tree (affects Arm A).** FeltKit's npm package ships ~30 Markdown docs (`node_modules/@feltdb/feltkit/docs/`: AUTH.md, COMPONENTS.md, …) and the skills directory. Next 15.6 canary ships none (`node_modules/next` has only README/license). Wasp's CLI package ships none. An Arm A agent can read `node_modules` like any dependency source. Options: (a) leave readable and record as a property of the framework's package; (b) hide them in Arm A (deviates from "published package as is"). Recommendation: (a), recorded as a confound, plus telemetry of whether those files were read.
2. **Next.js version vs. its aids.** The reference app pins a 15.6 canary, which predates the bundled-docs/AGENTS.md mechanism. Using the official aid for ≤16.1 means the `agents-md` codemod; upgrading Next to get the newer aid would change the baseline (not allowed silently). Recommendation: codemod + skills on the pinned version, recorded.
3. **Wasp plugin is not version-matched** to Wasp 0.21.1 → pin the plugin repo commit at install time.

## Sources

- Wasp: https://wasp.sh/docs/wasp-ai/coding-agent-plugin ; https://wasp.sh/blog/2025/12/23/wasp-claude-code-plugin (older repo name `wasp-lang/claude-plugins`)
- Next.js: https://nextjs.org/docs/app/guides/ai-agents ; https://nextjs.org/blog/next-16-2-ai ; https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals
- FeltKit: package contents of `@feltdb/feltkit@0.6.3` (`skills/`, `docs/`, `dist/cli/skills.js`)
