#!/usr/bin/env bash
# Fixtures for reviewer-run.sh and cap-draft.sh. No network, no model CLI, no gh.
# Fake reviewers are short bash snippets; a fake gh on PATH stands in for GitHub.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
RR="$HERE/reviewer-run.sh"
CD="$HERE/cap-draft.sh"
T=$(mktemp -d "${TMPDIR:-/tmp}/dstack-gate-rules-test.XXXXXX")
trap 'rm -rf "$T"' EXIT
pass=0; fail=0
ok()   { pass=$((pass+1)); echo "  ok   $1"; }
bad()  { fail=$((fail+1)); echo "  FAIL $1"; }
check() { local name=$1; shift; if "$@"; then ok "$name"; else bad "$name"; fi; }
has() { grep -qF -- "$2" "$1"; }

# Copy-install verifier checks.
echo "verify.cjs copy installs"
mkdir -p "$T/copy" "$T/with-readme"
cp -R "$HERE/.." "$T/copy/skill"
out=$(node "$T/copy/skill/scripts/verify.cjs" 2>&1); rc=$?
check "a skill-only copy reaches the missing-config report" grep -qF 'dstack.config.example.json: missing' <<<"$out"
check "a skill-only copy reports no ENOENT" bash -c '! grep -qF ENOENT <<<"$1"' _ "$out"
check "a skill-only copy reports no README.md problem" bash -c '! grep -qF README.md <<<"$1"' _ "$out"
check "a skill-only copy exits normally with problems, exit 1" test "$rc" = 1

cp -R "$T/copy/skill" "$T/with-readme/skill"
printf '%s\n' 'Anything the diff breaks anywhere, including callers in files it does not touch, is in scope, and blocks when it is a minor.' > "$T/with-readme/README.md"
out=$(node "$T/with-readme/skill/scripts/verify.cjs" 2>&1); rc=$?
check "a present README with one changed word still fails its pin" grep -qF '../README.md: missing required text' <<<"$out"
# End copy-install verifier checks.

echo "reviewer-run.sh"
out=$(bash "$RR" --reviewer grok -- bash -c 'echo "VERDICT: APPROVE"' 2>/dev/null); rc=$?
check "a verdict on the first attempt ends after 1 attempt" grep -q 'outcome=verdict reason=completed attempts=1' <<<"$out"
check "a verdict exits 0" test "$rc" = 0

out=$(bash "$RR" --reviewer codex -- bash -c 'echo nothing' 2>/dev/null); rc=$?
check "no verdict line is retried once, then recorded no-verdict" grep -q 'outcome=no-verdict reason=no-verdict-line attempts=2' <<<"$out"
check "no verdict still exits 0 so the round continues" test "$rc" = 0

start=$(date +%s)
out=$(bash "$RR" --reviewer grok --limit-seconds 2 --poll-seconds 1 --grace-seconds 2 -- bash -c 'sleep 300 & sleep 300' 2>/dev/null); rc=$?
elapsed=$(( $(date +%s) - start ))
check "a hung reviewer is killed at the wall-clock limit and retried once" grep -q 'outcome=no-verdict reason=wall-clock-timeout attempts=2' <<<"$out"
check "two 2s attempts finish in under 20s of wall clock (took ${elapsed}s)" test "$elapsed" -lt 20
check "timeout exits 0 so the round continues" test "$rc" = 0
check "no child of the hung reviewer survives" bash -c '! pgrep -f "^sleep 300" >/dev/null'

out=$(bash "$RR" --reviewer c --limit-seconds 2 --poll-seconds 1 --grace-seconds 1 -- bash -c 'trap "" TERM; sleep 301 & wait' 2>/dev/null)
check "a reviewer that ignores TERM is killed with KILL" bash -c '! pgrep -f "^sleep 301" >/dev/null'

echo 0 > "$T/n"
out=$(bash "$RR" --reviewer g -- bash -c 'n=$(cat "$1"); n=$((n+1)); echo $n > "$1"; [ $n -ge 2 ] && echo "VERDICT: APPROVE"' _ "$T/n" 2>/dev/null)
check "a retry that gives a verdict is recorded as a verdict, 2 attempts" grep -q 'outcome=verdict reason=completed attempts=2' <<<"$out"

printf 'THE DIFF\n' | bash "$RR" --reviewer g --out "$T/o.txt" -- bash -c 'cat' >/dev/null 2>&1
check "stdin prompt is replayed on the retry" test "$(grep -c 'THE DIFF' "$T/o.txt")" = 2

echo "ARG PROMPT" > "$T/p.txt"
out=$(bash "$RR" --reviewer g --prompt-file "$T/p.txt" -- bash -c 'echo "got=$1"; echo "VERDICT: PASS"' _ @PROMPT@ 2>/dev/null)
check "@PROMPT@ argument is replaced by the prompt file" grep -q 'got=ARG PROMPT' <<<"$out"

