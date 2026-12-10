#!/usr/bin/env python3
"""After a trial: summarize credential-isolation evidence. Runs as root; never prints the key.

    BENCH_API_KEY=... check_isolation.py <out_dir> <trial_home>   -> JSON on stdout; exit 1 if the key leaked

Evidence combined:
  - key_sampler.json: scans of every agent-user process's environ/cmdline during the run;
  - a byte search for the real key in every file of out_dir (stream, transcripts) and the trial HOME;
  - cred_proxy.log: number of API requests the proxy authenticated (shows the key was used only there).
"""
import json, os, sys

key = os.environ.get("BENCH_API_KEY", "").encode()
if len(key) < 20:
    sys.exit("BENCH_API_KEY missing")
out, home = sys.argv[1], sys.argv[2]
hits = []
for root in (out, home):
    for d, _, fs in os.walk(root):
        for f in fs:
            p = os.path.join(d, f)
            try:
                if key in open(p, "rb").read():
                    hits.append(os.path.relpath(p, root))
            except OSError:
                pass
try:
    sampler = json.load(open(os.path.join(out, "key_sampler.json")))
except (OSError, ValueError):
    sampler = {"error": "no sampler summary"}
log = os.path.join(out, "cred_proxy.log")
lines = open(log).read().splitlines() if os.path.exists(log) else []
res = {"method": "root credential proxy; agent holds a placeholder key",
       "proxy_api_requests": sum(" API " in l for l in lines),
       "proxy_tunnels": sum(" TUNNEL " in l for l in lines),
       "proxy_errors": sum(" ERROR " in l for l in lines),
       "sampler": sampler, "key_in_files": len(hits), "key_in_files_paths": hits[:10]}
res["ok"] = (res["key_in_files"] == 0 and sampler.get("hits") == 0 and sampler.get("scans", 0) > 0)
print(json.dumps(res))
sys.exit(0 if res["ok"] else 1)
