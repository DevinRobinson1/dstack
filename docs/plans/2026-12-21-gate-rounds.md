# Plan: fewer gate rounds that find nothing (merge checks, one minors batch, a written major)

_Revision 5, 2026-12-21. Owner's ask: "yes, build all three", after the owner's batch retro of 25 shipped PRs in one of their projects. Revisions 2 to 5 answer plan review rounds 1 to 4 (Codex correctness, Codex operator, Gemini breadth); the review log says what changed and what was declined._

## Claim

Today a PR re-runs a full gate round every time main moves under it, fixes its minor findings one round at a time, and lets each reviewer decide alone what counts as a major. The batch retro measured the cost: gate rounds per PR rose from 2.6 to 3.9 to 5.2 while serious product problems held level. 13 rounds after a PASS ran mainly to merge main and 9 of them found nothing. The share of findings about an earlier round's own fix rose from 11% to 38%. One PR spent 26 majors on a test's text reader. After this change the owner will see three things in every PR. A clean merge of main, made once before the merge word, gets a merge check: Prove in full, plus every reviewer reading the merge against what the PR does, shown on the PR and not counted as a round. Minor findings and See it defects found up to the first PASS are fixed once, in one batch round; minors found after that are filed as issues. Every reviewer and the adjudicator work from one written definition of a major, which the owner approves with this plan, and any major the adjudicator records as a minor is listed in the PR body.

## Class

The class is a rule that sends a PR back through a full gate round for a change that carries little risk, or lets the bar for "major" move with whoever reads the diff. It runs through every place the skill counts rounds, forces a re-run after the head moves, says what blocks, or names a severity:

```
$ grep -rn -E "Infra rounds|is not a round|real rounds|Gate again|set to .stale.|majors and minors|at the current head|is a finding and blocks|in scope and blocks|anywhere, .*blocks" skill/SKILL.md skill/references skill/scripts/*.cjs
skill/SKILL.md:24             "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again."
skill/SKILL.md:51             S3: "Infra rounds do not count as rounds."
skill/references/gate-rules.md:15  reviewer prompt: "... is a finding and blocks."
skill/references/gate-rules.md:16  "Anything the diff breaks is in scope and blocks ..."
README.md:114                 "Anything the diff breaks anywhere, including callers in files it does not touch, blocks."
skill/references/retro.md:35  "Infra rounds are not rounds, per S4, and are excluded here too."
skill/references/stages.md:95 On BLOCK: "fix every in-scope finding in the round (majors and minors), then Prove again ... then Gate again."
skill/references/stages.md:99 closing summary: "anything the diff breaks anywhere, including callers in untouched files, blocks"
skill/references/stages.md:104 See it Needs: "stages.gate.state = pass at the current head"
skill/references/stages.md:111 What Ship accepts from See it: "pass at the current head ..."
skill/references/stages.md:121 Ship retro row: "rounds=<real rounds, infra excluded>"
skill/references/stages.md:160 S3 (canonical copy, must match SKILL.md character for character)
skill/references/state.md:29  "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again."
skill/scripts/retro.cjs:174   joinOutcomes skips infra rows only
skill/scripts/retro.cjs:205   question 3 groups adjudication rows by `label`, read as triage's label
skill/scripts/retro.test.cjs:112 fixture: "an infra round is not a round"
$ grep -c -i major skill/references/gate-rules.md
0
```

Earlier plan files under `docs/plans/` (for example `2026-09-12-dstack-1-skill-shell.md`) quote the old rules. They are records of what was planned then, not live rules, and are not edited.

Checked and consistent as they stand (no edit): `class-rule.md:17`, `routing.md:131` and `triage.md:9` speak of "real rounds" and S3, which merge checks are not. `triage.cjs:134` reads severity and, by S8, never lowers it.

gate-rules.md, where every reviewer's prompt text is specified, never defines a major. `triage.cjs` scores severity by customer consequence (lines 45 to 53) but, by S8, can never lower a reviewer's label. So today nothing written decides it.

## Change

1. **S3, both canonical copies** (`skill/SKILL.md` line 51 and `skill/references/stages.md` line 160, identical as `verify.cjs` requires): "Infra rounds do not count as rounds." becomes "Infra rounds and merge checks do not count as rounds." Nothing else in any stop rule changes.