out=$(DSTACK_REVIEWER_WALL_SECONDS=123 bash "$RR" --reviewer g -- bash -c 'echo VERDICT: PASS' 2>/dev/null)
check "limit comes from DSTACK_REVIEWER_WALL_SECONDS" grep -q 'limit_seconds=123' <<<"$out"
out=$(env -u DSTACK_REVIEWER_WALL_SECONDS bash "$RR" --reviewer g -- bash -c 'echo VERDICT: PASS' 2>/dev/null)
check "default limit is 2700s (45 min)" grep -q 'limit_seconds=2700' <<<"$out"

bash "$RR" --reviewer x -- dstack-no-such-reviewer >/dev/null 2>&1; rc=$?
check "a missing reviewer command exits 3" test "$rc" = 3
bash "$RR" --limit-seconds abc -- true >/dev/null 2>&1; rc=$?
check "a non-numeric limit is a usage error, exit 2" test "$rc" = 2

echo "cap-draft.sh"
H=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
cat > "$T/rep.md" <<'REP'
GROK_LAST_VERDICT: approve
CAP_FINDINGS_ALL_NARROW: yes
OPEN_BLOCKER_CRITICAL_COUNT: 0
OPEN_SCHEMA_OR_SECURITY_COUNT: 0
FINAL_HEAD: aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
FINAL_GATE: BLOCK
STOP_REASON: cap-reached
REP
cat > "$T/body.md" <<'BODY'
## Claim
x

## Must-fix before merge
- Codex: narrow edge case at foo.ts:10, suggested fix: guard the null

Opened under the cap-hit rule: the gate hit its review cap (FINAL_GATE BLOCK, STOP_REASON cap-reached), Grok's last verdict was approve, and only narrow Codex findings remain. It needs one fix pass with a 1-round gate, and must not merge until that fix pass passes.
BODY
mut() { sed "$2" "$T/$1" > "$T/$1.m"; echo "$T/$1.m"; }

out=$(bash "$CD" --report "$T/rep.md" --pr-body "$T/body.md" --head $H); rc=$?
check "cap-reached, Grok approve, narrow only, zero blockers: CAP_DRAFT yes" test "$out" = "CAP_DRAFT: yes"
check "yes exits 0" test "$rc" = 0

out=$(bash "$CD" --report "$(mut rep.md 's/^GROK_LAST_VERDICT: approve/GROK_LAST_VERDICT: none/')" --pr-body "$T/body.md" --head $H); rc=$?
check "Grok gave no verdict: CAP_DRAFT no" grep -q "^CAP_DRAFT: no (GROK_LAST_VERDICT is 'none'" <<<"$out"
check "no exits 1" test "$rc" = 1
out=$(bash "$CD" --report "$(mut rep.md 's/^GROK_LAST_VERDICT: approve/GROK_LAST_VERDICT: changes/')" --pr-body "$T/body.md" --head $H)
check "Grok changes-required: CAP_DRAFT no" grep -q '^CAP_DRAFT: no' <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md 's/^GROK_LAST_VERDICT: approve/GROK_LAST_VERDICT: APPROVED/')" --pr-body "$T/body.md" --head $H)
check "GROK_LAST_VERDICT APPROVED in capitals counts as approve" test "$out" = "CAP_DRAFT: yes"
out=$(bash "$CD" --report "$(mut rep.md 's/^CAP_FINDINGS_ALL_NARROW: yes/CAP_FINDINGS_ALL_NARROW: no/')" --pr-body "$T/body.md" --head $H)
check "findings not all narrow: CAP_DRAFT no" grep -q '^CAP_DRAFT: no' <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md 's/^OPEN_BLOCKER_CRITICAL_COUNT: 0/OPEN_BLOCKER_CRITICAL_COUNT: 1/')" --pr-body "$T/body.md" --head $H)
check "an open blocker or critical: CAP_DRAFT no" grep -q 'OPEN_BLOCKER_CRITICAL_COUNT is 1' <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md 's/^OPEN_SCHEMA_OR_SECURITY_COUNT: 0/OPEN_SCHEMA_OR_SECURITY_COUNT: 2/')" --pr-body "$T/body.md" --head $H)
check "an open schema or security finding: CAP_DRAFT no" grep -q 'OPEN_SCHEMA_OR_SECURITY_COUNT is 2' <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md '/OPEN_SCHEMA_OR_SECURITY_COUNT/d')" --pr-body "$T/body.md" --head $H)
check "a missing count line: CAP_DRAFT no" grep -q "OPEN_SCHEMA_OR_SECURITY_COUNT is 'missing'" <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md 's/^STOP_REASON: cap-reached/STOP_REASON: grok-held/')" --pr-body "$T/body.md" --head $H)
check "another stop reason: CAP_DRAFT no" grep -q "STOP_REASON is 'grok-held'" <<<"$out"
out=$(bash "$CD" --report "$(mut rep.md 's/^FINAL_GATE: BLOCK/FINAL_GATE: PASS/; s/^STOP_REASON: cap-reached/STOP_REASON: none/')" --pr-body "$T/body.md" --head $H)
check "a PASS is not a cap-hit draft" grep -q '^CAP_DRAFT: no' <<<"$out"
out=$(bash "$CD" --report "$T/rep.md" --pr-body "$T/body.md" --head bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb)
check "FINAL_HEAD differs from HEAD: CAP_DRAFT no" grep -q 'does not match head' <<<"$out"
out=$(bash "$CD" --report "$T/rep.md" --pr-body "$T/body.md")
check "no --head: CAP_DRAFT no" grep -q 'no --head given' <<<"$out"
out=$(bash "$CD" --report "$T/rep.md" --head $H)
check "no PR body: CAP_DRAFT no" grep -q 'no --pr-body given' <<<"$out"
printf '## Must-fix before merge\n\n## Other\n- x\n\nOpened under the cap-hit rule\n' > "$T/nobody.md"
out=$(bash "$CD" --report "$T/rep.md" --pr-body "$T/nobody.md" --head $H)
check "an empty Must-fix section does not borrow bullets from the next section" grep -q "no '## Must-fix before merge' section" <<<"$out"
out=$(bash "$CD" --report "$T/rep.md" --pr-body "$(mut body.md '/Opened under the cap-hit rule/d')" --head $H)
check "body missing the cap-hit sentence: CAP_DRAFT no" grep -q 'missing the sentence' <<<"$out"
out=$(bash "$CD" --report "$T/rep.md" --pr-body "$(mut body.md '$ a The gate passed.')" --head $H)
check "body claiming the gate passed: CAP_DRAFT no" grep -q 'claims the gate passed' <<<"$out"
bash "$CD" >/dev/null 2>&1; rc=$?
check "no report is a usage error, exit 2" test "$rc" = 2

