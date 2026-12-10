"""Tests for parse_trial.py: repeated content blocks must not inflate usage.

    python3 -m unittest experiment/scripts/telemetry/test_parse_trial.py

Claude Code writes one transcript line per content block (text, thinking, each tool_use) and copies the
response's full `usage` onto every line. The reference parser summed usage per line. These fixtures reproduce
that structure and check that usage is counted once per response, main and subagent usage stay separate, tool
calls are counted once per tool_use id, and the totals agree with the CLI's own result summary.
"""
import json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(__file__))
import parse_trial  # noqa: E402

U1 = {"input_tokens": 10, "output_tokens": 200, "cache_read_input_tokens": 5000, "cache_creation_input_tokens": 1000,
      "cache_creation": {"ephemeral_5m_input_tokens": 1000, "ephemeral_1h_input_tokens": 0}}
U2 = {"input_tokens": 3, "output_tokens": 50, "cache_read_input_tokens": 6000, "cache_creation_input_tokens": 300,
      "cache_creation": {"ephemeral_5m_input_tokens": 300, "ephemeral_1h_input_tokens": 0}}
US = {"input_tokens": 7, "output_tokens": 30, "cache_read_input_tokens": 2000, "cache_creation_input_tokens": 400,
      "cache_creation": {"ephemeral_5m_input_tokens": 400, "ephemeral_1h_input_tokens": 0}}
MODEL = "claude-opus-5-5"


def line(msg_id, usage, block, ts):
    return {"type": "assistant", "timestamp": ts, "requestId": "req_" + msg_id,
            "message": {"id": msg_id, "model": MODEL, "usage": usage, "content": [block]}}


def write_jsonl(path, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")


class DuplicateBlocks(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        proj = os.path.join(self.dir, "claude-projects", "-app")
        sid = "11111111-2222-3333-4444-555555555555"
        # Response msg_A has 4 content blocks -> 4 lines, each carrying the same usage U1.
        main = [
            {"type": "user", "timestamp": "2026-12-10T00:00:00Z", "message": {"role": "user", "content": "go"}},
            line("msg_A", U1, {"type": "thinking", "thinking": ""}, "2026-12-10T00:00:01Z"),
            line("msg_A", U1, {"type": "text", "text": "Reading files"}, "2026-12-10T00:00:01Z"),
            line("msg_A", U1, {"type": "tool_use", "id": "tu_1", "name": "Read", "input": {"file_path": "/app/a.ts"}}, "2026-12-10T00:00:02Z"),
            line("msg_A", U1, {"type": "tool_use", "id": "tu_2", "name": "Bash", "input": {"command": "cat node_modules/@feltdb/feltkit/docs/AUTH.md"}}, "2026-12-10T00:00:02Z"),
            # Response msg_B has 2 blocks -> 2 lines with U2.
            line("msg_B", U2, {"type": "tool_use", "id": "tu_3", "name": "Edit", "input": {"file_path": "/app/a.ts"}}, "2026-12-10T00:00:05Z"),
            line("msg_B", U2, {"type": "text", "text": "done"}, "2026-12-10T00:00:06Z"),
        ]
        write_jsonl(os.path.join(proj, sid + ".jsonl"), main)
        # One subagent response msg_S with 3 lines.
        sub = [line("msg_S", US, {"type": "tool_use", "id": f"tu_s{i}", "name": "Grep", "input": {"pattern": "x"}}, "2026-12-10T00:00:03Z") for i in range(3)]
        write_jsonl(os.path.join(proj, sid, "subagents", "agent-1.jsonl"), sub)
        # CLI result summary, as Claude Code prints it at the end of stream.jsonl.
        tot = {k: U1[k] + U2[k] + US[k] for k in ("input_tokens", "output_tokens", "cache_read_input_tokens")}
        result = {"type": "result", "subtype": "success", "total_cost_usd": 0.0,
                  "modelUsage": {MODEL: {"inputTokens": tot["input_tokens"], "outputTokens": tot["output_tokens"],
                                         "cacheReadInputTokens": tot["cache_read_input_tokens"],
                                         "cacheCreationEphemeral5mInputTokens": 1000 + 300 + 400,
                                         "cacheCreationEphemeral1hInputTokens": 0}}}
        write_jsonl(os.path.join(self.dir, "stream.jsonl"), [result])
        json.dump({"trial_id": "fixture", "model": MODEL}, open(os.path.join(self.dir, "run.json"), "w"))
        self.r = parse_trial.analyze(self.dir, {"per_million_usd": {}})

    def test_usage_counted_once_per_response(self):
        main = self.r["tokens"]["main"]
        self.assertEqual(main["output"], 200 + 50)               # per-line summing would give 4*200 + 2*50 = 900
        self.assertEqual(main["cache_read"], 5000 + 6000)         # per-line: 4*5000 + 2*6000 = 32000
        self.assertEqual(main["cache_write_5m"], 1000 + 300)

    def test_requests_are_responses_not_lines(self):
        self.assertEqual(self.r["api_requests"], {"main": 2, "subagents": 1})
        self.assertEqual(self.r["transcript_lines_with_usage"], 6 + 3)

    def test_subagents_separate_and_included(self):
        self.assertEqual(self.r["tokens"]["subagents"]["output"], 30)
        self.assertEqual(self.r["tokens"]["combined"]["output"], 280)

    def test_tool_calls_once_per_id(self):
        self.assertEqual(self.r["tool_calls"]["main"], {"Bash": 1, "Edit": 1, "Read": 1})
        self.assertEqual(self.r["tool_calls"]["subagents_total"], 3)

    def test_matches_cli_summary(self):
        self.assertTrue(self.r["validation"]["match"], self.r["validation"].get("parsed_minus_reported"))

    def test_doc_access_and_model_check(self):
        self.assertEqual(len(self.r["framework_doc_access"]), 1)
        self.assertTrue(self.r["model_check"]["ok"])



class Contamination(unittest.TestCase):
    def t(self, commands, read=()):
        return {"file": "x.jsonl", "commands": commands, "files": {"read": set(read), "edited": set(), "written": set()}}

    def test_clean_trial(self):
        r = parse_trial.contamination([self.t([{"tool": "Bash", "text": "npm run build"}], ["/opt/bench/run/pilot-a-wasp-1/app/main.wasp"])])
        self.assertTrue(r["clean"])

    def test_web_and_repo_access_flagged(self):
        r = parse_trial.contamination([
            self.t([{"tool": "WebFetch", "text": "https://wasp.sh/docs prompt"}]),
            self.t([{"tool": "Bash", "text": "git clone https://github.com/rkendel1/token-compare-nextjs-wasp-feltkit"}],
                   ["/opt/bench/scratch/nextjs/app/page.tsx"]),
        ])
        self.assertFalse(r["clean"])
        self.assertEqual(len(r["web_tool_calls"]), 1)
        self.assertEqual(len(r["pattern_hits"]), 2)


if __name__ == "__main__":
    unittest.main()