2. **`skill/SKILL.md` line 24**, outside the stop-rule block: the stale sentence gains a pointer, so the entry point and state.md say the same thing: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again, except as `references/state.md` allows after a merge check." SKILL.md stays under its 1700-word limit (1669 today, about 1683 after).

3. **`skill/references/gate-rules.md`**

   **Title and intro** name the three new rules: "Three more rules the owner set on 21 December 2026, sections 5 to 7". The intro also says who they apply to: "Before dispatching the first reviewer of a lane's first gate round, Gate writes `stages.gate.rules: "2026-12-21"`. A lane whose Gate started without that stamp, whether a round was recorded or is still running, started under the earlier rules and finishes under them (every in-scope finding fixed each round, every merge of main a full round). Every lane stamped `2026-12-21` follows sections 5 to 7."

   **Section 1, two sentences change** so scope and blocking are no longer the same word:
   - The reviewer prompt's "is a finding and blocks." becomes "is an in-scope finding. It blocks if it is a major under section 7."
   - "Anything the diff breaks is in scope and blocks, even in a file the diff does not touch" becomes "Anything the diff breaks is in scope, even in a file the diff does not touch", and "Did the change cause it? Then it blocks." becomes "Did the change cause it? Then it is in scope, and section 7 decides whether it blocks."

   **5. Main merges: a merge check, not a round.**
   - When main is merged. Main is not merged in each time it moves. While a PR waits for fixes, main comes in only with the next fix commit, and the round that follows gates it as part of that commit. After the last numbered round passes and the batch (section 6) is settled, main is merged once, as the last step before asking the owner for the merge word.
   - Who may use a merge check. Only a lane whose `stages.gate.state` is `pass` with `stages.gate.head` equal to the lane head being merged. Any other lane merges main as part of a fix commit and a numbered round.
   - Fresh shas only. At each of three points (before running the script, before merging main, and immediately before Ship) run `git fetch origin main` and compare the live PR head (`gh pr view <N> --json headRefOid`) with the lane head. If either moved, start this section again.
   - The script decides: `node scripts/merge-check.cjs --state .dstack/state.json --head <lane head> --main <origin/main sha> [--ui-prefix client/] [--config dstack.config.json]`. It prints, in order:
     - `LANE_HEAD: <full sha>` and `MAIN: <full sha>` (both resolved, so the decision is bound to them);
     - `MERGE_CHECK: check`, `MERGE_CHECK: round (<reason>)`, or `MERGE_CHECK: none (main is already in the lane)`;
     - `SEE_IT: carry`, `SEE_IT: rerun (<reason>)`, or `SEE_IT: recheck (not_applicable before)`;
     - `SHARED_FILES:` and `CONFLICT:` lines.
     It exits 0 for check, 1 for round, 2 for a usage error, 3 for none.
   - How it decides. Every step is read from git, never from a first-parent diff of a merge commit:
     1. The state file must show a gate `pass` at exactly `--head` (compared as full shas). Otherwise `round (no gate PASS at <head>)`.
     2. `git merge-base --all <head> <main>` must return exactly one base. None or several is `round (merge base)`. If main is already an ancestor of the head, `none`. If the head is already an ancestor of main, `round (main already contains the lane)`.
     3. Changed paths on each side are `git diff --name-only -z --no-renames <base> <side>`, tree to tree, so a rename lists both its old and new path, and deletions and binary files are listed like any other path.
     4. A path on both lists is a shared file: `round (shared files: <f>)`.
     5. `git merge-tree --write-tree <head> <main>` must report no conflict. A conflict, including a file against directory conflict whose paths are not shared, is `round (conflict)`.
     6. Any git error or unreadable output is `round (git error: <message>)`. Uncertainty routes up.
     7. The See it line, from `stages.see.state` and the incoming paths:
        - If See it was `not_applicable`, the line is `SEE_IT: recheck (not_applicable before)`, followed by any incoming UI paths. Nothing ran, so nothing is carried. See it decides applicability again at the merge head by its own rule in stages.md, and the merge check's reviewers are also asked: does main's incoming change make this lane's change visible on any screen? A yes from either makes See it apply. Its flows then come from a plan revision with the owner's yes, or the owner waives the evidence with the existing waiver. A no keeps `not_applicable`, with the recheck named in its reason.
        - If See it has evidence (a pass, or a fail with filed minors), `SEE_IT: rerun (<reason>)` whenever an incoming path is under the UI prefix (default `client/`), and whenever routing is on, because the router measures the lane and cannot yet be asked about an incoming change. Routing is read from `routing.enabled` in the config file; a missing or unreadable config counts as on.
        - `SEE_IT: carry` only for a lane with See it evidence, routing off, and no incoming UI path, which is See it's own routing-off test applied to the incoming change.
        - `rerun` means See it runs the plan's Flows again at the merge head. It does not decide again whether See it applies, because it already applied, so a lane that had See it evidence never loses it to a skip.
   - On `check`, the steps are:
     1. Merge main in (no conflicts by construction). If origin/main or the lane head no longer equals the shas the script printed, run the script again first.
     2. Prove in full on the merged head, mutations included. Main can change a dependency, a config or test discovery without touching the lane's files, so earlier mutation results are not carried.
     3. Re-run the caller list (section 1) for the lane's changed symbols on the merged tree.
     4. Every gate reviewer gets, pasted into the prompt as section 2 requires: the incoming change (`git diff <last gated head> <merge head>`), the lane's gated change (`git diff <base> <last gated head>`), the plan's Claim, and the new caller list. Each is asked: does main's incoming change break, or get broken by, what this lane changes? On a `recheck`, each is also asked the visibility question in step 7. Findings about the lane's own code that the merge did not affect are out of scope for the check.
     5. No in-scope major means the merge check passes:
        - record `retro.cjs --record outcome pr=N head=<merge sha> round=merge majors=0 distinct=0 blocked=false infra=false`;
        - set `stages.gate.head` to the merge sha, leaving `round`, `majors` and `distinct` describing the last numbered round, so S3 still compares numbered rounds only;
        - append the entry to `stages.gate.merge_checks` (shape in state.md).
        A passed merge check is a gate PASS at the merge head for Ship (S6), and is not a round for S3. Its PR comment says "merge check, not a round". Minors it finds are filed as section 6 says for minors after the batch.
     6. An in-scope major makes it a numbered round: recorded as the next round with `blocked=true`, with `result: "round"` on its merge_checks entry, then the normal BLOCK path.
   - On `round`: merge main with the next fix commit, or on its own if there is none, then Prove and a full numbered round, as today.
   - **The merge word covers one head.** The question to the owner names the PR head sha and the main sha that was checked. If main moves after the yes and before the merge, run the script again. If main has to come in again, the PR head changes, and S6 needs a new merge word naming the new head. A word is never reused for a different head.

   **6. Minors: one batch after the first PASS.**
   - Up to the first PASS nothing changes: on BLOCK, fix every in-scope finding (majors and minors), Prove, Gate again.
   - At the first PASS:
     1. Run See it at the PASS head straight away, or record `not_applicable` by its own rule. Classify each See it defect by section 7: a See it major is a BLOCK.
     2. If the PASS left no accepted in-scope minors and See it found no defects, there is no batch: `stages.gate.batch.state = "none"`, and the PR goes on to the final merge check and the merge word.
     3. Otherwise, the batch: answer the class rule once for every accepted minor and every See it defect, fix them all in one commit, Prove, then one numbered gate round (the batch round), then See it again at the new head.
   - Once the batch is settled (`stages.gate.batch.state` is `none` or `gated`), in every later numbered round, including one a merge of main forces:
     - majors take the normal BLOCK path, S3 applies, and the fix commit fixes majors only;
     - minors are filed as GitHub issues and listed in the PR body under `## Minors filed after the batch` (pr-evidence.md), not fixed;
     - a See it major is a BLOCK. A See it minor is filed the same way, and its flow stays `fail`: Ship accepts it only when the owner's yes at Ship names each filed See it minor (stages.md, What Ship accepts).
   - The owner can ask for any minor to be fixed now, at any point. That yes is recorded in `stages.gate.batch.owner_yes`, and the fix goes in the next fix commit.
   - **The cap-hit draft comes first.** On a cap-hit draft (section 4), its one fix pass with a one-round gate is the batch. Minors left after it are filed, and no further batch runs without the owner's yes.

   **7. What counts as a major.** The definition, verbatim, approved by the owner with this plan:
   > A finding is a major only if, left as it is, something goes wrong for a customer, a visitor or the owner: something does not work, shows wrong information, misleads them, or stops them finishing what they came to do. A finding that breaks a safety guarantee is always a major: private data or files reachable by someone who should not reach them, money charged or moved wrongly, sign-in or access checks weakened, or data lost or corrupted. Every major names what goes wrong and for whom. Wording, spacing or style that misleads no one and blocks nothing is a minor. A gap in a test, a test helper, plan wording, docs or a process script is a minor, unless it leaves a safety guarantee unproven or hides a defect of the first kind; then it is a major, and the finding says which.
   - Every gate reviewer's prompt carries it, beside the section 1 scope text, and asks each major to name what goes wrong and for whom.
   - Claude applies the same definition when adjudicating. A reviewer's major that fails it is recorded as a minor: the adjudication row keeps triage's `label` and adds `adjudicated=minor` and `finding=<id>`, so Retro's triage question still measures triage. When unsure, it stays a major.
   - Each one is listed in the PR body under `## Majors recorded as minor` (pr-evidence.md) before the owner is asked for the merge word: finding id, reviewer, the reviewer's words, which part of the definition it fails, and why. The owner can restore any of them with one word.
   - Triage is unchanged: S8 still forbids a triage reading from lowering a severity. This is the adjudicator's call, made in the open.

