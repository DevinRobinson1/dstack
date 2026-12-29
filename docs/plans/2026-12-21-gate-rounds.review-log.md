# Plan review log: fewer gate rounds that find nothing

Started 2026-12-21. MAX_ROUNDS=5. Reviewers: Codex correctness (gpt-6.1-sol, medium), Codex operator (gpt-6.1-sol, high), Gemini breadth (plan mode, read-only). No Grok (owner rule). Codex runs pinned with `-m gpt-6.1-sol` because the default model in ~/.codex/config.toml cannot run on this account.

Reviewer text below is verbatim except that em dashes are replaced with colons.

Owner's ask: "yes, build all three" (2026-12-21), after the owner's batch retro of 25 shipped PRs in one of their projects.

Baseline on 85f9272: `npm run verify`; the result is recorded under Round 1.

Baseline on 85f9272, taken in pieces because the full run hung: verify.cjs OK; route 42 of 42; triage 17 of 17; retro 36 of 36; exec 18 of 18. gate-rules.test.sh: its hung-reviewer cases wait out real 300 s sleeps on this Windows machine (a child that ignores TERM survived reviewer-run.sh and had to be killed with KILL by hand); a full timed run is in progress and its result is added below.

## Round 1, Codex correctness (thread 01a29acf-3487-7a02-ac1f-9aeeebc49453)

The S3 replacement is sound: both current canonical blocks match, and the specified replacement preserves that equality while changing no other stop-rule text. The remaining plan has majors:

1. **Major: `docs/plans/2026-12-21-gate-rounds.md:44`: unchanged tests do not imply unchanged mutation results.** Main can change a dependency, configuration, or test discovery without touching the lane’s files. The normal suite can remain green while a previously killed mutation survives. This contradicts Prove’s safety argument in `skill/references/stages.md:65`.
   **Fix:** Re-run the lane’s guarantee mutations on the merged tree, or explicitly narrow the retained proof claim.

2. **Major: `docs/plans/2026-12-21-gate-rounds.md:42`: merge-check eligibility lacks a prior-PASS requirement.** The procedure also applies while waiting for fixes, but never requires the supplied lane head to equal an existing PASS head. A blocked or subsequently edited lane could obtain PASS through a review restricted to incoming main changes. The decision also needs binding to the exact heads actually merged.
   **Fix:** Require PASS at the exact pre-merge lane head, record both checked SHAs, and invalidate the decision if either changes.

3. **Major: `docs/plans/2026-12-21-gate-rounds.md:40`: the Git algorithm is insufficiently specified and tested.** Rename detection can report only the destination: lane renames `a` to `b`, main edits `a`, Git merges cleanly, and a naive path intersection misses the shared file. Incoming UI renames have the same problem. The five fixtures do not establish correct handling of deletions, binaries, merge-commit heads, or a recomputed merge base after an earlier main merge.
   **Fix:** Specify fresh merge-base calculation, conservative handling of multiple bases/errors, NUL-delimited path sets covering both rename endpoints, and fixtures for those cases plus main already containing the lane head; compare base-to-head trees, never just a merge commit’s first-parent diff.

4. **Major: `docs/plans/2026-12-21-gate-rounds.md:41`: UI-prefix-only carry contradicts the active See it contract.** `skill/references/stages.md:104` uses the visibility router; `client/` is only its routing-off fallback. `skill/references/routing.md:5` explicitly explains why server changes can alter screens. This plan carries screenshots across such incoming changes without measuring visibility.
   **Fix:** Retain the routed visibility decision for incoming changes, use the prefix only with routing off, and define its default and rename/deletion behavior.

5. **Major: `docs/plans/2026-12-21-gate-rounds.md:82`: the stale exception leaves a contradictory canonical instruction.** The plan edits `state.md`, but leaves `skill/SKILL.md:24` requiring every downstream stage to become stale whenever the head changes. Following that instruction defeats carried See it evidence.
   **Fix:** Add the same narrowly scoped exception or an explicit delegation to `state.md` in `SKILL.md`, outside the stop-rule block.

6. **Major: `docs/plans/2026-12-21-gate-rounds.md:57`: See it defects have no batch path when the first PASS has no minors.** Line 64 sends that case straight to See it, but only the minors-present branch creates the batch. Acceptance 3 promises batching every See it defect. The batch also simultaneously says BLOCK fixes every minor and batch minors are never fixed.
   **Fix:** Trigger the batch on accepted minors **or** See it defects, and state explicitly which minor policy applies when the batch round BLOCKs.

7. **Major: `docs/plans/2026-12-21-gate-rounds.md:35`: appending rules leaves existing blocking instructions contradictory.** `skill/references/gate-rules.md:16` says any regression blocks, including tests; `skill/references/stages.md:99` repeats it. The new definition permits test/process defects to be minors, and the batch permits leaving minors open.
   **Fix:** Amend those existing paragraphs to distinguish scope from blocking severity and explicitly describe the batch exception.

8. **Major: `docs/plans/2026-12-21-gate-rounds.md:102`: verification proves vocabulary rather than the promised rules.** Keeping `carried_from` anywhere passes the proposed G9 check even after removing the source-head requirement. Likewise, “merge checks” does not prove S3 excludes them. G5 also needs an independent conflict fixture: an ordinary same-file conflict remains `round` through overlap detection after conflict detection is removed.
   **Fix:** Check complete, scoped normative requirements; mutate the actual carry/source and exclusion conditions while retaining their keywords; use a directory/file conflict with disjoint changed-path sets to exercise conflict detection independently.

9. **Major: `docs/plans/2026-12-21-gate-rounds.md:70`: adjudication rows would misidentify triage labels.** `retro.cjs:205` compares the recorded `label` as the **triage** label. Recording `minor` after the adjudicator downgrades a reviewer major changes that input even though unchanged triage retains `major`. Retro would measure the adjudicator while reporting that it measures triage.
   **Fix:** Preserve the triage label and record adjudicated severity separately.

The proposed `joinOutcomes` exclusion is the correct place to exclude merge outcomes from joined rates. Neither `triage.cjs` nor `verify.cjs` independently reads production outcome rows and needs that exclusion. However, Retro’s rounds question uses supplied `ship.rounds` (`retro.cjs:231`), so update and test the Ship producer contract at `stages.md:121` to exclude merge checks explicitly; the new join fixture alone does not prove that metric.

No files were modified.

VERDICT: REVISE

## Round 1, Codex operator (thread 01a29ad1-51a2-7743-b070-ff9ca45f18f1)

The plan still has operator-facing majors.

1. **Major: the merge-word handoff is incomplete.** [Plan:38](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:38>)  
   Another lane can move main after the owner approves. Main moving alone does not change the approved PR head, and `--match-head-commit` protects only that head. If the session merges main again, it creates a different head: the old merge word cannot authorize it. “Merge once” leaves this recovery undefined.  
   **Fix:** Pin the checked main SHA and approved PR SHA; explicitly require renewed evidence and a new merge word whenever reintegration changes the PR head.

2. **Major: the new state cannot support a consistent handoff between sessions.** [Plan:50](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:50>), [Plan:65](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:65>), [Plan:79](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:79>)  
   `merge_checks.from` is ambiguous; `batch` fields lack types and lifecycle rules; `owner_yes` is outside the declared shape; and `carried_from` has neither a shape nor an explicit writer. The planned state.md edit only changes staleness. A resumed session must invent how to reconstruct evidence and round history.  
   **Fix:** Define these fields in state.md, with initialization, writers, head relationships, reset rules, and examples preserving S3’s previous numbered round across checks.

3. **Major: the carry exception contradicts the entrypoint.** [Plan:82](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:82>)  
   The exception updates state.md, but `skill/SKILL.md:24` still unconditionally requires downstream stages to become stale after a head change. Sessions following different documents will either reject a valid carried pass or apply different exemptions.  
   **Fix:** Update both descriptions of staleness to name the same bounded merge-check exception.

