#!/usr/bin/env python3
"""Corrected Claude Code transcript parser for the benchmark.

    python3 parse_trial.py <trial_out_dir> [--json] [--prices prices.json]

<trial_out_dir> is what scripts/trials/run_trial.sh writes:
    stream.jsonl                       the headless stream; its last `result` event is Claude Code's own summary
    claude-projects/<proj>/<sid>.jsonl the main transcript
    claude-projects/<proj>/<sid>/subagents/*.jsonl  one transcript per subagent
    run.json                           start/end/exit status/config

Corrections relative to the reference measure_code_generation.py (see reports/00-INSPECTION_REPORT.md §1b):
  * Claude Code writes one JSONL line per content block and repeats the response's `usage` on each.
    Usage is counted ONCE per API response, keyed by message.id (falling back to requestId).
  * "API requests" = unique responses, not transcript lines.
  * Cache creation is split by tier (5m / 1h) from the transcript's own fields.
  * Subagent usage is parsed from its own transcripts and always included in totals, reported separately.
  * Tool calls are counted once per tool_use id.
  * Cache reads are reported as context re-reads, never as work; `output` is the only "generated" category.
  * The result is checked against Claude Code's own summary (`result.modelUsage`); a mismatch is reported, not hidden.
"""
import argparse, collections, glob, json, os, sys

CATS = ("input", "output", "cache_read", "cache_write_5m", "cache_write_1h")

# Paths that are framework documentation or agent aids (bundled in packages or installed for Arm B).
# A Read/Edit/Write path or a Bash/Grep/Glob command mentioning one counts as an access.
# Possible contamination: the experiment repository and the bench repositories are public. Any web tool use, and
# any command or path mentioning these, is listed (and must be reviewed) for every trial.
CONTAMINATION_PATTERNS = ("github.com", "githubusercontent", "token-compare", "bench-app", "rkendel1", "/opt/bench/apps", "/opt/bench/scratch", "/opt/bench/aids", "/opt/bench/logs", "/opt/bench/scaffold",
                          "wasp.sh/blog", "feature.test", "acceptance/")

DOC_PATTERNS = (
    "node_modules/@feltdb/feltkit/docs", "node_modules/@feltdb/feltkit/skills", "node_modules/@feltdb/feltkit/README",
    "node_modules/@appport/sdk/skills", "node_modules/next/dist/docs", ".next-docs", "node_modules/wasp",
    ".claude/skills", ".claude/plugins", ".agents/skills", "AGENTS.md", "CLAUDE.md",
)


def _usage_cats(u):
    cc = u.get("cache_creation") or {}
    w5 = cc.get("ephemeral_5m_input_tokens")
    w1 = cc.get("ephemeral_1h_input_tokens")
    total_w = u.get("cache_creation_input_tokens", 0) or 0
    if w5 is None and w1 is None:  # older transcripts without the tier split: attribute to 5m, flag it
        w5, w1 = total_w, 0
    return {
        "input": u.get("input_tokens", 0) or 0,
        "output": u.get("output_tokens", 0) or 0,
        "cache_read": u.get("cache_read_input_tokens", 0) or 0,
        "cache_write_5m": w5 or 0,
        "cache_write_1h": w1 or 0,
    }