4. **`skill/references/stages.md`**
   - **Gate**: the "On BLOCK" paragraph's "fix every in-scope finding in the round (majors and minors)" gains "; once the batch is settled (`stages.gate.batch.state` is `none` or `gated`), majors only (gate-rules.md section 6)". After it, add "On PASS: see gate-rules.md section 6 (one minors batch) and section 5 (the final merge check)". The closing summary's "anything the diff breaks anywhere, including callers in untouched files, blocks" becomes "is in scope anywhere, including callers in untouched files, and blocks when it is a major (section 7)", and the paragraph gains one sentence pointing to sections 5 to 7.
   - **See it**: Needs gains "or, after a merge check whose `SEE_IT` line said `carry`, a pass carried to the merge head that names its source head in `stages.see.carried_from`". A run after `SEE_IT: rerun` runs the plan's Flows without deciding applicability again; a run after `SEE_IT: recheck` decides applicability again at the merge head, counting a merge-check reviewer's yes to the visibility question as applies. "What Ship accepts from See it" gains two cases:
     - the same carried pass, with the same named source head and merge check;
     - `fail`, when every failed flow is a See it minor filed after the batch (gate-rules.md section 6) and the owner's yes at Ship names each one in their own words. The failed flows stay recorded as failed.
     A pass at an older head without `carried_from` still blocks Ship.
   - **Ship**: the retro row's "rounds=<real rounds, infra excluded>" becomes "rounds=<numbered rounds: infra rounds and merge checks excluded>".

