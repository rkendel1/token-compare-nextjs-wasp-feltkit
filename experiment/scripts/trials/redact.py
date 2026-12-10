#!/usr/bin/env python3
"""Replace the benchmark API key, wherever it appears in a trial's output files, before they are committed.

    BENCH_API_KEY=... redact.py <out_dir>   -> JSON {files_redacted: [...], occurrences: n}

Agents run with ANTHROPIC_API_KEY in their environment and could print it (e.g. `env`). Only that exact value
is replaced (with "[REDACTED_BENCH_API_KEY]"); nothing else is altered. The unredacted copy stays outside
the repository (root-only). The key itself is never printed.
"""
import json, os, sys

key = os.environ.get("BENCH_API_KEY", "").encode()
if len(key) < 20:
    sys.exit("BENCH_API_KEY missing")
out = sys.argv[1]
hits, n = [], 0
for d, _, files in os.walk(out):
    for f in files:
        p = os.path.join(d, f)
        b = open(p, "rb").read()
        c = b.count(key)
        if c:
            open(p, "wb").write(b.replace(key, b"[REDACTED_BENCH_API_KEY]"))
            hits.append(os.path.relpath(p, out)); n += c
print(json.dumps({"files_redacted": hits, "occurrences": n}))
