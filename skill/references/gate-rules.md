# Gate rules: review scope, reviewer reliability, the cap-hit draft, the reviewer deadline, main merges, one minors batch, and the written major

Four rules the owner set on 8 December 2026, written into Dstack so every lane follows them without a per-lane prompt. Three more rules the owner set on 21 December 2026, sections 5 to 7. They apply at Gate, and the cap-hit draft also touches the PR body and Ship.

Before dispatching the first reviewer of a lane's first gate round, Gate writes `stages.gate.rules: "2026-12-21"`. A lane whose Gate started without that stamp, whether a round was recorded or is still running, started under the earlier rules and finishes under them (every in-scope finding fixed each round, every merge of main a full round). Every lane stamped `2026-12-21` follows sections 5 to 7.

Three scripts carry the parts that should not depend on anyone remembering them:

- `scripts/reviewer-run.sh` runs one reviewer command under a wall-clock deadline, retries once, and records `no-verdict` rather than waiting.
- `scripts/cap-draft.sh` reads a gate report and decides whether the cap-hit rule lets a DRAFT PR open. With `--apply` it adds the `needs-fix-pass` label to an existing draft PR.
- `scripts/merge-check.cjs` decides whether merging main needs a merge check or a numbered round. Run it with the lane root as the working directory, by absolute path to the installed skill's `scripts/merge-check.cjs`; it reads git and `.dstack/state.json` there.

The first two are bash and need `date +%s`. Run those two from the skill directory, or by absolute path to wherever the skill is installed.

## 1. Review scope: judge only what the diff changes

Every gate reviewer (Codex, Grok, Gemini) is told, in its prompt:

> Judge only what this diff changes. A real bug this change introduces, or leaves unfixed in the thing it set out to fix, is an in-scope finding. It blocks if it is a major under section 7. A problem that already existed before this change, in nearby code the diff did not cause, is not a blocking finding: list it under "Follow-up tickets (pre-existing, out of scope)".

**Regressions anywhere are in scope.** Anything the diff breaks is in scope, even in a file the diff does not touch: another caller of a changed function, a shared type, a route, a background job, a test, or any behavior that worked before the change. The test is causation, not location. Did the change cause it? Then it is in scope, and section 7 decides whether it blocks. Was it already broken? Then it is a follow-up.

**Caller list before the gate.** Before the first gate round, list every caller and consumer of each changed function, type, route, job and exported constant (search the repository, for example with `rg`), with file and line. Save it as `.dstack/gate/callers-<sha>.md` and paste it into every reviewer prompt, asking reviewers to check each entry for breakage. A changed symbol with no callers found is listed with what was searched.

**Follow-ups.** Pre-existing problems go in the report and the PR body under `## Follow-up tickets (pre-existing, out of scope)`, one bullet each with file:line, and cost no fix round. They do not count toward the cap-hit decision or the open finding counts below. This matches the adjudication rule in `stages.md` section 5: an out-of-diff finding keeps its severity on the list the adjudicator reads, and is filed for its own change.

The merge bar does not move. Ship still needs `stages.gate.state = pass` at the live head (S6).

## 2. Reviewer reliability

- **Paste the diff into the prompt.** Every reviewer prompt carries the full diff and every file excerpt the reviewer needs, plus the caller list. Do not ask a reviewer to fetch the diff itself.
- **Reviewers do not run shell or git.** Say so in the prompt. Headless reviewer runs often refuse shell and git commands and then return no verdict.
- **No verdict after one retry is recorded and the round continues.** A reviewer that returns no verdict, times out, or refuses, is retried once. If the retry also gives no verdict, record it as `no-verdict`, name it in `stages.gate.missing` and on the PR, and continue with the reviews that did land. Do not wait for it, and never read a missing verdict as an approval.

A two-wide round is still announced as two-wide.

## 3. The wall-clock reviewer deadline

A machine that is suspended (overnight, for example) freezes monotonic clocks, and `timeout`, `setTimeout` and `ps` elapsed times stop counting while it sleeps. Reviewers have hung for hours that way. Wall-clock time, `date +%s`, keeps moving across a suspend, so the deadline is measured with it.