5. **`skill/references/state.md`**
   - The stale rule gains its exception: "A merge of main that `merge-check.cjs` marked `check` sets Prove and Gate to `stale` until Prove and the merge check pass, and sets See it to `stale` only on `SEE_IT: rerun` or `SEE_IT: recheck`."
   - The example gains the new fields, and a short list says who writes each:
     - `stages.gate.merge_checks`: a list, written by Gate, one entry per check: `{ "lane_head": "<full sha gated before the merge>", "main": "<full origin/main sha merged>", "merge_head": "<full sha after the merge>", "at": "<iso>", "see_it": "carry" | "rerun" | "recheck", "result": "pass" | "round" }`. Never rewritten, only appended.
     - `stages.gate.batch`: written by Gate. `{ "state": "none" | "open" | "gated", "after_round": <n>, "minors": ["<finding id>"], "see_it_defects": ["<id>"], "commit": "<full sha>", "round": <n>, "owner_yes": ["<iso>: <which minors>"] }`. `none` when the first PASS left nothing to fix, `open` from the first PASS until the batch round runs, `gated` after it. Reset only by a new plan revision.
     - `stages.see.carried_from`: written by See it when it carries a pass: `{ "head": "<full sha See it ran on>", "merge_check": "<merge_head of that entry>" }`. Written only on `SEE_IT: carry`, never on `rerun` or `recheck`, so a pass that never ran is never recorded as carried.
     - `stages.see.filed_minors`: written by See it, a list of `{ "flow": "<name>", "issue": "<link>" }` for failed flows filed after the batch.
     - `stages.gate.rules`: `"2026-12-21"`, written by Gate before the first reviewer of the lane's first round is dispatched. A lane with any gate round started or recorded and no stamp follows the earlier rules to the end; Gate never adds the stamp to such a lane.
     - S3 reads `stages.gate.round`, `majors` and `distinct`, which only numbered rounds write.