echo "cap-draft.sh --apply, with a fake gh"
mkdir -p "$T/bin"
cat > "$T/bin/gh" <<'GH'
#!/usr/bin/env bash
# Fake gh: records calls, answers from files in $FAKE_GH.
echo "$*" >> "$FAKE_GH/calls"
case "$1 $2" in
  "pr view") cat "$FAKE_GH/isDraft" ;;
  "label list") cat "$FAKE_GH/labels" 2>/dev/null ;;
  "label create") [ -f "$FAKE_GH/create_fails" ] && { echo "HTTP 403: label create denied" >&2; exit 1; }; echo "$3" >> "$FAKE_GH/labels" ;;
  "pr edit")
    if [[ " $* " == *" --add-label "* ]] && [ -f "$FAKE_GH/add_fails" ]; then echo "HTTP 403" >&2; exit 1; fi ;;
esac
exit 0
GH
chmod +x "$T/bin/gh"
reset_fake() { rm -rf "$T/gh"; mkdir -p "$T/gh"; : > "$T/gh/calls"; echo true > "$T/gh/isDraft"; cp "$T/body.md" "$T/apply-body.md"; }
run_apply() { PATH="$T/bin:$PATH" FAKE_GH="$T/gh" bash "$CD" --report "$1" --pr-body "$T/apply-body.md" --head $H --apply --pr 7 --repo example/repo 2>&1; }

reset_fake
out=$(run_apply "$T/rep.md"); rc=$?
check "apply on a yes creates the missing label" grep -q '^label create needs-fix-pass' "$T/gh/calls"
check "apply adds needs-fix-pass to the PR" grep -q '^pr edit 7 -R example/repo --add-label needs-fix-pass' "$T/gh/calls"
check "apply reports the label applied, exit 0" bash -c 'grep -q "LABEL: needs-fix-pass applied" <<<"$1" && [ "$2" = 0 ]' _ "$out" "$rc"
check "apply never creates, readies or merges a PR" bash -c '! grep -qE "^pr (create|ready|merge)" "$1"' _ "$T/gh/calls"

reset_fake; echo needs-fix-pass > "$T/gh/labels"
run_apply "$T/rep.md" >/dev/null
check "an existing label is not created again" bash -c '! grep -q "^label create" "$1"' _ "$T/gh/calls"

reset_fake; touch "$T/gh/create_fails"
out=$(run_apply "$T/rep.md"); rc=$?
check "label creation refused: LABEL failed" grep -q 'LABEL: failed (label create failed' <<<"$out"
check "label creation refused: note added to the body file" has "$T/apply-body.md" "Label needs-fix-pass could not be applied"
check "label creation refused: exits 1" test "$rc" = 1

reset_fake; echo false > "$T/gh/isDraft"
out=$(run_apply "$T/rep.md"); rc=$?
check "a PR that is not a draft gets no label" bash -c 'grep -q "is not a draft" <<<"$1" && ! grep -q "add-label" "$2"' _ "$out" "$T/gh/calls"

reset_fake
out=$(run_apply "$(mut rep.md 's/^GROK_LAST_VERDICT: approve/GROK_LAST_VERDICT: none/')"); rc=$?
check "apply with CAP_DRAFT no calls gh not at all" bash -c '[ ! -s "$1" ] && [ "$2" = 1 ]' _ "$T/gh/calls" "$rc"

echo
echo "Dstack gate-rules fixtures: $pass passed, $fail failed"
[ "$fail" = 0 ]
