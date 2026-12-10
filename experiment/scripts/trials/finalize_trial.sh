#!/usr/bin/env bash
# Freeze what a trial produced, before any verification. Runs as root after run_trial.sh.
#
#   finalize_trial.sh <trial_id> <out_dir>
#
#   - records the agent's own commits (if any) and the working-tree status it left;
#   - commits EVERYTHING the agent left (tracked and untracked, .gitignore respected) as one pipeline
#     commit "trial-final", so the scored artifact is an immutable commit; ignored files are listed
#     (env files are compared with the prepared ones and reported, never committed);
#   - saves a git bundle of the full history (baseline + agent commits + trial-final) and diff statistics.
# Nothing here changes application content.
set -euo pipefail
ID=$1; OUT=$(realpath "$2")
ROOT=/opt/bench/run/$ID; APP=$ROOT/app
G=(git -c safe.directory='*' -C "$APP")
BASE=$(python3 -c "import json;print(json.load(open('$ROOT/prepare.json'))['commit'])")

"${G[@]}" log --format='%H%x09%an%x09%aI%x09%s' "$BASE"..HEAD > "$OUT/agent_commits.tsv"
"${G[@]}" status --porcelain=v1 > "$OUT/agent_left_status.txt"
"${G[@]}" status --porcelain=v1 --ignored | grep '^!!' | grep -v -E '^!! (node_modules|\.next|\.wasp|\.feltkit|dist)/' > "$OUT/ignored_left.txt" || true
# Env files (ignored, never committed): report which keys the agent added, removed or changed.
python3 - "$ROOT" "$APP" > "$OUT/env_changes.json" <<'PY'
import json, os, sys
root, app = sys.argv[1:]
def kv(p):
    d = {}
    if os.path.exists(p):
        for l in open(p):
            if "=" in l and not l.lstrip().startswith("#"):
                k, v = l.rstrip("\n").split("=", 1); d[k.strip()] = v
    return d
res = {}
for name in (".env", ".env.server", ".env.client", ".env.local"):
    before, after = kv(f"{root}/prepared{name}"), kv(f"{app}/{name}")
    if before or after:
        res[name] = {"added": sorted(set(after) - set(before)), "removed": sorted(set(before) - set(after)),
                     "changed": sorted(k for k in before if k in after and before[k] != after[k])}
json.dump(res, sys.stdout, indent=1)
PY
"${G[@]}" add -A
"${G[@]}" -c user.name=bench-pipeline -c user.email=pipeline@bench.invalid commit -q --allow-empty \
  -m "trial-final: state left by trial $ID (pipeline commit, no content changes)"
FINAL=$("${G[@]}" rev-parse HEAD)
"${G[@]}" bundle create "$OUT/app.bundle" main >/dev/null 2>&1
"${G[@]}" diff --numstat "$BASE" "$FINAL" > "$OUT/diff_numstat.tsv"
"${G[@]}" diff --name-status "$BASE" "$FINAL" > "$OUT/diff_name_status.tsv"
"${G[@]}" diff "$BASE" "$FINAL" > "$OUT/diff.patch"
python3 - "$OUT" "$BASE" "$FINAL" <<'EOF'
import json, sys
out, base, final = sys.argv[1:]
LOCK = ("package-lock.json", "pnpm-lock.yaml", "yarn.lock")
rows = []
for line in open(f"{out}/diff_numstat.tsv"):
    a, d, path = line.rstrip("\n").split("\t", 2)
    rows.append((path, None if a == "-" else int(a), None if d == "-" else int(d)))
code = [r for r in rows if not r[0].endswith(LOCK)]
status = [l.split("\t") for l in open(f"{out}/diff_name_status.tsv") if l.strip()]
agent_commits = [l for l in open(f"{out}/agent_commits.tsv") if l.strip()]
json.dump({
    "base_commit": base, "final_commit": final,
    "agent_commits": len(agent_commits),   # logged before the pipeline's trial-final commit
    "agent_left_uncommitted_entries": sum(1 for l in open(f"{out}/agent_left_status.txt") if l.strip()),
    "files_changed": len(rows), "files_changed_excl_lockfiles": len(code),
    "files_added": sum(1 for s in status if s[0].startswith("A")),
    "files_modified": sum(1 for s in status if s[0].startswith("M")),
    "files_deleted": sum(1 for s in status if s[0].startswith("D")),
    "lines_added_excl_lockfiles": sum(r[1] or 0 for r in code),
    "lines_deleted_excl_lockfiles": sum(r[2] or 0 for r in code),
    "lockfile_changed": any(r[0].endswith(LOCK) for r in rows),
    "binary_files": [r[0] for r in rows if r[1] is None],
}, open(f"{out}/diff_summary.json", "w"), indent=1)
EOF
echo "finalized $ID final=$FINAL"