6. **`skill/references/pr-evidence.md`**
   - The Stages gate line gains `; merge check pass at <short sha> (not a round)`.
   - The see line gains `| pass carried from <short sha> across a merge check` and `| fail, <n> of <m> flows, minor, filed <issue links>, accepted by the owner <date>: "<their words>"`.
   - Two conditional sections join the list after Rollback:
     - `## Majors recorded as minor`: required whenever the adjudicator recorded a reviewer's major as a minor, one bullet each as gate-rules.md section 7 says;
     - `## Minors filed after the batch`: one bullet each with the issue link.

7. **`README.md`** line 114: "Anything the diff breaks anywhere, including callers in files it does not touch, blocks." becomes "Anything the diff breaks anywhere, including callers in files it does not touch, is in scope, and blocks when it is a major." Three bullets join that list, one sentence each, for the merge check, the minors batch and the written major, each pointing to gate-rules.md.

8. **`skill/references/retro.md`**: the question 5 sentence adds "Merge checks (outcome rows with `round: "merge"`) are not rounds either, and are excluded the same way, and Ship's `rounds` counts numbered rounds only." Question 3's paragraph adds that `label` is always triage's label, and the adjudicator's call, when it differs, is in `adjudicated`.

9. **`skill/scripts/retro.cjs`**: `joinOutcomes` skips rows with `round === "merge"`, beside the infra skip.
   **`skill/scripts/retro.test.cjs`**, two new fixtures:
   - "a merge check is not a round, so it is never an observed outcome": a merge row marked blocked must not change the joined rate;
   - "an adjudicated row is grouped by triage's label": a row with `label=major adjudicated=minor` is counted in the `major` group.

10. **New `skill/scripts/merge-check.cjs`**: Node, no dependencies beyond `child_process`, works on Windows (git is called with argument arrays, never a shell string). It exports `decide(gitRunner, opts)` so tests can also feed a failing git.
   **New `skill/scripts/merge-check.test.cjs`**: builds throwaway git repos in the OS temp folder, writes a state file per case, and checks:
   - (a) disjoint changes, no conflict, gate pass at the head: `check`, `SEE_IT: carry`;
   - (b) a file changed on both sides that merges cleanly: `round (shared files: <f>)`;
   - (c) a file against directory conflict (lane adds `x/y`, main adds `x`), paths not shared: `round (conflict)`;
   - (d) an incoming change under `client/`: `SEE_IT: rerun (client/<f>)`;
   - (e) a bad sha: `round (git error ...)`, never `check`;
   - (f) the lane renames `a` to `b` and main edits `a`: `round (shared files: a)`;
   - (g) the lane deletes a file main edits: `round`;
   - (h) a binary file changed on both sides: `round (shared files: <f>)`;
   - (i) the lane merged main once before, then main gained a disjoint change: `check`, measured from the new base;
   - (j) two merge bases (criss-cross): `round (merge base)`;
   - (k) main already in the lane: `none`, exit 3;
   - (l) state shows `block`, or `pass` at another head: `round (no gate PASS at <head>)`;
   - (m) a config with `routing.enabled: true` and no incoming UI path: `SEE_IT: rerun (routing on)`;
   - (n) no config file: `SEE_IT: rerun (routing unknown)`;
   - (o) See it `not_applicable` with an incoming UI path: `SEE_IT: recheck (not_applicable before)` naming the path, never `carry`, and `MERGE_CHECK` decided as in (a);
   - (p) See it `not_applicable` with no incoming UI path and routing off: still `SEE_IT: recheck`, never `carry`.

11. **`skill/scripts/verify.cjs`** checks whole sentences, not keywords, so a rule cannot be weakened while its words stay:
    - S3 in the canonical block contains the exact sentence "Infra rounds and merge checks do not count as rounds.";
    - SKILL.md and state.md each contain their exact stale-exception sentence (items 2 and 5);
    - gate-rules.md contains: the section 7 definition paragraph exactly; the section 6 sentences "minors are filed as GitHub issues and listed in the PR body under `## Minors filed after the batch` (pr-evidence.md), not fixed" and "the fix commit fixes majors only"; the section 5 sentences on who may use a merge check, on Prove in full with mutations, and on the merge word covering one head; the section 1 sentence "It blocks if it is a major under section 7.";
    - gate-rules.md also contains the section 6 sentence that opens "Once the batch is settled" and the intro's sentence on lanes that finish under the earlier rules;
    - stages.md contains the exact See it carried-pass sentence, the On BLOCK sentence with "once the batch is settled", the recheck sentence, the filed See it minor sentence in What Ship accepts, and the Ship rounds sentence;
    - README.md contains its new "is in scope, and blocks when it is a major" sentence;
    - pr-evidence.md names both new conditional sections;
    - `merge-check.cjs` exists and passes `node --check`.