Run every reviewer through `scripts/reviewer-run.sh`:

    bash scripts/reviewer-run.sh --reviewer grok --out .dstack/gate/round-2-grok.txt --prompt-file .dstack/gate/round-2-grok.prompt < /dev/null -- grok -p "@PROMPT@" --permission-mode dontAsk

- The command runs in its own process group. The script polls with `sleep`, and on each wake compares `date +%s` with the wall-clock start. Past the limit it sends TERM to the whole group, then KILL after a grace period (default 10 seconds), so children the reviewer spawned are stopped too.
- **Limit:** `--limit-seconds N`, else `DSTACK_REVIEWER_WALL_SECONDS`, else 2700 (45 minutes).
- **Retry:** on a timeout, or a run that ends with no verdict line, it retries once (`--retries`, default 1).
- **After the last attempt** it appends one line to the output and prints the same line to stderr, then exits 0 so the caller continues:

      REVIEWER_RESULT: reviewer=<name> outcome=<verdict|no-verdict> reason=<completed|wall-clock-timeout|no-verdict-line|command-not-found> attempts=<n> limit_seconds=<n> wall_seconds=<n>

  `outcome=no-verdict` means record no verdict and continue, per section 2. The script never writes a verdict of its own.
- **Verdict line:** by default a line matching `^[[:space:]]*(\*\*)?VERDICT(\*\*)?:[[:space:]]*[^[:space:]]`. Change it with `--verdict-regex`. Exit status 3 means the command was not found, and is not retried. Exit status 2 is a usage error.
- The prompt reaches the reviewer on stdin, or in place of the literal `@PROMPT@` in an argument. Stdin is saved once and replayed on the retry.
- `--out FILE` appends the reviewer's output and the result line to FILE; without it they go to stdout.
- A log of starts, timeouts and results goes to `DSTACK_REVIEWER_LOG` when that variable is set, otherwise stderr.