4. **Major: UI-path detection can preserve invalid screenshots.** [Plan:41](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:41>)  
   Main can change an API response, authorization rule, or server-rendered content without touching `client/`. The script then says `carry`, bypassing See it’s existing measured applicability rule in `stages.md:104`. The owner receives screenshots of behavior that may have changed.  
   **Fix:** Require a renewed applicability/flow-impact decision for incoming changes; use UI paths as a mandatory rerun trigger, not sufficient evidence for carry.

5. **Major: merge reviewers lack the context needed to answer their question.** [Plan:46](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:46>)  
   Reviewers receive only incoming changes and a caller list, while existing rules forbid fetching source themselves. They cannot reliably decide whether main breaks this lane without seeing what the lane does. Disjoint files can still interact through schemas, configuration, and shared behavior.  
   **Fix:** Supply the gated lane diff, relevant source excerpts, and claim as context while restricting findings to the incoming integration.

6. **Major: the batch transition is incomplete.** [Plan:57](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:57>)  
   A first PASS with no minors goes to See it, but there is no batch path if See it then finds defects. Defects after the batch’s final See it also lack a defined next step. The owner’s “fix these now” exception appears only inside the batch round, leaving the first-PASS ordering unclear.  
   **Fix:** Specify transitions for See it pass, fail, and `not_applicable` with zero defects, plus owner-requested immediate fixes and defects discovered after the batch.

7. **Major: the batch can exceed the cap-hit recovery allowance.** [Plan:60](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:60>)  
   `gate-rules.md:108` allows a cap-hit draft one fix pass with a one-round gate. If that round supplies the first PASS with minors, the new rule automatically demands another fix commit and gate. Sessions must choose which owner rule to violate.  
   **Fix:** State explicit precedence for cap-hit recovery and whether another batch requires owner authorization.

8. **Major: the major definition still permits severity inflation.** [Plan:68](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:68>)  
   “A customer, visitor or the owner would run into it” admits visible wording polish and spacing preferences. A reviewer can label those major without failing the written test, so the adjudicator’s demotion rule does not resolve them. Existing gate scope text also says anything the diff breaks blocks, without distinguishing minors.  
   **Fix:** Add an owner-approved consequence rubric and examples, require each major to name its concrete failure, and reconcile the existing blocking language.

9. **Major: reclassification is insufficiently visible at the approval point.** [Plan:70](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:70>)  
   Demotions appear in comments, while the owner’s prescribed reading surface is the PR body (`SKILL.md:79`). Across many lanes, the owner can approve a zero-major PASS without seeing that an independent reviewer reported a major.  
   **Fix:** Require the current PR body to list each demotion, original reviewer severity, consequence, reason, and finding ID before requesting approval.

10. **Major: PR #5 requires semantic reconciliation.** [Plan:149](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:149>)  
    The cached branch adds sections 5–7, including standing authorization for clean gates and mandatory pre-merge plan minors. Renumbering alone does not settle how those rules interact with deferred batch minors and the mandatory merge-word request.  
    **Fix:** Add a combined-rule review after integrating either merge order, covering authorization, outstanding minors, and all section references.

The live junction and other session’s branch are confirmed locally. Deferring activation is reasonable, but the handoff should name the target revision, preserve that session’s work, and state how existing lanes adopt it. PR #5’s current remote status could not be verified because network access was blocked. No files were modified.

VERDICT: REVISE

## Round 1, Gemini breadth

I searched `README.md`, `docs/**/*.md`, `skill/SKILL.md`, `skill/references/*.md`, and `skill/scripts/*` for the rules mentioned.

Here is every place where the rules are stated:

**1. S3, how rounds are counted (and infra rounds excluded):**
- `skill/SKILL.md:51`: "- **S3 Gate.** ... Infra rounds do not count as rounds." *(Plan explicitly changes this)*
- `skill/references/stages.md:160`: "- **S3 Gate.** ... Infra rounds do not count as rounds." *(Plan explicitly changes this)*
- `skill/references/retro.md:35`: "5. **Does risk predict rounds?** The risk index against the number of real gate rounds. Infra rounds are not rounds, per S4, and are excluded here too." *(Plan explicitly adds merge checks here)*
- `skill/references/class-rule.md:17`: "The stop rule this feeds is S3: two consecutive real rounds where the major count did not fall, and the change is the wrong shape. Hand over."
- `skill/references/routing.md:131`: "3. **A major count that compares across rounds (S3).** The stop rule asks whether the major count fell."
- `skill/references/state.md:32`: "S3 compares distinct, not majors."
- `skill/references/triage.md:9`: "S3 asked whether the major count fell, comparing two lists that may not describe the same ideas."
- `skill/scripts/retro.test.cjs:112`: `"an infra round is not a round, so it never counts as a block"`
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:179`: "- **S3 Gate.** Compare each round's in-scope major count to the previous real round's. Infra rounds do not count as rounds."
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:421`: "- **S3 Gate.** Compare each round's in-scope major count to the previous real round's. Infra rounds do not count as rounds."
- `docs/plans/2026-09-12-dstack-1-skill-shell.review-log.md:95`: "S3 says "did not fall" against the previous REAL round, infra rounds excluded; class-rule.md now says the same words."

**2. A head change makes later stages stale:**
- `skill/references/state.md:29`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again." *(Plan modifies this to add an exception)*
- `skill/SKILL.md:24`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again." *(Plan does not mention changing this)*
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:152`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again."
- `docs/plans/2026-09-12-dstack-1-skill-shell.review-log.md:219`: "any plan or head change marks downstream stages stale."

**3. "See it" needs a gate PASS at the current head:**
- `skill/references/stages.md:104`: "**Needs:** `stages.gate.state = pass` at the current head" *(Plan changes this)*
- `skill/references/stages.md:111`: "What Ship accepts from See it, exhaustively: `pass` at the current head ..." *(Plan changes this)*
- `skill/references/stages.md:163` & `skill/SKILL.md:54`: "- **S6 Ship.** ... only a gate PASS whose `head` equals the live PR head"
- `skill/references/gate-rules.md:24`: "Ship still needs `stages.gate.state = pass` at the live head (S6)."
- `skill/references/gate-rules.md:108`: "It merges only after that pass gives a clean PASS at the live head, on the owner's explicit say-so, like any other PR."
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:369`: "**Needs:** `stages.gate.state = pass` at the current head"
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:376`: "What Ship accepts from See it, exhaustively: `pass` at the current head ..."
- `docs/plans/2026-09-12-dstack-1-skill-shell.review-log.md:216`: "5. See it's accepted states at Ship are exhaustive: pass at the current head ..."

**4. Every in-scope finding is fixed in the round:**
- `skill/references/stages.md:95`: "On BLOCK: ... fix every in-scope finding in the round (majors and minors), then Prove again ... then Gate again."
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:364`: "On BLOCK: ... fix every finding in the round (majors and minors), then Prove again ... then Gate again."

**5. How severity is decided:**
- `skill/references/routing.md:129`: "A score for severity, a noul for in scope, and a noul for already guarded, per finding, gives the adjudication a ranked order and gives the round a major count that was calibrated rather than self declared."
- `skill/references/triage.md:33`: "**findings.** Per finding: a severity on a four level scale ... Produces a label of `major`, `minor` or `questioned`, and an order. A finding the reviewer called a blocker is a major whatever the reading says."

---

**Other places where gate rounds are counted, or where a head change forces stages to re-run, that the plan does not mention:**
- **Head change forces re-run:** `skill/SKILL.md:24` contains the exact same sentence that the plan modifies in `state.md`: *"Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again."* The plan will leave this behind as a direct contradiction because it forgets to update the duplicate sentence in `SKILL.md`.

