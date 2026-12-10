"""Size of a baseline app by one fixed rule (Phase 1 summary; the full per-file classifier is Phase 2 work).

Included: git-tracked text files. Excluded: lockfiles, migrations, public/, binary/image/font files.
Counts: files, non-blank lines, cl100k_base tokens (continuity with the reference; not Claude's tokenizer).
Usage: python3 baseline_size.py <app_dir>...   -> one JSON object per app
"""
import json, subprocess, sys
import tiktoken

ENC = tiktoken.get_encoding("cl100k_base")
LOCKS = {"package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb"}
BINARY = (".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".woff", ".woff2", ".ttf", ".otf", ".svg", ".pdf")

def excluded(path):
    parts = path.split("/")
    return (parts[-1] in LOCKS or path.lower().endswith(BINARY) or parts[0] == "public"
            or "migrations" in parts or parts[0] == "drizzle" or "/migrations/" in path)

for app in sys.argv[1:]:
    head = subprocess.run(["git", "-C", app, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    files = subprocess.run(["git", "-C", app, "ls-files"], capture_output=True, text=True).stdout.split("\n")
    out = {"app": app, "commit": head, "files": 0, "nonblank_lines": 0, "cl100k_tokens": 0, "excluded_files": 0}
    for f in filter(None, files):
        if excluded(f):
            out["excluded_files"] += 1
            continue
        try:
            text = open(f"{app}/{f}", encoding="utf-8").read()
        except (UnicodeDecodeError, FileNotFoundError):
            out["excluded_files"] += 1
            continue
        out["files"] += 1
        out["nonblank_lines"] += sum(1 for l in text.splitlines() if l.strip())
        out["cl100k_tokens"] += len(ENC.encode(text, disallowed_special=()))
    print(json.dumps(out))
