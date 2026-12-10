#!/usr/bin/env python3
"""Phase 0 check: does a Claude Code JSONL transcript repeat one API response's `usage`
on several lines (one line per content block)? If so, summing usage per line, as the
reference measure_code_generation.py does, over-counts tokens and "API turns".

Usage: python3 check_jsonl_usage_duplication.py <transcript.jsonl>
Prints counts only; never prints message content.
"""
import json, sys, collections

by_id = collections.defaultdict(list)
lines_with_usage = 0
for raw in open(sys.argv[1]):
    d = json.loads(raw)
    if d.get("type") != "assistant":
        continue
    m = d.get("message", {})
    if "usage" not in m:
        continue
    lines_with_usage += 1
    by_id[m.get("id")].append(json.dumps(m["usage"], sort_keys=True))

multi = {k: v for k, v in by_id.items() if len(v) > 1}
identical = sum(1 for v in multi.values() if len(set(v)) == 1)
def total(usages):
    return sum(u.get("input_tokens", 0) + u.get("output_tokens", 0)
               + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0)
               for u in usages)
per_line = total(json.loads(u) for v in by_id.values() for u in v)
per_msg = total(json.loads(v[0]) for v in by_id.values())
print(f"assistant lines carrying usage : {lines_with_usage}")
print(f"unique API responses (message.id): {len(by_id)}")
print(f"responses spanning >1 line      : {len(multi)} (identical usage on all lines: {identical})")
print(f"tokens summed per line          : {per_line:,}")
print(f"tokens summed per message.id    : {per_msg:,}")
print(f"over-count factor               : {per_line / per_msg:.2f}x" if per_msg else "n/a")