12. **`package.json`**: the `verify` script adds `node scripts/merge-check.test.cjs`.

## Proof command

`npm run verify` from the repository root, run on Linux. That runs `verify.cjs`, the route, triage, retro, exec and new merge-check tests, and `gate-rules.test.sh`. On this machine, Linux is WSL Ubuntu (node 20.20.0, git 2.43.0), started with `wsl.exe -d Ubuntu --exec bash <script>` so that nothing is expanded on the way in; the script changes into the worktree and runs the command. The new merge-check test builds its own temporary repos, so it does not need the worktree's git link, which WSL's git cannot follow.

Baseline on 85f9272 in WSL: `verify.cjs` OK; route 42 of 42; triage 17 of 17; retro 36 of 36; exec 18 of 18; gate-rules 45 passed, 0 failed; exit 0 in 99 seconds.

On Windows Git Bash the same command fails, before or after this change: `gate-rules.test.sh` took 21 minutes and failed 2 of 45 checks on 85f9272. There, `reviewer-run.sh` cannot kill a process group: a 2 second limit took 601 seconds, and in an earlier run a child that ignores TERM survived until killed by hand. `pgrep` is also missing, so one "no child survives" check passes without testing anything. That is a pre-existing defect in files this lane does not touch, and it is filed as its own issue with the owner's yes. Prove may run single suites on Windows to see each mutation fail; the final full proof run, the one quoted in the PR, is in WSL.

Guarantees Prove will mutate, one line each:
- G1. S3 in both copies says merge checks do not count (mutation: "and merge checks" becomes "and merge reviews" in both copies, keeping the words "merge checks" elsewhere; `verify.cjs` must fail).
- G2. Retro keeps merge checks out of its rates (mutation: remove the `round === "merge"` skip; the merge fixture must fail).
- G3. Disjoint changes give `check` (mutation: return `round` always; fixture a must fail).
- G4. A shared path gives `round` (mutation: skip the shared-path test; fixtures b, f and h must fail).
- G5. A conflict gives `round` on its own (mutation: ignore the merge-tree result; fixture c, whose paths are disjoint, must fail).
- G6. For a lane with See it evidence, an incoming UI change, routing on, or an unreadable config gives `SEE_IT: rerun` (mutation: always print carry; fixtures d, m and n must fail).
- G13. A lane whose See it was `not_applicable` is always rechecked and never carried (mutation: ignore `stages.see.state`; fixtures o and p must fail).
- G7. A git error never gives `check` (mutation: treat a git error as an empty path list; fixture e must fail).
- G8. Only a lane at a gate PASS at that exact head may use a merge check (mutation: skip the state check; fixture l must fail).
- G9. The merge base is computed fresh and must be single (mutation: use the first base only; fixture j must fail. Mutation: reuse the original base; fixture i must fail).
- G10. Tree-to-tree paths without rename folding (mutation: drop `--no-renames`; fixture f must fail).
- G11. Each required sentence is pinned (mutation: change one word inside each pinned sentence in turn, keeping its keywords, for example "names its source head" becomes "names its head"; `verify.cjs` must fail each time).
- G12. Retro groups adjudicated rows by triage's label (mutation: group by `adjudicated` when present; the adjudication fixture must fail).

## Flows

Flows: none, no client/ change.

## Out of scope

- S6's text, and every stop rule other than S3's one sentence.
- The Plan stage, including the twenty-line review skip. The retro saw two long gates after skipped reviews, but did not count the skips that went fine.
- Teaching the router to measure an incoming change (so with routing on, See it re-runs after every merge of main).
- The merge lock and the merge-ready list. Those are conventions of one project, outside this repo.
- A project's `dstack.config.json`: no new key, so the major definition is a written rule, not a config threshold.
- Open draft PR #5, beyond the reconciliation named under Risks.
- Moving the live skill checkout to main.
- `reviewer-run.sh` not enforcing its deadline on Windows Git Bash (no process-group kill there, and no `pgrep` for its test). Found while taking the baseline; filed as its own issue with the owner's yes, not fixed here.