VERDICT: REVISE


### Claude's response (revision 2)

Accepted, and how:
- Mutation results after a merge (correctness 1): a merge check now runs Prove in full on the merged head, mutations included. The claim that unchanged tests mean unchanged mutation results is gone.
- Eligibility (correctness 2): only a lane whose gate is `pass` at exactly the head being merged may use a merge check; the script reads the state file and checks it (fixture l, G8), prints both resolved shas, and the steps re-run it if either moved.
- Git algorithm (correctness 3): fresh `merge-base --all`, exactly one base or `round`; `--no-renames` tree-to-tree path lists so a rename lists both ends; main already in the lane is `none`; the lane already in main is `round`. Fixtures f to k added.
- See it carry (correctness 4, operator 4): the script now says `rerun` on any incoming UI path and always with routing on, and `carry` only with routing off and no incoming UI path, which is See it's own routing-off test applied to the incoming change. Teaching the router to measure an incoming change is out of scope.
- SKILL.md:24 stale sentence (correctness 5, operator 3, Gemini): edited to point at the state.md exception, outside the stop-rule block; the word count stays under 1700.
- Batch transitions (correctness 6, operator 6): the batch runs when the first PASS leaves accepted minors or See it finds defects; `none` otherwise. After the batch round, fix commits fix majors only and minors are filed. See it majors are BLOCKs, See it minors after the batch are filed. The owner's "fix it now" yes can come at any point.
- Contradictory blocking text (correctness 7): gate-rules.md section 1's two "blocks" sentences and the stages.md summary sentence now separate scope from severity; stages.md's On BLOCK paragraph names the post-batch exception.
- Vocabulary checks (correctness 8): verify.cjs now pins whole sentences, and G11 mutates a word inside each pinned sentence while keeping its keywords. G5 uses a file against directory conflict whose paths are disjoint.
- Adjudication rows (correctness 9): `label` stays triage's label; the adjudicator's call goes in `adjudicated`, with a retro fixture (G12). Ship's `rounds` producer contract now excludes merge checks, and retro.md says so.
- Merge word (operator 1): the question names the PR head and the main sha checked; a merge word covers one head; if main has to come in again, a new word is needed.
- State fields (operator 2): `merge_checks`, `batch` and `carried_from` are defined in state.md with types, writers and lifecycle; S3 reads only fields numbered rounds write.
- Reviewer context (operator 5): merge-check reviewers get the incoming change, the lane's gated change, the Claim and the new caller list, pasted in.
- Cap-hit precedence (operator 7): a cap-hit draft's fix pass is the batch; no further batch without the owner's yes.
- Severity inflation (operator 8): the definition now needs something to go wrong (does not work, wrong information, misleads, blocks a task), needs every major to name what goes wrong and for whom, and says wording, spacing or style that misleads no one is a minor. The owner approves the wording with the plan.
- Visibility (operator 9): a `## Majors recorded as minor` PR body section, required before the merge word is asked.
- PR #5 (operator 10): read from origin (its sections 5 to 7 are a missing reviewer, plan-round minors, and the clean gate). Risks now name the three interactions and a conservative answer for each, settled in a plan revision for the owner by whichever PR merges second.

Declined: none outright. Narrowed: the operator's "renewed applicability decision" for See it is met by the routing-off test on the incoming change, and by always re-running with routing on, rather than by new router code.

Baseline, full: on Windows Git Bash, `gate-rules.test.sh` on 85f9272 took 1256 s and ended 43 passed, 2 failed (exit 1): "a hung reviewer is killed at the wall-clock limit" FAILS (a 2 s limit took 601 s), and `pgrep` is missing, so "no child of the hung reviewer survives" passes without testing anything. In WSL Ubuntu (node 20.20.0, git 2.43.0) the full `npm run verify` on 85f9272 passes: verify.cjs OK, route 42 of 42, triage 17 of 17, retro 36 of 36, exec 18 of 18, gate-rules 45 passed 0 failed, exit 0 in 99 s.

## Round 2, Codex correctness (thread 01a29acf-3487-7a02-ac1f-9aeeebc49453, resumed)

Revision 2 resolves earlier findings 1–3, 5, 7–9 in the plan text. The S3 edit remains limited to the intended sentence in both canonical copies. The Git rule now handles rename endpoints, deletions, binaries, merge-commit heads, moved merge bases, and ancestor cases conservatively. Retro’s exclusion, triage-label preservation, and Ship round-count contract are also addressed.

Earlier findings 4 and 6 remain partially unresolved, and the revision introduces these majors:

1. **Major: `docs/plans/2026-12-21-gate-rounds.md:92`: filing a See it minor does not make its failed flow acceptable to Ship.**  
   The plan says post-batch See it minors are filed, but the planned `stages.md` edit only adds carried passes. Its existing line 111 still requires `failed = 0`; every other result blocks Ship unless explicitly waived. A failed flow classified minor therefore either continues blocking or gets reported as passing without a rule authorizing that interpretation.  
   **Fix:** Define how filed See it minors affect stage state and failed-flow counts, and update Ship’s acceptance contract while preserving the observed failures.

2. **Major: `docs/plans/2026-12-21-gate-rounds.md:68`: `SEE_IT: rerun` does not yet guarantee renewed browser evidence.**  
   The unchanged applicability rule at `skill/references/stages.md:104` can immediately return `not_applicable` when See it is invoked again. The plan itself acknowledges that the router measures the lane rather than the incoming change. Also, a lane with `Flows: none` can receive incoming UI changes, but nothing supplies the flows needed for a valid browser pass. The optional `--routing` flag has no specified default or authoritative configuration source.  
   **Fix:** Make `rerun` override the normal applicability skip, define how incoming changes acquire flows, and derive routing mode from configuration or default conservatively to rerun.

3. **Major: `docs/plans/2026-12-21-gate-rounds.md:87`: the no-batch branch leaves later numbered rounds without a minor policy.**  
   Suppose the first PASS and See it have no defects, so batch state becomes `none`. The final main integration then requires a numbered round because files overlap. That round can PASS with minors, but the first-PASS transition has already happened, and the “after the batch round” policy at line 89 cannot apply because no batch ran. The persistent state at line 112 provides no transition for this case.  
   **Fix:** State whether `batch.state = none` closes the automatic batch opportunity, and explicitly apply the chosen minor policy to every subsequent numbered round.

4. **Major: `docs/plans/2026-12-21-gate-rounds.md:160`: the documented proof path cannot establish Acceptance 6.**  
   The plan records that `npm run verify` hangs on this machine, leaves that defect out of scope, and nevertheless requires the same command to pass at line 198. Running new checks separately establishes their results, but does not establish that the required complete command passes.  
   **Fix:** Specify a supported environment where the complete proof command must finish successfully, or revise the proof command and Acceptance together to an executable, explicitly bounded verification procedure.

The whole-sentence checks improve the earlier vocabulary-only verification, but they cannot resolve these contradictory or missing transitions. No additional production outcome-row exclusion is needed in `triage.cjs` or `verify.cjs`.

No files were modified.

VERDICT: REVISE

## Round 2, Codex operator (thread 01a29ad1-51a2-7743-b070-ff9ca45f18f1, resumed)

Revision 2 resolves most earlier findings, but several operational majors remain.