Monotonic-clock limits (`timeout 2400`, a tool's own timeout) may stay as a second guard. They are not the deadline that survives a suspend.

## 4. The cap-hit draft

The owner's words, 8 December 2026: "When Grok approves and only narrow Codex findings remain at the cap, open the draft PR anyway with them listed as must-fix before merge."

Until now a gate that hit its review cap ended BLOCK with no PR. Under this rule it can still end with a DRAFT PR, in exactly one case.

**Decide with the script.** The gate report must carry these lines, each on its own line:

    GROK_LAST_VERDICT: approve | changes | none
    CAP_FINDINGS_ALL_NARROW: yes | no
    OPEN_BLOCKER_CRITICAL_COUNT: <n>
    OPEN_SCHEMA_OR_SECURITY_COUNT: <n>
    FINAL_HEAD: <full 40-char sha>
    FINAL_GATE: PASS | BLOCK | HELD
    STOP_REASON: none | cap-reached | <short reason>
    CAP_DRAFT: yes | no (<reason>)      (written by cap-draft.sh, appended to the report)

Then:

    bash scripts/cap-draft.sh --report <report.md> --pr-body <pr-body.md> --head <full sha of HEAD>

It prints `CAP_DRAFT: yes` or `CAP_DRAFT: no (reason)` and exits 0 for yes, 1 for no, 2 for a usage error. Append the `CAP_DRAFT` line to the report.

**`CAP_DRAFT: yes` only when all of these hold:**

1. `FINAL_GATE: BLOCK` and `STOP_REASON: cap-reached`. A PASS is not a cap-hit draft; it ships as a normal draft.
2. `GROK_LAST_VERDICT` is `approve`, `approved` or `pass`. `none` is not an approval: a reviewer that gave no verdict is not an approving reviewer.
3. `CAP_FINDINGS_ALL_NARROW: yes`. Narrow means no blocker or critical, and no schema, security or data-loss finding. Count only in-scope open findings; follow-ups from section 1 are excluded.
4. `OPEN_BLOCKER_CRITICAL_COUNT: 0` and `OPEN_SCHEMA_OR_SECURITY_COUNT: 0`, both present and numeric.
5. `FINAL_HEAD` equals the current HEAD.
6. The PR body has a `## Must-fix before merge` section with at least one bullet or numbered item, contains the cap-hit sentence below, and nowhere says the gate passed.

Anything else, including Grok with no verdict, a blocker open, or any other stop reason, is `CAP_DRAFT: no` and opens no PR.

**The PR.** Always a DRAFT. If Prove already opened the draft, update its body; otherwise create it with `gh pr create --draft`. Never merge, never mark ready. Its body carries:

    ## Must-fix before merge
    - <each remaining finding: what it is, file:line, why it is narrow, suggested fix>

    Opened under the cap-hit rule: the gate hit its review cap (FINAL_GATE BLOCK, STOP_REASON cap-reached), Grok's last verdict was approve, and only narrow Codex findings remain. It needs one fix pass with a 1-round gate, and must not merge until that fix pass passes.

The Gate line in the Stages block says `block, cap-reached, cap-hit draft, <n> must-fix before merge`, never `pass`.

**The label.** Once the draft exists:

    bash scripts/cap-draft.sh --report <report.md> --pr-body <pr-body.md> --head <sha> --apply --pr <number or url> --repo <owner/name>

`--apply` re-runs the decision first, then adds the GitHub label `needs-fix-pass`, creating the label if it is missing. It refuses a PR that is not a draft, and it never creates, readies or merges a PR. If the label cannot be created or added, it prints `LABEL: failed (<reason>)` and appends this line to the PR body, so the body still marks it:

    Label needs-fix-pass could not be applied (<reason>); this PR is a cap-hit draft and needs a fix pass before merge.

**Afterwards.** The draft gets one short fix pass with a 1-round gate. It merges only after that pass gives a clean PASS at the live head, on the owner's explicit say-so, like any other PR.

## 5. Main merges: a merge check, not a round

- When main is merged. Main is not merged in each time it moves. While a PR waits for fixes, main comes in only with the next fix commit, and the round that follows gates it as part of that commit. After the last numbered round passes and the batch (section 6) is settled, main is merged once, as the last step before asking the owner for the merge word.
- Who may use a merge check. Only a lane whose `stages.gate.state` is `pass` with `stages.gate.head` equal to the lane head being merged. Any other lane merges main as part of a fix commit and a numbered round.
- Fresh shas only. At each of three points (before running the script, before merging main, and immediately before Ship) run `git fetch origin main` and compare the live PR head (`gh pr view <N> --json headRefOid`) with the lane head. If either moved, start this section again.
- The script decides: `node "<skill>/scripts/merge-check.cjs" --state .dstack/state.json --head <lane head> --main <origin/main sha> [--ui-prefix client/] [--config dstack.config.json]`. `<skill>` is the installed skill's directory (for example `$HOME/.claude/skills/dstack`; write `$HOME`, not `~`, because a shell does not expand `~` inside the double quotes these commands use), and the command runs with the lane root as the working directory; `--config` is the config file's path relative to the lane root. `--ui-prefix` is the UI folder's path relative to the lane root, with `/` or `\` between parts: `./` parts, repeated slashes and a trailing slash name the same folder, `.` names the whole lane, and an absolute path or a path with a `..` part is a usage error. It prints, in order:
  - `LANE_HEAD: <full sha>` and `MAIN: <full sha>` (both resolved, so the decision is bound to them); a revision that does not resolve prints as `<rev> (unresolved)`, and the answer is then `MERGE_CHECK: round`;
  - `MERGE_CHECK: check`, `MERGE_CHECK: round (<reason>)`, or `MERGE_CHECK: none (main is already in the lane)`;
  - `SEE_IT: carry`, `SEE_IT: rerun (<reason>)`, `SEE_IT: recheck (not_applicable before)`, or, with `none`, `SEE_IT: not checked (main is already in the lane)`;
  - `SHARED_FILES:` and `CONFLICT:` lines.
  It exits 0 for check, 1 for round, 2 for a usage error, 3 for none.
- How it decides. Every step is read from git, never from a first-parent diff of a merge commit:
  1. The state file must show a gate `pass` at exactly `--head` (compared as full shas). Otherwise `round (no gate PASS at <head>)`.
  2. `git merge-base --all <head> <main>` must return exactly one base. None or several is `round (merge base)`. If main is already an ancestor of the head, `none`, and the See it line is `not checked`, because nothing merges. If the head is already an ancestor of main, `round (main already contains the lane)`.
  3. Changed paths on each side are `git diff --name-only -z --no-renames <base> <side>`, tree to tree, so a rename lists both its old and new path, and deletions and binary files are listed like any other path.
  4. A path on both lists is a shared file: `round (shared files: <f>)`.
  5. `git merge-tree --write-tree <head> <main>` must report no conflict. A conflict, including a file against directory conflict whose paths are not shared, is `round (conflict)`.
  6. Any git error or unreadable output is `round (git error: <message>)`, including the `git rev-parse --show-toplevel` call that places the config file. Uncertainty routes up.
  7. The See it line, from `stages.see.state` and the incoming paths:
     - If See it was `not_applicable`, the line is `SEE_IT: recheck (not_applicable before)`, followed by any incoming UI paths. Nothing ran, so nothing is carried. See it decides applicability again at the merge head by its own rule in stages.md, and the merge check's reviewers are also asked: does main's incoming change make this lane's change visible on any screen? A yes from either makes See it apply. Its flows then come from a plan revision with the owner's yes, or the owner waives the evidence with the existing waiver. A no keeps `not_applicable`, with the recheck named in its reason.
     - See it has evidence only at the lane head: a `pass`, or a `fail` whose `filed_minors` names each of its `failed_flows` exactly once (state.md). Anything else is `SEE_IT: rerun (no See it evidence: <why>)`.
     - If See it has evidence, `SEE_IT: rerun (<reason>)` whenever an incoming path is the UI folder (default `client/`), a path inside it, or a folder above it, without regard to case, because a UI folder that is a submodule changes as that one path; whenever main changes the config file, matched by its repository path or by a folder above it, without regard to case; whenever that file cannot be placed inside the lane, which includes a file the system reaches through a link (to the file, in a chain, or a folder on its path) and any `--config` path with a `..` part, because main could repoint a link without changing the file; and whenever routing is on, because the router measures the lane and cannot yet be asked about an incoming change. Routing is read from `routing.enabled` in the config file; a missing or unreadable config counts as on.
     - `SEE_IT: carry` only for a lane with See it evidence, routing off, no incoming UI path and no incoming change to the config file, which is See it's own routing-off test applied to the incoming change.
     - `rerun` means See it runs the plan's Flows again at the merge head. It does not decide again whether See it applies, because it already applied, so a lane that had See it evidence never loses it to a skip.
- On `check`, the steps are:
  1. Merge main in (no conflicts by construction). If origin/main or the lane head no longer equals the shas the script printed, run the script again first.
  2. Prove in full on the merged head, mutations included. Main can change a dependency, a config or test discovery without touching the lane's files, so earlier mutation results are not carried.
  3. Re-run the caller list (section 1) for the lane's changed symbols on the merged tree.
  4. Every gate reviewer gets, pasted into the prompt as section 2 requires: the incoming change (`git diff <last gated head> <merge head>`), the lane's gated change (`git diff <base> <last gated head>`), the plan's Claim, and the new caller list. Each is asked: does main's incoming change break, or get broken by, what this lane changes? On a `recheck`, each is also asked the visibility question in step 7. Findings about the lane's own code that the merge did not affect are out of scope for the check.
  5. No in-scope major means the merge check passes:
     - record `node "<skill>/scripts/retro.cjs" --record outcome pr=N head=<merge sha> round=merge majors=0 distinct=0 blocked=false infra=false`, run from the lane root;
     - set `stages.gate.head` to the merge sha, leaving `round`, `majors` and `distinct` describing the last numbered round, so S3 still compares numbered rounds only;
     - append the entry to `stages.gate.merge_checks` (shape in state.md).
     A passed merge check is a gate PASS at the merge head for Ship (S6), and is not a round for S3. Its PR comment says "merge check, not a round". Minors it finds are filed as section 6 says for minors after the batch.
  6. An in-scope major makes it a numbered round: recorded as the next round with `blocked=true`, with `result: "round"` on its merge_checks entry, then the normal BLOCK path.
- On `round`: merge main with the next fix commit, or on its own if there is none, then Prove and a full numbered round, as today.
- On `none`: main is already in the lane, so nothing merges and no merge check runs. The gate PASS at the lane head stands, Ship reads See it evidence as usual, and the PR's Gate line says "merge check not needed, main already in the lane". Nothing is recorded in the ledger or in `stages.gate.merge_checks`.
- **The merge word covers one head.** The question to the owner names the PR head sha and the main sha that was checked. If main moves after the yes and before the merge, run the script again. If main has to come in again, the PR head changes, and S6 needs a new merge word naming the new head. A word is never reused for a different head.

## 6. Minors: one batch after the first PASS

- Up to the first PASS nothing changes: on BLOCK, fix every in-scope finding (majors and minors), Prove, Gate again.
- At the first PASS:
  1. Run See it at the PASS head straight away, or record `not_applicable` by its own rule. Classify each See it defect by section 7: a See it major is a BLOCK.
  2. If the PASS left no accepted in-scope minors and See it found no defects, there is no batch: `stages.gate.batch.state = "none"`, and the PR goes on to the final merge check and the merge word.
  3. Otherwise, the batch: answer the class rule once for every accepted minor and every See it defect, fix them all in one commit, Prove, then one numbered gate round (the batch round), then See it again at the new head.
- Once the batch is settled (`stages.gate.batch.state` is `none` or `gated`), in the batch round itself and every later numbered round, including one a merge of main forces (the batch is `gated` as soon as the batch round's verdict is in, so its own findings follow these rules whatever its verdict):
  - majors take the normal BLOCK path, S3 applies, and the fix commit fixes majors only;
  - minors are filed as GitHub issues and listed in the PR body under `## Minors filed after the batch` (pr-evidence.md), not fixed;
  - a See it major is a BLOCK. A See it minor is filed the same way, and its flow stays `fail`: Ship accepts it only when the owner's yes at Ship names each filed See it minor (stages.md, What Ship accepts).
- The owner can ask for any minor to be fixed now, at any point. That yes is recorded in `stages.gate.batch.owner_yes`, and the fix goes in the next fix commit.
- **The cap-hit draft comes first.** On a cap-hit draft (section 4), its one fix pass with a one-round gate is the batch. Minors left after it are filed, and no further batch runs without the owner's yes.

## 7. What counts as a major

> A finding is a major only if, left as it is, something goes wrong for a customer, a visitor or the owner: something does not work, shows wrong information, misleads them, or stops them finishing what they came to do. A finding that breaks a safety guarantee is always a major: private data or files reachable by someone who should not reach them, money charged or moved wrongly, sign-in or access checks weakened, or data lost or corrupted. Every major names what goes wrong and for whom. Wording, spacing or style that misleads no one and blocks nothing is a minor. A gap in a test, a test helper, plan wording, docs or a process script is a minor, unless it leaves a safety guarantee unproven or hides a defect of the first kind; then it is a major, and the finding says which.

- Every gate reviewer's prompt carries it, beside the section 1 scope text, and asks each major to name what goes wrong and for whom.
- Claude applies the same definition when adjudicating. A reviewer's major that fails it is recorded as a minor: the adjudication row keeps triage's `label` and adds `adjudicated=minor` and `finding=<id>`, so Retro's triage question still measures triage. When unsure, it stays a major.
- Each one is listed in the PR body under `## Majors recorded as minor` (pr-evidence.md) before the owner is asked for the merge word: finding id, reviewer, the reviewer's words, which part of the definition it fails, and why. The owner can restore any of them with one word.
- Triage is unchanged: S8 still forbids a triage reading from lowering a severity. This is the adjudicator's call, made in the open.