## Acceptance

1. The Dstack rules say main is merged once, before the merge word, and a clean merge gets one merge check (Prove in full, and every reviewer reading the merge against what the PR does), shown on the PR as "merge check, not a round" and not counted by the round limit (S3). Only a PR already passing at that exact head may use one. A merge that touches the PR's files, conflicts, or that git cannot judge still gets a full round. A merge word covers one head.
2. A script answers "merge check or full round?" from git, and its tests show it choosing right for disjoint changes, a shared file, a conflict on disjoint paths, a rename, a deletion, a binary file, an earlier merge, two merge bases, main already merged, a PR not at a PASS, a git error, an incoming screen change, and routing on.
3. After the first passing round, the rules say to run See it straight away and, if anything needs fixing, fix every accepted minor and See it defect in one commit and run one round. Minors found after that are filed as issues and listed in the PR body, not fixed, unless the owner asks. A cap-hit draft's fix pass counts as the batch.
4. The rules, and every gate reviewer's prompt, carry the owner's written definition of a major. Any major the adjudicator records as minor is listed in the PR body, with the reason, before the merge word is asked.
5. Retro keeps merge checks out of its rates and its round counts, as it does infra rounds, and still measures triage by triage's own label.
6. `npm run verify` passes in full on Linux (WSL on this machine), and every guarantee above was seen to fail when its rule was removed.

## Risks and prerequisites

- **These rules only take effect when the live skill moves.** The skill every session reads is the junction `~/.claude/skills/dstack`, which points at the `dstack` checkout. That checkout is on another session's branch, `fix/retro-collect-head` (38cffce), one commit behind main: PR #4's gate rules are not live either. Moving it is outside this lane and needs the owner's word. The handoff names the target (dstack main at this PR's squash), keeps that session's branch and its unmerged commit. Any lane whose Gate started before the move has no `stages.gate.rules` stamp, so it finishes under the earlier rules, as the gate-rules.md intro says, including a lane whose first round is still running at the move.
- **Open draft PR #5 overlaps.** It adds sections 5 to 7 to gate-rules.md ("A missing or signed-out reviewer", "The plan round with only minors", "The clean gate") and edits one line of stages.md. Whichever merges second merges main (a full round, since the files are shared), renumbers its sections, and settles three interactions in a plan revision that goes back to the owner:
  - PR #5's clean gate needs "zero findings open". Minors filed after the batch count as open for that rule, so such a PR still asks the owner. A passed merge check is clean only with zero findings.
  - PR #5's plan-round minors are "fixed before merge". They are accepted minors, so they go in the batch commit.
  - Cross-references between the two sets of sections are re-read after renumbering.
- **A merge check is lighter than a round,** and S6 treats a passed one as a gate PASS at its head. It is bounded:
  - it needs a gate PASS at the exact head it merges into;
  - it applies only with one merge base, no conflict and no shared paths;
  - Prove runs in full on the merged head;
  - every reviewer reads the merge against the lane's own change;
  - any in-scope major turns it into a numbered round;
  - a merge word covers one head.
- **The adjudicator can now record a reviewer's major as a minor,** under the written definition. S8 is unchanged (triage still cannot lower a severity). Each one is listed in the PR body before the merge word is asked, an unsure finding stays a major, and the owner can restore any with one word.
- **Section 1's wording from 8 December changes in two sentences,** so "in scope" and "blocks" stop meaning the same thing. The scope rule itself is unchanged.
- **Filed minors are real work left for later.** Each one is an issue with a link in the PR body, so none is lost; the cost is that some polish ships a lane later than it would have. A filed See it minor is a visible defect that ships, so Ship takes it only with the owner naming it at the merge word.
- **Existing lanes keep working unchanged** until the live skill moves. Then they follow the new text. No config, data or ledger migration.
- `git merge-tree --write-tree` needs git 2.38 or newer. This machine has 2.53 on Windows and 2.43 in WSL.

## Rollback

Revert the squash commit on dstack main (`git revert <sha>`, pushed as its own PR). If the live skill checkout had already moved to a main containing this change, move it back to the previous main sha. Nothing touches data. Ledger rows written with `round: "merge"` or `adjudicated` stay valid JSON. After a revert, Retro would count merge rows as outcomes again, which the PR comment would say. Issues filed for minors stay open and can be worked or closed by hand.