| Round 1 finding | Resolution in plan text |
|---|---|
| 1. Merge-word handoff | New-head authorization fixed at line 81; remote freshness remains unspecified. |
| 2. State fields | Shapes, writers, and numbered-round preservation added at lines 111–114. |
| 3. Conflicting stale rules | Resolved at lines 42 and 109. |
| 4. See it applicability | Resolved against the existing contract at line 68: routing on forces rerun; routing off retains its existing fallback. |
| 5. Reviewer context | Resolved at line 73. |
| 6. Batch transitions | Improved, but two paths remain incomplete below. |
| 7. Cap-hit precedence | Resolved for the previously identified extra-batch problem at line 94. |
| 8. Severity inflation | Resolved by the consequence requirement and explicit polish exclusion at line 97. |
| 9. Demotion visibility | Resolved at lines 100 and 119–120. |
| 10. PR #5 reconciliation | Resolved as an explicit integration prerequisite at lines 203–206. |

1. **Major: the freshness check can compare stale local references.** [Plan:70](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:70>), [Plan:81](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:81>)  
   The plan requires rerunning the script when main moves, but never requires fetching or reading live main. `origin/main` is a local reference. Another lane can merge remotely while this session repeatedly checks the same stale SHA. The new authorization rule is correct once movement is detected; detection is still missing.  
   **Fix:** Require refreshing main before the final decision and immediately before Ship, and comparing the live PR head with the checked head before acting.

2. **Major: filing a See it minor still leaves Ship blocked.** [Plan:92](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:92>), [Plan:105](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:105>)  
   After the batch, a See it minor is filed instead of fixed. However, unchanged `skill/references/stages.md:111` accepts only a pass with `failed = 0`, `not_applicable`, or an explicit waiver. Filing the defect does not make the failed flow pass. Sessions must either stop despite following the batch rule or misreport the browser result.  
   **Fix:** Explicitly route remaining See it failures through the existing owner waiver, or define a truthful, owner-approved acceptance state for filed minor defects.

3. **Major: skipping the batch leaves later numbered rounds without a minor policy.** [Plan:87](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:87>), [Plan:89](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:89>)  
   Consider: first PASS has no minors, See it passes, and `batch.state` becomes `none`. Final integration then requires a full numbered round because main touched a shared file. That round finds minors. They were not found at the first PASS, and there has been no “batch round,” so neither policy clearly applies. The unchanged default BLOCK path can restart minor-fixing rounds indefinitely.  
   **Fix:** Define `none` as a settled batch decision and explicitly apply the post-batch policy to subsequent numbered rounds, unless the owner requests fixes.

4. **Major: adopting at the next stage can bypass the new batch hook.** [Plan:202](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:202>)  
   A lane finishing its current Gate under the old rules may produce its first PASS with accepted minors and no `batch` state. Its next stage is See it under the new rules, but the new batch decision belongs to Gate. The handoff does not require reconstructing that decision before Ship. Lanes already waiting for the merge word have the same problem.  
   **Fix:** Either finish existing lanes under their pinned rules or require an explicit state-and-evidence reconciliation before their first stage under the new revision.

5. **Major: the required proof has an unresolved prerequisite on the target platform.** [Plan:160](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:160>), [Plan:189](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:189>), [Plan:198](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:198>)  
   The plan records that the required verification command hangs on this Windows machine, excludes its cause from scope, and still requires that command to pass. Running new checks separately establishes their results but cannot satisfy the full-suite acceptance criterion.  
   **Fix:** Make the independent watchdog fix or a validated passing execution environment an explicit prerequisite to completing Prove.

No files were modified.

VERDICT: REVISE

## Round 2, Gemini breadth (fresh run, round 2 brief)

Here is the review of the rules across the requested files:

### 1. How rounds are counted (S3)
- `skill/SKILL.md:51`: "- **S3 Gate.** ... Infra rounds do not count as rounds." -> Covered by plan (Change 1).
- `skill/references/stages.md:160`: "- **S3 Gate.** ... Infra rounds do not count as rounds." -> Covered by plan (Change 1).
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:179` and `421`: "- **S3 Gate.** ... Infra rounds do not count as rounds." -> Not covered by plan. Left contradicting the plan plainly.
- `docs/plans/2026-09-19-dstack-8-jev-triage.md:23`: "skill/SKILL.md:  Infra rounds do not count as rounds." -> Not covered by plan. Left contradicting the plan plainly.

### 2. A head change makes later stages stale
- `skill/SKILL.md:24`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again." -> Covered by plan (Change 2).
- `skill/references/state.md:29`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again." -> Covered by plan (Change 5).
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:152`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again." -> Not covered by plan. Left contradicting the plan plainly.

### 3. See it needs a gate PASS at the current head
- `skill/references/stages.md:104`: "**Needs:** `stages.gate.state = pass` at the current head" -> Covered by plan (Change 4).
- `skill/references/stages.md:111`: "What Ship accepts from See it, exhaustively: `pass` at the current head ..." -> Covered by plan (Change 4).
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:369`: "**Needs:** `stages.gate.state = pass` at the current head" -> Not covered by plan. Left contradicting the plan plainly.
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:376`: "What Ship accepts from See it, exhaustively: `pass` at the current head ..." -> Not covered by plan. Left contradicting the plan plainly.

### 4. Every in-scope finding is fixed in the round
- `skill/references/stages.md:95`: "fix every in-scope finding in the round (majors and minors)" -> Covered by plan (Change 4).
- `docs/plans/2026-09-12-dstack-1-skill-shell.md:364`: "fix every finding in the round (majors and minors)" -> Not covered by plan. Left contradicting the plan plainly.

### 5. What blocks, and how severity is decided
- `skill/references/gate-rules.md:16`: "Anything the diff breaks is in scope and blocks, even in a file the diff does not touch" -> Covered by plan (Change 3).
- `skill/references/stages.md:99`: "... anything the diff breaks anywhere, including callers in untouched files, blocks ..." -> Covered by plan (Change 4).
- `README.md:114`: "Anything the diff breaks anywhere, including callers in files it does not touch, blocks." -> Not covered by plan. Left contradicting the plan plainly.

### 6. How Ship's and Retro's round counts are made
- `skill/references/retro.md:35`: "Infra rounds are not rounds, per S4, and are excluded here too." -> Covered by plan (Change 7).
- `skill/references/stages.md:121`: `rounds=<real rounds, infra excluded>` -> Covered by plan (Change 4).

### 7. The fields of .dstack/state.json
- `skill/SKILL.md:24` and `skill/references/state.md:27-29` define state values and fields -> Covered by plan (Change 5).

VERDICT: REVISE


### Claude's response (revision 3)

Accepted, and how:
- A filed See it minor blocks Ship (correctness 1, operator 2): stages.md's What Ship accepts gains a truthful case. The flow stays `fail`, and Ship takes it only when every failed flow is a See it minor filed after the batch and the owner's yes at Ship names each one. New state field `stages.see.filed_minors`, and a new see line form in pr-evidence.md.
- What `rerun` means (correctness 2): `rerun` runs the plan's Flows again and does not decide applicability again. A lane whose See it was `not_applicable` has no flows, so the script prints `SEE_IT: unchanged (not_applicable)` and the merge-check reviewers judge the interaction (fixture o, G13). Routing is read from `routing.enabled` in the config; a missing or unreadable config counts as on (fixture n). The `--routing` flag is gone.
- No-batch branch (correctness 3, operator 3): the post-batch policy now applies "once the batch is settled (`none` or `gated`)", in every later numbered round, including one a merge of main forces.
- Proof command (correctness 4, operator 5): the full `npm run verify` now runs on Linux, which is WSL Ubuntu on this machine, where the baseline passes in full (above). Acceptance 6 says so. The Windows defect is pre-existing in files this lane does not touch, and is filed separately with the owner's yes.
- Freshness (operator 1): `git fetch origin main` and a live PR head comparison before the script, before merging main, and immediately before Ship.
- In-flight lanes (operator 4): the gate-rules.md intro says a lane that recorded a gate round before the rules reached the live skill finishes under the earlier rules, and records `stages.gate.rules`. The move's handoff lists those lanes.
- README.md:114 (Gemini): edited, pinned by verify.cjs, and three README bullets added.

