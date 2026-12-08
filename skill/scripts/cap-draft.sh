#!/usr/bin/env bash
# Decide whether the cap-hit rule lets a DRAFT PR open, check its body, and
# optionally add the needs-fix-pass label to an existing draft PR.
#
# The rule (owner, 8 December 2026): when a gate hits its review cap, Grok's
# last verdict is approve, and only narrow Codex findings remain, open the
# DRAFT PR anyway with those findings listed as must-fix before merge.
#
# Usage:
#   cap-draft.sh --report FILE [--pr-body FILE] [--head SHA]
#   cap-draft.sh --report FILE --pr-body FILE [--head SHA] --apply --pr N [--repo OWNER/NAME]
#
# Report lines read (last occurrence wins):
#   FINAL_GATE, STOP_REASON, FINAL_HEAD, GROK_LAST_VERDICT,
#   CAP_FINDINGS_ALL_NARROW, OPEN_BLOCKER_CRITICAL_COUNT, OPEN_SCHEMA_OR_SECURITY_COUNT
#
# Prints CAP_DRAFT: yes | no (<reasons>). Exit 0 yes, 1 no, 2 usage error.
# It never creates, readies or merges a PR, and never pushes.
set -u

REPORT="" BODY="" HEAD="" APPLY=0 PR="" REPO=""
LABEL="needs-fix-pass"
SENTENCE="Opened under the cap-hit rule"

usage() { sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }

while [ $# -gt 0 ]; do
  case "$1" in
    --report) REPORT="${2:-}"; shift 2 ;;
    --pr-body) BODY="${2:-}"; shift 2 ;;
    --head) HEAD="${2:-}"; shift 2 ;;
    --apply) APPLY=1; shift ;;
    --pr) PR="${2:-}"; shift 2 ;;
    --repo) REPO="${2:-}"; shift 2 ;;
    -h|--help) usage ;;
    *) echo "cap-draft: unknown option $1" >&2; usage ;;
  esac
done
[ -n "$REPORT" ] && [ -f "$REPORT" ] || { echo "cap-draft: --report FILE is required and must exist" >&2; exit 2; }
if [ -n "$BODY" ] && [ ! -f "$BODY" ]; then echo "cap-draft: --pr-body file not found: $BODY" >&2; exit 2; fi
if [ "$APPLY" = 1 ]; then
  [ -n "$PR" ] || { echo "cap-draft: --apply needs --pr" >&2; exit 2; }
  [ -n "$BODY" ] || { echo "cap-draft: --apply needs --pr-body, so the body can be checked first" >&2; exit 2; }
fi

field() {
  # Last "KEY: value" line, trimmed, first word lowercased for verdict-like fields.
  grep -E "^[[:space:]]*$1:" "$REPORT" | tail -1 | sed -E "s/^[[:space:]]*$1:[[:space:]]*//; s/[[:space:]]+$//"
}

GATE=$(field FINAL_GATE | awk '{print toupper($1)}')
STOPR=$(field STOP_REASON | awk '{print tolower($1)}')
FHEAD=$(field FINAL_HEAD | awk '{print tolower($1)}')
GROK=$(field GROK_LAST_VERDICT | awk '{print tolower($1)}' | tr -d '.,')
NARROW=$(field CAP_FINDINGS_ALL_NARROW | awk '{print tolower($1)}' | tr -d '.,')
NBC=$(field OPEN_BLOCKER_CRITICAL_COUNT | awk '{print $1}')
NSS=$(field OPEN_SCHEMA_OR_SECURITY_COUNT | awk '{print $1}')
HEAD=$(printf '%s' "$HEAD" | tr '[:upper:]' '[:lower:]')