def parse_transcript(path):
    responses = collections.OrderedDict()   # key -> {model, usage cats, lines}
    tool_uses = {}                          # tool_use id -> (name, input)
    first_ts = last_ts = None
    lines = 0
    for raw in open(path):
        raw = raw.strip()
        if not raw:
            continue
        d = json.loads(raw)
        ts = d.get("timestamp")
        if ts:
            first_ts = first_ts or ts
            last_ts = ts
        if d.get("type") != "assistant":
            continue
        m = d.get("message") or {}
        if "usage" not in m:
            continue
        lines += 1
        key = m.get("id") or d.get("requestId") or f"line{lines}"
        cats = _usage_cats(m["usage"])
        if key in responses:
            if responses[key]["usage"] != cats:
                # Not observed so far. If a response's usage is ever rewritten, the last record is the final one;
                # the conflict is still counted and reported.
                responses[key]["usage_conflict"] = True
                responses[key]["usage"] = cats
            responses[key]["lines"] += 1
        else:
            responses[key] = {"model": m.get("model", "unknown"), "usage": cats, "lines": 1}
        for b in m.get("content") or []:
            if isinstance(b, dict) and b.get("type") == "tool_use":
                tool_uses[b.get("id") or f"{key}:{len(tool_uses)}"] = (b.get("name", "unknown"), b.get("input") or {})
    totals = dict.fromkeys(CATS, 0)
    by_model = collections.defaultdict(lambda: dict.fromkeys(CATS, 0))
    for r in responses.values():
        for c in CATS:
            totals[c] += r["usage"][c]
            by_model[r["model"]][c] += r["usage"][c]
    tools = collections.Counter(n for n, _ in tool_uses.values())
    files = {"read": set(), "edited": set(), "written": set()}
    for name, inp in tool_uses.values():
        fp = inp.get("file_path") or inp.get("notebook_path")
        if not fp:
            continue
        if name == "Read":
            files["read"].add(fp)
        elif name in ("Edit", "MultiEdit", "NotebookEdit"):
            files["edited"].add(fp)
        elif name == "Write":
            files["written"].add(fp)
    # Shell/search activity, so documentation read with cat/grep/ls is visible too (not only the Read tool).
    commands = []
    for name, inp in tool_uses.values():
        if name == "Bash" and inp.get("command"):
            commands.append({"tool": "Bash", "text": inp["command"]})
        elif name in ("Grep", "Glob"):
            commands.append({"tool": name, "text": " ".join(str(inp.get(k, "")) for k in ("pattern", "path", "glob") if inp.get(k))})
        elif name in ("WebFetch", "WebSearch"):
            commands.append({"tool": name, "text": " ".join(str(inp.get(k, "")) for k in ("url", "query", "prompt") if inp.get(k))})
    return {
        "file": path,
        "commands": commands,
        "transcript_lines_with_usage": lines,
        "api_requests": len(responses),
        "usage_conflicts": sum(1 for r in responses.values() if r.get("usage_conflict")),
        "tokens": totals,
        "tokens_by_model": {k: dict(v) for k, v in by_model.items()},
        "models": sorted({r["model"] for r in responses.values()}),
        "tool_calls": dict(sorted(tools.items())),
        "tool_calls_total": sum(tools.values()),
        "files": {k: sorted(v) for k, v in files.items()},
        "first_ts": first_ts,
        "last_ts": last_ts,
    }


def cost(tokens_by_model, prices):
    total, unknown = 0.0, []
    for model, t in tokens_by_model.items():
        p = prices.get(model)
        if p is None:
            unknown.append(model)
            continue
        total += (t["input"] * p["input"] + t["output"] * p["output"] + t["cache_read"] * p["cache_read"]
                  + t["cache_write_5m"] * p["cache_write_5m"] + t["cache_write_1h"] * p["cache_write_1h"]) / 1e6
    return total, unknown


def result_event(stream_path):
    res = None
    if os.path.exists(stream_path):
        for raw in open(stream_path):
            try:
                d = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if d.get("type") == "result":
                res = d  # the last one wins
    return res