Declined:
- Gemini's earlier plan files (`docs/plans/2026-09-12-*`, `2026-09-19-*`): they record what was planned then and are not live rules. The plan's Class section now says so.

## Round 3, Codex correctness (thread 01a29acf-3487-7a02-ac1f-9aeeebc49453, resumed)

Revision 3 resolves the filed See it failure handling and the full-suite proof prerequisite. The S3 edit, Git decision rule, Retro exclusion, and triage-label preservation remain sound. Three majors remain:

1. **Major: `docs/plans/2026-12-21-gate-rounds.md:73`: retaining `not_applicable` introduces an unchecked exemption.**  
   A lane’s earlier applicability decision does not establish applicability after integration. For example, main can introduce a screen that consumes the lane’s changed server behavior; the files remain disjoint, but their combination creates visible behavior neither branch demonstrated. The claim that main already had its own See it is neither required nor verified, and separate browser evidence would not demonstrate that interaction anyway.

   This also leaves `skill/SKILL.md:65` and `skill/references/stages.md:104` without an explicit exception to their applicability conditions. G6’s unconditional incoming-UI rerun guarantee at plan line 189 conflicts with the new exception.

   **Fix:** Reassess applicability for previously `not_applicable` lanes after integration; if applicable, supply flows or require the existing explicit owner waiver, and align the contracts and guarantees.

2. **Major: `docs/plans/2026-12-21-gate-rounds.md:122`: the record schema cannot represent the new output.**  
   The script now produces `SEE_IT: unchanged (not_applicable)`, and fixture o requires it. However, every successful check must append a `merge_checks` entry whose `see_it` field permits only `"carry" | "rerun"`. A session following the plan must either violate the schema or misrecord its decision.

   **Fix:** Add an explicit `unchanged` representation to the schema and test that this branch records the correct value and preserved applicability evidence.

3. **Major: `docs/plans/2026-12-21-gate-rounds.md:112`: the duplicate Gate instruction still excludes the no-batch case.**  
   Section 6 now correctly applies the later-minor policy when batch state is `none` or `gated` (line 97). But the planned edit to `stages.md` still says “after the batch round, majors only.” When the first PASS needs no batch, there is no batch round. A later BLOCK caused by integrating main therefore receives conflicting instructions: fix every finding under `stages.md`, or fix majors only under section 6. This leaves the earlier no-batch finding only partially resolved.

   **Fix:** Replace the Gate exception with the same `batch.state = none or gated` condition used in section 6.

Historical plan quotations need no edits; the new explanation correctly distinguishes them from live contracts. Neither `triage.cjs` nor `verify.cjs` needs another production outcome-row exclusion.

No files were modified.

VERDICT: REVISE

## Round 3, Codex operator (thread 01a29ad1-51a2-7743-b070-ff9ca45f18f1, resumed)

Revision 3 addresses the five round 2 findings in the plan text: freshness checks at line 58, truthful acceptance of filed See it minors at lines 100 and 115, the settled `none` branch at line 97, grandfathered lanes at lines 49 and 224, and a complete Linux proof path at lines 177–181 and 220. The earlier severity, reviewer-context, S3, demotion-visibility, and PR #5 fixes remain present.

Two new majors remain:

1. **Major: `not_applicable` is now preserved even when integration can make the lane visible.** [Plan:73](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:73>)  
   For example, the lane changes a backend helper used only by background processing, so See it correctly records `not_applicable`. Meanwhile, main adds a screen that consumes that helper’s output. The files are disjoint, so the merge qualifies for a check, but the combined change now affects a screen. This rule unconditionally preserves `not_applicable`.

   Main’s earlier screenshots exercised the old helper; they do not demonstrate the combined behavior. Reviewers checking interactions provide code review, not the browser evidence that the newly visible interaction requires. Fixture o and G13 would enforce this incorrect exemption.

   **Fix:** Preserve `not_applicable` only after confirming that integration does not change applicability; otherwise identify the affected flows and run See it, or obtain an explicit owner waiver.

2. **Major: the new script result cannot be represented faithfully in state.** [Plan:62](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:62>), [Plan:122](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:122>)  
   The script now emits `SEE_IT: unchanged (not_applicable)`, but `stages.gate.merge_checks[].see_it` still permits only `carry` or `rerun`. A normal backend lane therefore produces a decision that its required state record cannot store. Parallel or resumed sessions must invent a value or conflate preserved non-applicability with a carried browser pass.

   **Fix:** Add an explicit `unchanged` state value and define its relationship to `stages.see.state`, its applicability reason, and the prohibition on creating `carried_from` for evidence that never ran.

Minor clarification: line 58 should explicitly repeat `git fetch origin main` at each named checkpoint, rather than leave “first” open to interpretation.

No files were modified.

VERDICT: REVISE

## Round 3, Gemini breadth (fresh run, round 3 brief)

**1. S3 (infra rounds and merge checks are not rounds)**
- `skill/SKILL.md:51`: "Infra rounds do not count as rounds." Covered by the plan (Change 1 edits this).
- `skill/references/stages.md:160`: "Infra rounds do not count as rounds." Covered by the plan (Change 1 edits this canonical copy).
- `skill/references/class-rule.md:17`: "two consecutive real rounds..." The plan correctly notes this is consistent because merge checks are not "real rounds".
- `skill/references/routing.md:131`: "compares across rounds (S3)." The plan explicitly notes this is consistent.
- `skill/references/triage.md:9`: "S3 asked..." The plan explicitly notes this is consistent.
- `skill/scripts/triage.cjs:134`: "...so it is not a round" (about infra rounds). Consistent.

**2. A head change makes later stages stale (merge-check exception)**
- `skill/SKILL.md:24`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to `stale` and must run again." Covered by the plan (Change 2 adds the exception).
- `skill/references/state.md:29`: "Whenever the plan file or the branch head changes, every stage after the one that changed it is set to stale and must run again." Covered by the plan (Change 5 adds the exception).
- `skill/references/stages.md:95`: "Prove again (which marks Gate stale and re-runs)". Consistent, as a regular fix-commit Prove still marks Gate stale and is unaffected by the merge check exception.

**3. See it needs a gate PASS at the current head (now also a carried pass)**
- `skill/references/stages.md:104`: "Needs: `stages.gate.state = pass` at the current head". Covered by the plan (Change 4 adds the carried pass).
- `skill/references/stages.md:111`: "What Ship accepts from See it... `pass` at the current head..." Covered by the plan (Change 4 adds the two cases).
- `README.md:117`: "Ship still needs a clean gate PASS at the live head." Consistent, as a passed merge check is a gate PASS at the merge head.

**4. Every in-scope finding is fixed in the round (now: majors only after the batch round)**
- `skill/references/stages.md:95`: "fix every in-scope finding in the round (majors and minors)". Covered by the plan (Change 4 adds "; after the batch round, majors only").
- `skill/references/stages.md:99`: "... anything the diff breaks anywhere, including callers in untouched files, blocks ..." Covered by the plan (Change 4 closing summary edit).
- `README.md:117`: "...needs one fix pass with a 1-round gate..." Consistent, as the plan specifies the cap-hit draft's fix pass counts as the batch.

**5. What blocks, and how severity is decided**
- `skill/references/gate-rules.md:16`: "...is a finding and blocks." Covered by the plan (Change 3 edits line 15/16).
- `skill/references/gate-rules.md:18`: "Anything the diff breaks is in scope and blocks..." Covered by the plan (Change 3 edits this sentence).
- `README.md:114`: "Anything the diff breaks anywhere, including callers in files it does not touch, blocks." Covered by the plan (Change 7 edits this).
- `skill/references/triage.md:33`: "A finding the reviewer called a blocker is a major whatever the reading says." Consistent. The plan specifies Triage behavior (S8) is unchanged; the adjudicator makes the final call on whether a reviewer's major is actually a minor based on Section 7.