reasons=()
[ "$GATE" = BLOCK ] || reasons+=("FINAL_GATE is '${GATE:-missing}', not BLOCK")
[ "$STOPR" = cap-reached ] || reasons+=("STOP_REASON is '${STOPR:-missing}', not cap-reached")
case "$GROK" in approve|approved|pass) ;; *) reasons+=("GROK_LAST_VERDICT is '${GROK:-missing}', not approve") ;; esac
[ "$NARROW" = yes ] || reasons+=("CAP_FINDINGS_ALL_NARROW is '${NARROW:-missing}', not yes")
if ! [[ "$NBC" =~ ^[0-9]+$ ]]; then reasons+=("OPEN_BLOCKER_CRITICAL_COUNT is '${NBC:-missing}', not a number")
elif [ "$NBC" != 0 ]; then reasons+=("OPEN_BLOCKER_CRITICAL_COUNT is $NBC"); fi
if ! [[ "$NSS" =~ ^[0-9]+$ ]]; then reasons+=("OPEN_SCHEMA_OR_SECURITY_COUNT is '${NSS:-missing}', not a number")
elif [ "$NSS" != 0 ]; then reasons+=("OPEN_SCHEMA_OR_SECURITY_COUNT is $NSS"); fi
if [ -n "$HEAD" ]; then
  [ "$FHEAD" = "$HEAD" ] || reasons+=("FINAL_HEAD '${FHEAD:-missing}' does not match head '$HEAD'")
else
  reasons+=("no --head given, so FINAL_HEAD cannot be checked")
fi

if [ -z "$BODY" ]; then
  reasons+=("no --pr-body given, so the Must-fix section cannot be checked")
else
  # Items inside the Must-fix section only, up to the next heading.
  items=$(awk '/^##[[:space:]]+Must-fix before merge[[:space:]]*$/{f=1;next} /^#/{f=0} f && /^[[:space:]]*([-*]|[0-9]+\.)[[:space:]]+[^[:space:]]/{n++} END{print n+0}' "$BODY")
  [ "$items" -ge 1 ] || reasons+=("PR body has no '## Must-fix before merge' section with a listed finding")
  grep -qF "$SENTENCE" "$BODY" || reasons+=("PR body is missing the sentence '$SENTENCE'")
  if grep -qiE 'gate (passed|approved)|FINAL_GATE:?[[:space:]]*PASS' "$BODY"; then
    reasons+=("PR body claims the gate passed")
  fi
fi

if [ ${#reasons[@]} -eq 0 ]; then
  echo "CAP_DRAFT: yes"
  DECISION=0
else
  joined=$(printf '%s; ' "${reasons[@]}"); joined=${joined%; }
  echo "CAP_DRAFT: no ($joined)"
  DECISION=1
fi

[ "$APPLY" = 1 ] || exit $DECISION
[ $DECISION = 0 ] || { echo "LABEL: not attempted, CAP_DRAFT is no"; exit 1; }

GH=(env -u GH_TOKEN -u GITHUB_TOKEN gh)
R=(); [ -n "$REPO" ] && R=(-R "$REPO")

draft=$("${GH[@]}" pr view "$PR" "${R[@]}" --json isDraft --jq .isDraft 2>&1)
if [ "$draft" != true ]; then
  echo "LABEL: not attempted, PR $PR is not a draft or could not be read (isDraft=$draft)"
  exit 1
fi

note_failure() {
  local why=$1 line
  line="Label $LABEL could not be applied ($why); this PR is a cap-hit draft and needs a fix pass before merge."
  echo "LABEL: failed ($why)"
  if ! grep -qF "Label $LABEL could not be applied" "$BODY"; then printf '\n%s\n' "$line" >> "$BODY"; fi
  if "${GH[@]}" pr edit "$PR" "${R[@]}" --body-file "$BODY" >/dev/null 2>&1; then
    echo "LABEL: note added to the PR body"
  else
    echo "LABEL: note added to the local body file only; paste it into the PR body"
  fi
  exit 1
}

if ! "${GH[@]}" label list "${R[@]}" --search "$LABEL" --json name --jq '.[].name' 2>/dev/null | grep -qx "$LABEL"; then
  err=$("${GH[@]}" label create "$LABEL" "${R[@]}" --color FBCA04 \
        --description "Cap-hit draft: needs one fix pass with a 1-round gate before merge" 2>&1) \
    || note_failure "label create failed: $(printf '%s' "$err" | head -1)"
fi
err=$("${GH[@]}" pr edit "$PR" "${R[@]}" --add-label "$LABEL" 2>&1) \
  || note_failure "adding the label failed: $(printf '%s' "$err" | head -1)"
echo "LABEL: $LABEL applied to PR $PR"
exit 0
