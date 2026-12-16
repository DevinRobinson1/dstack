# Gate rules: review scope, reviewer reliability, the cap-hit draft, and the reviewer deadline

Four rules the owner set on 8 December 2026, written into Dstack so every lane follows them without a per-lane prompt. They apply at Gate, and the cap-hit draft also touches the PR body and Ship. Sections 5 to 7 add the rules the owner set after that: a missing reviewer CLI (section 5), the plan round that ends with only minors (13 December 2026, section 6), and the clean-gate handoff (9 December 2026, section 7).

Two scripts carry the parts that should not depend on anyone remembering them:

- `scripts/reviewer-run.sh` runs one reviewer command under a wall-clock deadline, retries once, and records `no-verdict` rather than waiting.
- `scripts/cap-draft.sh` reads a gate report and decides whether the cap-hit rule lets a DRAFT PR open. With `--apply` it adds the `needs-fix-pass` label to an existing draft PR.

Both are bash and need `date +%s`. Run them from the skill directory, or by absolute path to wherever the skill is installed.

## 1. Review scope: judge only what the diff changes

Every gate reviewer (Codex, Grok, Gemini) is told, in its prompt:

> Judge only what this diff changes. A real bug this change introduces, or leaves unfixed in the thing it set out to fix, is a finding and blocks. A problem that already existed before this change, in nearby code the diff did not cause, is not a blocking finding: list it under "Follow-up tickets (pre-existing, out of scope)".

**Regressions anywhere are in scope.** Anything the diff breaks is in scope and blocks, even in a file the diff does not touch: another caller of a changed function, a shared type, a route, a background job, a test, or any behavior that worked before the change. The test is causation, not location. Did the change cause it? Then it blocks. Was it already broken? Then it is a follow-up.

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

**Never for a plan stop.** This rule is for a Gate round on built code only. A stop at Plan (no approved plan, no owner yes, an S1 stop) never opens a cap-hit draft. A plan round that ends with only minors follows section 6 instead.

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

## 5. A missing or signed-out reviewer

If a reviewer CLI is not installed, is signed out, or its account cannot run it on this machine, the gate drops that reviewer for the round instead of waiting or failing. Name it in `stages.gate.missing`, and the PR body says so in plain words: which reviewer was dropped, why, and that the gate was weaker for it. For example:

> Gemini: skipped, CLI signed out on this machine. This was a two-brain gate, weaker than three.

A dropped reviewer is never read as an approval, and a two-wide round is announced as two-wide, as in section 2.

## 6. The plan round with only minors

The owner's rule, 13 December 2026: if a plan review round ends with zero blockers and only minor findings, do not run another plan round for the minors. Build anyway, and list each minor in the draft PR body under `## Must-fix before merge`, one bullet each with what it is and the suggested fix.

- This needs zero blockers and zero majors. Anything above minor still needs another plan round.
- The owner's yes on the plan is still required, as S1 says. This rule only saves the extra review round.
- The minors are fixed before merge, the same as cap-hit must-fix items.

## 7. The clean gate

The owner's rule, 9 December 2026: a fix that clears the gate cleanly, meaning every reviewer that ran approved and zero findings are open, may go to the owner's designated merger without asking the owner again. That standing instruction is the owner's say-so for S6. S6's other conditions do not change: a PASS whose `head` equals the live PR head, and `--match-head-commit <full sha>`.

Exceptions, which still need the owner's explicit yes on that PR:

- anything that sends texts or other messages, or changes how they are sent
- live AI copy that customers see or hear
- schema changes or database writes
- billing
- cadence sending

Dstack itself still only opens DRAFT PRs. It never merges and never marks a PR ready; the designated merger does that.