**6. How Ship's and Retro's round counts are made**
- `skill/references/stages.md:121`: Ship retro row: "rounds=<real rounds, infra excluded>". Covered by the plan (Change 4 edits this).
- `skill/references/retro.md:35`: "Infra rounds are not rounds, per S4, and are excluded here too." Covered by the plan (Change 8 adds merge checks).
- `skill/scripts/retro.cjs:174`: `joinOutcomes` skips infra rows. Covered by the plan (Change 9 updates `retro.cjs` to also skip `round === "merge"`).

**7. The fields of .dstack/state.json**
- `skill/references/state.md:15` (and others): Details the shape of the state file. Covered by the plan (Change 5 adds the new fields). No existing schema statements are left contradicting.

VERDICT: APPROVED


### Claude's response (revision 4)

Gemini APPROVED, so it does not run again unless revision 4 changes a rule it checked; revision 4 changes only the See it recheck, state values and one stages.md condition, which Codex reviews.

Accepted, and how:
- Keeping `not_applicable` (correctness 1, operator 1): replaced. A lane whose See it was `not_applicable` now gets `SEE_IT: recheck`, never `carry`. See it decides applicability again at the merge head by its own rule, and the merge-check reviewers are also asked whether main's incoming change makes the lane's change visible on any screen. A yes from either makes See it apply, with flows from a plan revision (owner's yes) or the existing owner waiver. Fixtures o and p, G13 rewritten; G6 now names lanes with See it evidence.
- State cannot hold the new value (correctness 2, operator 2): `merge_checks[].see_it` is `carry`, `rerun` or `recheck`. `carried_from` is written only on `carry`. The state.md stale exception marks See it stale on `rerun` or `recheck`.
- stages.md's Gate exception (correctness 3): it now uses the same condition as section 6, "once the batch is settled (`none` or `gated`)", and verify.cjs pins it.
- Fetch at each checkpoint (operator minor): the sentence now runs `git fetch origin main` at each of the three points.

## Round 4, Codex correctness (thread 01a29acf-3487-7a02-ac1f-9aeeebc49453, resumed)

No remaining major findings. Revision 4 resolves the earlier issues in the plan text:

- Lines 73 and 113 require reassessing previously `not_applicable` lanes, with flows or an explicit owner waiver when verification becomes applicable.
- Lines 120–122 consistently represent `recheck` and invalidate See it evidence appropriately.
- Lines 97 and 112 use the same settled-batch condition, covering both `none` and `gated`.

The S3 replacement preserves identical canonical copies and changes no other stop-rule text. The Git decision rule covers the requested history and file edge cases. Retro’s exclusions and labels remain consistent, and the Linux proof procedure addresses the Windows baseline limitation.

I found no new major contradiction or unprovable guarantee. No files were modified.

VERDICT: APPROVED

## Round 4, Codex operator (thread 01a29ad1-51a2-7743-b070-ff9ca45f18f1, resumed)

The round 3 findings are resolved in the plan text:

- Line 73 requires an applicability recheck, with flows or an explicit waiver when integration makes the lane visible.
- Lines 120–124 consistently represent `recheck`, invalidate See it, and prohibit carrying nonexistent evidence.
- Line 58 explicitly fetches at all three checkpoints.
- Line 112 also fixes the duplicate Gate instruction for `batch.state = none`.

One major remains in the earlier activation fix.

**Major: grandfathering misses a lane whose first Gate is already running.** [Plan:49](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:49>), [Plan:225](<C:/Users/Owner/Desktop/Claude Code Projects/dstack-gate-rounds/docs/plans/2026-12-21-gate-rounds.md:225>)

The cutoff covers lanes that **recorded** a round before activation. But `skill/references/stages.md:85` records the outcome when the round ends; nothing requires recording its rules revision before dispatch.

A session can start its first Gate under the old rules, remain running while the live junction changes, then record its first PASS afterward. It misses grandfathering despite having executed the old process. Its next stage reads the new rules, with the first-PASS batch decision already missed and no `batch` state. This recreates the mixed-rules handoff the earlier finding identified.

**One-line fix:** Grandfather every lane whose Gate has **started** before activation, including unfinished first rounds, and record its rules revision before reviewer dispatch.

No other majors found. No files were modified.

VERDICT: REVISE

While round 4 ran, the plan's proof section was corrected to the finished Windows baseline (43 passed, 2 failed, 21 minutes); no rule changed.

### Claude's response (revision 5)

Accepted (operator 1): the cutoff is now when Gate starts, not when a round is recorded. Gate writes `stages.gate.rules: "2026-12-21"` before dispatching the first reviewer of a lane's first round. A lane with any gate round started or recorded and no stamp follows the earlier rules to the end, which covers a first round still running when the live skill moves. state.md defines the field; the Risks line on the move says the same.

Correctness approved revision 4; revision 5 changes only this cutoff, and both Codex passes review it in round 5, the last round under MAX_ROUNDS=5.

## Round 5, Codex correctness (thread 01a29acf-3487-7a02-ac1f-9aeeebc49453, resumed)

No remaining major findings.

Revision 5 resolves the activation issue in the plan text: lines 49 and 126 require the rules stamp before first reviewer dispatch and prohibit adding it to an already-started unstamped lane. Line 225 explicitly includes unfinished first rounds.

Earlier fixes remain intact: identical canonical S3 edits, conservative Git decisions, consistent See it transitions, settled-batch handling, correct Retro exclusions and labels, and a supported full-proof environment. I found no new correctness contradiction or unprovable guarantee.

No files were modified.

VERDICT: APPROVED

## Round 5, Codex operator (thread 01a29ad1-51a2-7743-b070-ff9ca45f18f1, resumed)

No remaining major findings.

The activation fix is present in the plan itself: lines 49, 126, and 225 stamp the rules version before reviewer dispatch and grandfather lanes whose first Gate is still running.

The earlier fixes remain consistent: head-specific approval, repeated freshness checks, S3 counting, batch and cap-hit handling, See it rechecks and waivers, PR-body demotion evidence, and PR #5 reconciliation. I found no new major introduced by revision 5.

No files were modified.

VERDICT: APPROVED

## Result

Converged in 5 rounds on revision 5: Codex correctness APPROVED (rounds 4 and 5), Codex operator APPROVED (round 5), Gemini breadth APPROVED (round 3, on revision 3; revisions 4 and 5 changed only the See it recheck, state values, one stages.md condition and the rules stamp, which both Codex passes reviewed). Next: the owner's yes (S1), then Build.

## Act 3: Build

Owner's yes on revision 5 (7a4cc8b): "ok", 2026-12-22T01:01Z. Built by Codex (`gpt-6.1-sol`, medium effort) in three phases in one session, one commit each. Codex ran with `-s workspace-write`, because auto mode refuses `--yolo`. The first Phase A launch (2026-12-22T01:03Z) hit Codex's usage limit and changed nothing; it was relaunched once the owner said Codex was ready.

### Phase A: the written major (section 1 wording, section 7)

Codex thread 01a29c02-9cf1-7971-9176-70119b7d9567. Changed README.md, gate-rules.md (title, intro with the rules stamp, section 1's two sentences, section 7), stages.md (closing summary), state.md (`stages.gate.rules`), pr-evidence.md (`## Majors recorded as minor`), retro.md (question 3), retro.test.cjs (adjudicated row fixture), verify.cjs (five whole-sentence pins).

Codex's report: each pin fails when one word in it changes (nine single-word mutations), and the adjudication fixture fails when Retro groups by `adjudicated`. Its proof run failed exec fixture R4c inside its sandbox, and its WSL attempt was refused by the sandbox.

Claude's verdict: diff read in full, in scope, no em dashes. Outside the sandbox on Windows: verify OK, route 42/42, triage 17/17, retro 37/37, exec 18/18 (so R4c was a sandbox artifact). Full `npm run verify` in WSL Ubuntu: every suite OK, gate-rules 45 passed 0 failed, exit 0 in 69 s. Accepted. Two README consistency edits ("four rules", the verify sentence) carried into Phase C.

### Phase B: one minors batch (section 6)

Same Codex thread, resumed. Changed gate-rules.md (section 6), stages.md (On BLOCK's settled-batch exception, the On PASS pointer, the filed See it minor case in What Ship accepts), state.md (`stages.gate.batch`, `stages.see.filed_minors`), pr-evidence.md (the accepted-minor see line, `## Minors filed after the batch`), README.md (one bullet), verify.cjs (six whole-sentence pins).

Codex's report: each of the six pins fails when one word in it changes. Exec R4c failed again inside its sandbox only.

Claude's verdict: diff read in full, matches the plan's section 6 text, in scope, no em dashes. Windows: verify OK, exec 18/18. Full `npm run verify` in WSL: every suite OK, gate-rules 45 passed 0 failed, exit 0 in 69 s. Accepted. The On PASS line's missing full stop carried into Phase C.

### Phase C: main merges get a merge check (section 5, S3, merge-check.cjs)

Same Codex thread, resumed. Changed SKILL.md (S3, the stale sentence's pointer), stages.md (S3, See it Needs, the rerun and recheck sentence, the carried pass in What Ship accepts, Ship's rounds, the On PASS full stop), gate-rules.md (section 5, the scripts list), state.md (the stale exception, `merge_checks`, `carried_from`, the S3 note), pr-evidence.md (gate and see line forms), retro.md (question 5), retro.cjs (merge rows skipped), retro.test.cjs (merge fixture), verify.cjs (Phase C pins, `node --check` on the new script), package.json, README.md (merge check bullet, "four rules ... and three more", the verify sentence). New: merge-check.cjs (166 lines) and merge-check.test.cjs (fixtures a to p in throwaway repositories with no user git configuration).

Codex's report: every guarantee G1 to G13 seen to fail under its mutation, plus each new pin under a one-word change. Clarifications it reports: merge-check runs with the lane root as the working directory, by absolute path to the installed script; a See it state other than pass, fail or not_applicable gives `rerun (no See it evidence: <state>)`, the uncertainty-routes-up reading where the plan is silent.

Claude's verdict: script and fixtures read in full. Every git call is an argument list; every doubt is `round`; carry only with routing explicitly off; fixtures (c), (f), (i), (j) are built so only the intended check catches them. Windows: verify OK (SKILL.md 1680 words), retro 38/38, exec 18/18, merge-check 16/16 on git 2.53. Full `npm run verify` in WSL: every suite OK, merge-check 16/16 on git 2.43, gate-rules 45 passed 0 failed, exit 0 in 72 s. No em dashes. Accepted. Prove runs the mutations again, by Claude.

## Act 4: Gate

### Round 1 at 54b5f84: BLOCK, 8 majors (7 distinct ideas), 1 minor

Codex correctness BLOCK (3 majors), Codex operator BLOCK (5 majors, 1 minor), Gemini breadth PASS (no other instance; searched round counting, S3 copies, staleness, What Ship accepts, "blocks", "is a major"). Every finding checked against the source and confirmed. Findings, class-rule answers and follow-ups are on the PR (issue comment 8148716259). Follow-ups: #1 (retro --collect head), #6 (reviewer-run.sh on Windows), install.sh verifying the source rather than the copy.

### Fix round 1 (Codex, same thread)

merge-check.cjs: `stages.gate.head` must be a full sha equal to the resolved lane head, never resolved through git; See it evidence must be at the lane head, and a `fail` counts only with every failed flow in `stages.see.filed_minors`; both path diffs pass `--ignore-submodules=none --no-relative`; an incoming change to the `--config` file reruns See it. Docs: the command names the installed skill's path; `fail` joins both allowed-state lists (pinned); the PR Gate line has separate forms for no merge check yet, passed, not needed, and turned into a round; `stages.gate.batch` fields per state. verify.cjs skips the README pin when the README is absent. Fixtures (q), (r), (s) and two new cases in (l). Codex saw (q) fail before the submodule flag.

### Fix round 2 (Codex, same thread)

gate-rules.test.sh: five checks that run verify.cjs from a skill-only copy (no README, reaches its report, exit 1) and from a copy with a changed README pin. Codex saw three fail with the guard removed. The pr-evidence sentence about merge-check clauses moved out of the template.

Claude's verdict: both diffs read in full; in scope; no em dashes. `--no-relative` is defensive (the script runs from the lane root, where it changes nothing) and carries no guarantee. WSL `npm run verify` exit 0 in 73 s: merge-check 19 of 19, gate-rules 50 of 50, exec 18 of 18. Prove: 42 mutations (the original 33, three re-anchored, plus G14 to G20), 42 seen to fail, tree restored byte for byte. Both Codex fix rounds are spent; any later fix is Claude's.

### Round 2 at da5cce5: BLOCK, 8 majors (5 distinct ideas)

Codex correctness BLOCK (3 majors), Codex operator BLOCK (5 majors), Gemini breadth PASS (no copy of a round 1 finding left unpatched). Both Codex sessions: round 1 findings 1, 2, 4, 6, 7 and the batch-shape minor closed; 3, 5 and 8 only partly closed. Codex 1 to 3 are operator 1, 2 and 4. Every finding checked against the source and confirmed: the config path compared as typed (`././` and `..` forms miss); a See it fail checked by count, so one flow filed twice passes for two; the converted merge check's PR line starts with `pass`; the new ledger command at gate-rules.md:142 is a bare `retro.cjs`; the batch round's own findings had no rule. S3: 7 distinct, then 5, so the count fell. Findings, class-rule answers and follow-ups are in the PR comment.

### Fix after round 2 (Claude, because both Codex fix rounds were spent)

merge-check.cjs: the CLI places the config file in the lane by its repository path, as written and with links resolved, from `git rev-parse --show-toplevel`; a config it cannot place reruns See it; an incoming path equal to either path, or to a folder above it, reruns See it, compared without regard to case. A fail counts only when `failed_flows` holds one name per failed flow and `filed_minors` names each of them exactly once. Three guards were left out because no fixture could ever see them fail (a separate duplicate check on failed names, an empty-name check on that side, and output-shape checks inside the git call's try). Docs: state.md and stages.md gain `failed_flows`; pr-evidence.md's converted form starts with `block`; gate-rules.md:142 and stages.md's Ship line (which this PR had already edited) call `node "<skill>/scripts/retro.cjs"` from the lane root; section 6 and stages.md On BLOCK cover the batch round's own findings. The class rule also found that gate-rules section 5 step 7 never described what the round 1 fixes taught the script (evidence at the lane head, the config file rerun), so step 7 now does. verify.cjs pins every changed sentence; its producer check accepts the quoted script path.

Claude's verdict: diff read in full; in scope; no em dashes. Windows: verify OK, route 42/42, triage 17/17, retro 38/38, exec 18/18, merge-check 20/20 (the symlink form is skipped with a note: Windows refuses symlinks here). WSL: full `npm run verify` exit 0, merge-check 20/20 with the symlink form checked, gate-rules 50/50.

Prove on the fix: 72 mutations, 72 seen to fail as expected, 0 markers left. One sub-mutation, G18k (drop the empty top-level guard), first stayed green: the helper test asked from a temporary folder, where an empty git answer places nothing anyway. A check asked from the folder that holds the file was added, and G18k then failed as expected. The mutation runs' WSL commands now keep temporary files in the WSL home and wait for the boot-time /tmp cleanup, as the full proof already did, after that cleanup failed one baseline (the reviewer-run stdin replay check, which passes on its own).

### Round 3 at 22961a0: BLOCK, 4 majors (4 distinct ideas)

Codex correctness BLOCK (1 major), Codex operator BLOCK (3 majors), Gemini breadth PASS (no copy of a round 2 finding left unpatched). Both Codex sessions say all five round 2 findings are closed. The four majors are new and do not overlap: (1) placing the config file swallows a git error and turns it into a See it rerun while the merge check can still pass, against section 5 step 6; (2) only the written path and the final target are compared, so main repointing the middle link of a chain, or a folder link, changes the config the lane reads while the script carries See it; (3) the `<skill>` example uses `~`, which a shell does not expand inside the quoted commands; (4) `MERGE_CHECK: none` has no steps, and the evidence rule forbids its clause. S3: 5 to 4, fell. The class rule found one more: on `none` the script still prints `SEE_IT: rerun (incoming paths unknown)`. Comment: https://github.com/DevinRobinson1/dstack/pull/7#issuecomment-8157607083

### Fix after round 3 (Claude, because both Codex fix rounds were spent)

merge-check.cjs places the config file only when the system reaches it by the path as written, so a link to the file, a chain, a folder link or `..` after a link reruns See it. A failed or unreadable lane-top call is a round (git error), as section 5 step 6 says. On `none`, the See it line is `not checked`. gate-rules.md writes the skill path with `$HOME`, adds the On `none` steps, and pr-evidence.md allows the "not needed" clause after exit 3. New fixtures (u) and (v), message checks in (t), pins in verify.

Prove on the fix (13835ee): 89 mutations, 89 seen to fail as expected, 0 markers left. WSL: full `npm run verify` exit 0, merge-check 22/22, gate-rules 50/50.

### Round 4 at 13835ee: BLOCK, 3 majors (2 distinct ideas), 1 minor

Codex correctness BLOCK (2 majors, 1 minor), Codex operator BLOCK (1 major, the same idea as the correctness reviewer's first), Gemini breadth PASS (no copy of a round 3 finding left unpatched). All reviewers say round 3 findings 1, 3 and 4 are closed; both Codex sessions say finding 2 (links on the config path) is only partly closed. Both majors checked against the source and confirmed: (1) equal paths do not prove that no link was followed: on Linux, `ldir/../dstack.config.json` with `ldir -> sub` resolves to the place the written path names, so it was placed, and main could repoint `ldir`; (2) a UI folder that is a git submodule changes as the single path `client`, which `startsWith("client/")` misses. Minor: gate-rules.md:119 did not document the `<rev> (unresolved)` form. S3: 4 to 2, fell. Comment: https://github.com/DevinRobinson1/dstack/pull/7#issuecomment-8161675329

### Fix after round 4 (Claude, because both Codex fix rounds were spent)

merge-check.cjs places nothing for a `--config` path with any `..` part, on every system, so See it reruns. The UI test matches the UI folder itself, a path inside it, or a folder above it, without regard to case; a prefix that names no folder counts every incoming path. gate-rules.md step 7 says both, and line 119 documents the unresolved form. verify.cjs pins the changed sentences. Fixture (v) covers a same-depth link, a plain `sub/..`, an absolute and a backslash `..`; (r) expects `..` forms to rerun as not placed and places a subfolder path; new fixtures (w), (x) and (y) cover the UI folder. Commits 3d4be1e and 17598c3.

Prove on the fix: 101 mutations, 101 seen to fail as expected, 0 markers left. The `..` refusal made two old sub-mutations unreachable: G24c (`..` after a link resolved by hand) moved to G27, and G18c was re-anchored on a subfolder path with no `..`. New: G27 (a `..` part places nothing, 3), G28 (the UI folder match, 7), G29 (pins, 3). One sub-mutation, G18m (the folder above the lane is outside it), first stayed green on 3d4be1e: its only case was written as `..`, which the new guard already refuses. Fixture (t) now also names that folder as an absolute path (17598c3), and G18m then failed as expected. WSL: full `npm run verify` exit 0, merge-check 25/25, gate-rules 50/50. Windows: merge-check 25/25.


### Round 5 at d38e5ff: BLOCK, 2 majors (1 distinct idea)

Codex correctness BLOCK (1 major), Codex operator BLOCK (1 major, the same idea), Gemini breadth BLOCK (2 majors, 1 minor, all outside the diff). Both Codex sessions say every round 4 finding is closed. The major, checked against the source and confirmed: the UI folder was compared as typed after only a trailing slash was dropped, so `--ui-prefix ./client/` (or `client//web/`) matched no incoming path and See it was carried across a UI change. Gemini's findings are the See it skip test with routing off, "touches nothing under `client/`" (SKILL.md:65, stages.md:106, pr-evidence.md:21), identical on main 85f9272 and deciding a question this PR does not change: kept at the reviewer's severity, filed as #8, not counted under S3. S3: 2 to 1, fell. Comment: https://github.com/DevinRobinson1/dstack/pull/7#issuecomment-8168349071

### Fix after round 5 (Claude, because both Codex fix rounds were spent)

merge-check.cjs reads the UI folder the way git writes a repository path (`uiFolder()`): backslashes are separators, and `.` parts, repeated slashes and a trailing slash name the same folder; `.` is the whole lane. On the command line an absolute path or a `..` part is a usage error (exit 2, nothing on stdout); inside `decide()` such a folder counts every incoming path. gate-rules.md section 5 says so and verify.cjs pins the sentence. New fixtures (z) (spellings, command line) and (z2) (outside the lane and `.`, with an incoming path under no UI folder). Commit 2d3aa9a.

Prove on the fix: 110 mutations, 110 seen to fail as expected, 0 markers left. G28d (the trailing-slash line) was dropped because `uiFolder()` replaces it. New: G30 (each guard in `uiFolder()` and the command-line refusal, 9), G31 (the new sentence's pin). WSL: full `npm run verify` exit 0, merge-check 27/27, gate-rules 50/50. Windows: merge-check 27/27.

### Round 6 at c8f52e8: BLOCK, 1 major (1 distinct idea)

Codex correctness PASS, Codex operator BLOCK (1 major), Gemini breadth PASS (1 minor). Both Codex sessions say round 5's finding is closed. The major, checked against the text and confirmed: section 6 makes S3 apply in the batch round and every later round, and S3 counted every comparison where the count did not fall, including 0 to 0. So a first PASS, a passing batch round and one passing round forced by a merge of main would stop a passing lane. Gemini's minor, also confirmed and in scope: the config example's copy of S3 said only infrastructure rounds do not count, leaving out merge checks, which this PR added to S3. Its follow-up (`appliesWhenChanged: ["client/"]`) was added to #8. The class rule was answered on the PR before the first edit. S3: 1 to 1, did not fall (the first such comparison). Comment: https://github.com/DevinRobinson1/dstack/pull/7#issuecomment-8169942228

### Fix after round 6 (Claude, because both Codex fix rounds were spent)

Both canonical copies of S3 (SKILL.md, stages.md) gain one sentence: "A round with no in-scope major is never a comparison where the count did not fall." class-rule.md and the config example say the same in their own words, and the config example now also names merge checks. verify.cjs pins the new sentence in both copies. No script computes S3, so the pin and the byte-identical stop-rule check are what can fail. SKILL.md is now 1697 words against verify's 1700 limit. Commit 4fadeb1.

Prove on the fix: 112 mutations, 112 seen to fail as expected, 0 markers left. New: G32 (the sentence changed in both copies, and dropped from one copy only). WSL: full `npm run verify` exit 0, merge-check 27/27, gate-rules 50/50. Windows: merge-check 27/27.