def analyze(out_dir, prices):
    mains = [p for p in glob.glob(os.path.join(out_dir, "claude-projects", "*", "*.jsonl"))]
    if len(mains) != 1:
        raise SystemExit(f"expected exactly one main transcript in {out_dir}, found {len(mains)}: {mains}")
    main = parse_transcript(mains[0])
    sid = os.path.splitext(os.path.basename(mains[0]))[0]
    sub_paths = sorted(glob.glob(os.path.join(os.path.dirname(mains[0]), sid, "subagents", "*.jsonl")))
    subs = [parse_transcript(p) for p in sub_paths]
    for s, p in zip(subs, sub_paths):
        meta = p[:-len(".jsonl")] + ".meta.json"
        s["meta"] = json.load(open(meta)) if os.path.exists(meta) else None

    combined = dict.fromkeys(CATS, 0)
    combined_by_model = collections.defaultdict(lambda: dict.fromkeys(CATS, 0))
    for t in [main] + subs:
        for c in CATS:
            combined[c] += t["tokens"][c]
        for model, mt in t["tokens_by_model"].items():
            for c in CATS:
                combined_by_model[model][c] += mt[c]
    combined_by_model = {k: dict(v) for k, v in combined_by_model.items()}
    computed_cost, unknown = cost(combined_by_model, prices)

    res = result_event(os.path.join(out_dir, "stream.jsonl"))
    validation = {"available": res is not None}
    if res:
        mu = res.get("modelUsage") or {}
        reported = dict.fromkeys(CATS, 0)
        for v in mu.values():
            reported["input"] += v.get("inputTokens", 0)
            reported["output"] += v.get("outputTokens", 0)
            reported["cache_read"] += v.get("cacheReadInputTokens", 0)
            reported["cache_write_5m"] += v.get("cacheCreationEphemeral5mInputTokens", 0)
            reported["cache_write_1h"] += v.get("cacheCreationEphemeral1hInputTokens", 0)
        validation.update({
            "claude_code_reported_tokens": reported,
            "claude_code_reported_cost_usd": res.get("total_cost_usd"),
            "claude_code_reported_models": sorted(mu.keys()),
            "parsed_minus_reported": {c: combined[c] - reported[c] for c in CATS},
            "match": all(combined[c] == reported[c] for c in CATS),
            "num_turns": res.get("num_turns"),
            "duration_ms": res.get("duration_ms"),
            "duration_api_ms": res.get("duration_api_ms"),
            "subtype": res.get("subtype"),
            "is_error": res.get("is_error"),
            "subagents_spawned": (res.get("subagent_stats") or {}).get("spawned"),
        })
    run = json.load(open(os.path.join(out_dir, "run.json"))) if os.path.exists(os.path.join(out_dir, "run.json")) else {}
    all_tools = collections.Counter(main["tool_calls"])
    sub_tools = collections.Counter()
    for s in subs:
        sub_tools.update(s["tool_calls"])
    return {
        "schema": "bench.trial-telemetry/1",
        "run": run,
        "api_requests": {"main": main["api_requests"], "subagents": sum(s["api_requests"] for s in subs)},
        "transcript_lines_with_usage": main["transcript_lines_with_usage"] + sum(s["transcript_lines_with_usage"] for s in subs),
        "tokens": {
            "main": main["tokens"],
            "subagents": {c: sum(s["tokens"][c] for s in subs) for c in CATS},
            "combined": combined,
            "combined_total": sum(combined.values()),
            "generated_output": combined["output"],
            "context_reread_cache_read": combined["cache_read"],
            "new_context_written_to_cache": combined["cache_write_5m"] + combined["cache_write_1h"],
            "uncached_input": combined["input"],
        },
        "tokens_by_model": combined_by_model,
        "models_seen": sorted(combined_by_model),
        "cost_usd": {"computed_from_price_table": round(computed_cost, 6), "unpriced_models": unknown,
                     "claude_code_reported": validation.get("claude_code_reported_cost_usd")},
        "tool_calls": {"main": dict(sorted(all_tools.items())), "main_total": sum(all_tools.values()),
                       "subagents": dict(sorted(sub_tools.items())), "subagents_total": sum(sub_tools.values())},
        "files": main["files"] | {"counts": {k: len(v) for k, v in main["files"].items()}},
        "subagents": [{"file": os.path.basename(s["file"]), "models": s["models"], "api_requests": s["api_requests"],
                       "tokens": s["tokens"], "tool_calls": s["tool_calls"],
                       "agent_type": (s.get("meta") or {}).get("agentType")} for s in subs],
        "usage_conflicts": main["usage_conflicts"] + sum(s["usage_conflicts"] for s in subs),
        "files_all_agents": {k: sorted(set().union(*[set(t["files"][k]) for t in [main] + subs])) for k in ("read", "edited", "written")},
        "commands": [dict(c, agent="main") for c in main["commands"]]
                    + [dict(c, agent=os.path.basename(t["file"])) for t in subs for c in t["commands"]],
        "framework_doc_access": doc_access([main] + subs),
        "contamination_check": contamination([main] + subs),
        "model_check": {"pinned": run.get("model"), "seen": sorted(combined_by_model),
                        "ok": bool(run.get("model")) and sorted(combined_by_model) == [run.get("model")]},
        "validation": validation,
    }


def contamination(transcripts):
    """Web tool calls, and commands/paths mentioning the public experiment or bench repositories, for review."""
    web, hits = [], []
    for t in transcripts:
        agent = "main" if t is transcripts[0] else os.path.basename(t["file"])
        for c in t["commands"]:
            if c["tool"] in ("WebFetch", "WebSearch"):
                web.append({"agent": agent, "tool": c["tool"], "target": c["text"][:300]})
            if any(p in c["text"] for p in CONTAMINATION_PATTERNS):
                hits.append({"agent": agent, "via": c["tool"], "target": c["text"][:300]})
        for kind in ("read", "edited", "written"):
            for f in t["files"][kind]:
                if any(p in f for p in CONTAMINATION_PATTERNS[2:]):
                    hits.append({"agent": agent, "via": kind, "target": f})
    return {"web_tool_calls": web, "pattern_hits": hits, "clean": not web and not hits}


def doc_access(transcripts):
    """Every file operation or command that touched framework documentation / agent-aid paths."""
    hits = []
    for t in transcripts:
        agent = "main" if t is transcripts[0] else os.path.basename(t["file"])
        for kind in ("read", "edited", "written"):
            for f in t["files"][kind]:
                if any(p in f for p in DOC_PATTERNS):
                    hits.append({"agent": agent, "via": kind, "target": f})
        for c in t["commands"]:
            if any(p in c["text"] for p in DOC_PATTERNS):
                hits.append({"agent": agent, "via": c["tool"], "target": c["text"][:300]})
    return hits


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out_dir")
    ap.add_argument("--prices", default=os.path.join(os.path.dirname(__file__), "prices.json"))
    a = ap.parse_args()
    prices = json.load(open(a.prices))["per_million_usd"] if os.path.exists(a.prices) else {}
    r = analyze(a.out_dir, prices)
    json.dump(r, sys.stdout, indent=2)
    print()
    if r["validation"].get("available") and not r["validation"]["match"]:
        print("VALIDATION MISMATCH: parsed totals differ from Claude Code's own summary", file=sys.stderr)
        sys.exit(1)
