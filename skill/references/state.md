# The state file

`.dstack/state.json` at the lane root. Intake creates it; every stage reads and writes it. Nothing about where a change is lives in memory.

Read this when you are writing the file. Routing a stage does not need the field shape, only the vocabulary, which is in `SKILL.md`.

    {
      "pr": 1265,
      "head": "<full sha the evidence is about>",
      "plan_file": "docs/superpowers/plans/2026-09-12-fs58.md",
      "runner_available": false,
      "stages": {
        "intake":  { "state": "done", "at": "<iso>", "artifact": ".dstack/work-order.json" },
        "plan":    { "state": "done", "at": "<iso>", "codex_review": "APPROVED", "owner_yes": "<iso>", "tier": "deep", "model": "<id>" },
        "build":   { "state": "done", "at": "<iso>", "by": "codex", "fix_rounds": 1, "tier": "standard", "model": "<id>" },
        "prove":   { "state": "done", "at": "<iso>", "head": "<full sha>", "guarantees": 6, "seen_to_fail": 6, "tool": "scripts/ci/mutate.cjs" },
        "gate":    { "rules": "2026-12-21", "state": "pass", "at": "<iso>", "head": "<full sha>", "round": 2, "majors": 0, "distinct": 2, "unread": 0, "runner": "review-loop3.sh", "concurrency": 1, "tier": "max", "model": "<id>", "merge_checks": [{ "lane_head": "<full sha gated before the merge>", "main": "<full origin/main sha merged>", "merge_head": "<full sha after the merge>", "at": "<iso>", "see_it": "carry", "result": "pass" }], "batch": { "state": "gated", "after_round": 1, "minors": ["<finding id>"], "see_it_defects": ["<id>"], "commit": "<full sha>", "round": 2, "owner_yes": [] } },
        "see":     { "state": "pass", "head": "<full sha after the merge>", "flows": 1, "passed": 1, "failed": 0, "failed_flows": [], "carried_from": { "head": "<full sha See it ran on>", "merge_check": "<merge_head of that entry>" }, "filed_minors": [] },
        "ship":    { "state": "pending" },
        "watch":   { "state": "not_built", "note": "deploy is unwatched; treat as unknown" },
        "retro":   { "state": "not_built", "note": "counted by hand from review-loop.log" }
      }
    }

## The rules on it

- Allowed `state` values: `pending`, `done`, `pass`, `block`, `fail`, `skipped`, `not_applicable`, `not_built`, `unknown`, `stale`.
  `fail` is See it's own: the flows ran and at least one failed; Ship accepts it only as stages.md "What Ship accepts" says.
- A `skipped` entry carries `"owner_yes": "<iso>"` or it is invalid.
- Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again. A merge of main that `merge-check.cjs` marked `check` sets Prove and Gate to `stale` until Prove and the merge check pass, and sets See it to `stale` only on `SEE_IT: rerun` or `SEE_IT: recheck`.
- `codex_review` on the plan entry is `APPROVED` or `skipped`. The plan itself is `done` only with `owner_yes`.
- A routed stage records the `tier` it ran at and the `model` it ran on. A stage that ran unrouted records the tier and why, so a default is never mistaken for a measurement.
- Gate records `majors` and, when Triage compared the round to the previous one, `distinct` and `unread`. S3 compares `distinct`, not `majors`.

## Who writes each

- `stages.gate.merge_checks`: a list, written by Gate, one entry per check: `{ "lane_head": "<full sha gated before the merge>", "main": "<full origin/main sha merged>", "merge_head": "<full sha after the merge>", "at": "<iso>", "see_it": "carry" | "rerun" | "recheck", "result": "pass" | "round" }`. Never rewritten, only appended.
- `stages.see.carried_from`: written by See it when it carries a pass: `{ "head": "<full sha See it ran on>", "merge_check": "<merge_head of that entry>" }`. Written only on `SEE_IT: carry`, never on `rerun` or `recheck`, so a pass that never ran is never recorded as carried.
- S3 reads `stages.gate.round`, `majors` and `distinct`, which only numbered rounds write.
- `stages.gate.batch`: written by Gate. `{ "state": "none" | "open" | "gated", "after_round": <n>, "minors": ["<finding id>"], "see_it_defects": ["<id>"], "commit": "<full sha>", "round": <n>, "owner_yes": ["<iso>: <which minors>"] }`. `none` when the first PASS left nothing to fix, `open` from the first PASS until the batch round runs, `gated` after it. `none` carries `state` and `after_round`; `open` carries those plus `minors`, `see_it_defects` and `owner_yes` (each may be empty); `gated` carries those plus `commit` and `round`. Absent fields are omitted, never null or placeholders. Reset only by a new plan revision.
- `stages.see.failed_flows`: written by See it, the name of each failed flow, one entry per failed flow, so its length equals `failed`.
- `stages.see.filed_minors`: written by See it, a list of `{ "flow": "<name>", "issue": "<link>" }` for failed flows filed after the batch. A fail is evidence a merge check can carry only when `filed_minors` names each entry of `failed_flows` exactly once.
- `stages.gate.rules`: `"2026-12-21"`, written by Gate before the first reviewer of the lane's first round is dispatched. A lane with any gate round started or recorded and no stamp follows the earlier rules to the end; Gate never adds the stamp to such a lane.

`/dstack` with no argument prints this file as a table and names the next stage.
