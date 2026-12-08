#!/usr/bin/env bash
# Run one gate reviewer under a WALL-CLOCK deadline, retry once, and record
# no-verdict instead of hanging.
#
# Why wall clock: a suspended machine freezes monotonic clocks, so `timeout`
# and tool-side timers stop counting while it sleeps and reviewers have hung
# for hours. This script compares `date +%s` on every poll, which keeps moving.
#
# Usage:
#   reviewer-run.sh [--reviewer NAME] [--limit-seconds N] [--poll-seconds N]
#                   [--grace-seconds N] [--retries N] [--out FILE]
#                   [--prompt-file FILE] [--verdict-regex REGEX] -- CMD [ARGS...]
#
# Limit: --limit-seconds, else $DSTACK_REVIEWER_WALL_SECONDS, else 2700 (45 min).
# The prompt reaches the reviewer on stdin, or replaces a literal @PROMPT@ arg.
# Exit: 0 ran (read REVIEWER_RESULT), 2 usage error, 3 command not found.
set -u

REVIEWER="reviewer"
LIMIT="${DSTACK_REVIEWER_WALL_SECONDS:-2700}"
POLL=5
GRACE=10
RETRIES=1
OUT=""
PROMPT_FILE=""
VERDICT_RE='^[[:space:]]*(\*\*)?VERDICT(\*\*)?:[[:space:]]*[^[:space:]]'

usage() {
  sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}
is_uint() { case "$1" in ''|*[!0-9]*) return 1 ;; *) return 0 ;; esac; }

while [ $# -gt 0 ]; do
  case "$1" in
    --reviewer) REVIEWER="${2:-}"; shift 2 ;;
    --limit-seconds) LIMIT="${2:-}"; shift 2 ;;
    --poll-seconds) POLL="${2:-}"; shift 2 ;;
    --grace-seconds) GRACE="${2:-}"; shift 2 ;;
    --retries) RETRIES="${2:-}"; shift 2 ;;
    --out) OUT="${2:-}"; shift 2 ;;
    --prompt-file) PROMPT_FILE="${2:-}"; shift 2 ;;
    --verdict-regex) VERDICT_RE="${2:-}"; shift 2 ;;
    --) shift; break ;;
    -h|--help) usage ;;
    *) echo "reviewer-run: unknown option $1" >&2; usage ;;
  esac
done
[ $# -gt 0 ] || { echo "reviewer-run: no reviewer command given after --" >&2; usage; }
for v in LIMIT POLL GRACE RETRIES; do
  is_uint "${!v}" || { echo "reviewer-run: $v must be a non-negative integer, got '${!v}'" >&2; exit 2; }
done
[ "$LIMIT" -gt 0 ] || { echo "reviewer-run: limit must be above 0 seconds" >&2; exit 2; }
[ "$POLL" -gt 0 ] || POLL=1

WORK=$(mktemp -d "${TMPDIR:-/tmp}/dstack-reviewer.XXXXXX") || exit 2
trap 'rm -rf "$WORK"' EXIT

# Prompt: explicit file, else stdin when it is not a terminal, else empty.
if [ -n "$PROMPT_FILE" ]; then
  [ -f "$PROMPT_FILE" ] || { echo "reviewer-run: prompt file not found: $PROMPT_FILE" >&2; exit 2; }
  cp "$PROMPT_FILE" "$WORK/prompt"
elif [ ! -t 0 ]; then
  cat > "$WORK/prompt"
else
  : > "$WORK/prompt"
fi

# Substitute @PROMPT@ in arguments, if present.
ARGS=()
for a in "$@"; do
  if [ "$a" = "@PROMPT@" ]; then ARGS+=("$(cat "$WORK/prompt")"); else ARGS+=("$a"); fi
done

log() {
  local line
  line="$(date '+%Y-%m-%d %H:%M:%S %Z') reviewer-run reviewer=$REVIEWER $*"
  if [ -n "${DSTACK_REVIEWER_LOG:-}" ]; then echo "$line" >> "$DSTACK_REVIEWER_LOG"; else echo "$line" >&2; fi
}

now() { date +%s; }

# Is any process in the group still alive? kill -0 on the group also sees a
# zombie that has not been reaped, so ask ps for states instead.
group_alive() {
  local states
  # Linux /proc first: stat field 3 is the state, field 5 the process group.
  # Elsewhere (macOS), list every process with its group.
  if [ -d /proc/1 ]; then
    states=$(awk '{ if (match($0, /\) /)) { n = split(substr($0, RSTART + 2), f, " "); if (f[3] == g) print f[1] } }' g="$1" /proc/[0-9]*/stat 2>/dev/null)
  else
    states=$(ps -eo pgid=,stat= 2>/dev/null | awk -v g="$1" '$1 == g { print $2 }')
  fi
  [ -n "$states" ] || return 1
  printf '%s\n' "$states" | grep -qv '^Z' && return 0
  return 1
}

# Kill the whole process group: TERM, then KILL after GRACE seconds of wall clock.
kill_group() {
  local pgid=$1 t0
  kill -TERM -- "-$pgid" 2>/dev/null
  t0=$(now)
  while group_alive "$pgid"; do
    if [ $(( $(now) - t0 )) -ge "$GRACE" ]; then kill -KILL -- "-$pgid" 2>/dev/null; break; fi
    sleep 1
  done
}

# One attempt. Sets ATTEMPT_OUTCOME, ATTEMPT_REASON, ATTEMPT_WALL.
run_attempt() {
  local n=$1 a_out="$WORK/attempt-$1.out" pgid start deadline rc timed_out=0 t
  start=$(now)
  deadline=$(( start + LIMIT ))
  log "attempt $n start limit=${LIMIT}s"
  # Own process group, so the deadline reaches children the reviewer spawned.
  set -m
  # The inner bash reports a missing command itself, into the attempt output
  # and not the caller's terminal.
  bash -c 'exec "$0" "$@"' "${ARGS[@]}" < "$WORK/prompt" > "$a_out" 2>&1 &
  pgid=$!
  set +m
  while group_alive "$pgid"; do
    t=$(now)
    if [ "$t" -ge "$deadline" ]; then
      timed_out=1
      log "attempt $n wall-clock timeout after $(( t - start ))s, killing process group $pgid"
      kill_group "$pgid"
      break
    fi
    sleep "$POLL"
  done
  wait "$pgid" 2>/dev/null; rc=$?
  ATTEMPT_WALL=$(( $(now) - start ))
  if [ "$timed_out" = 1 ]; then
    ATTEMPT_OUTCOME=no-verdict; ATTEMPT_REASON=wall-clock-timeout
  elif [ "$rc" = 127 ]; then
    ATTEMPT_OUTCOME=no-verdict; ATTEMPT_REASON=command-not-found
  elif grep -Eq -- "$VERDICT_RE" "$a_out"; then
    ATTEMPT_OUTCOME=verdict; ATTEMPT_REASON=completed
  else
    ATTEMPT_OUTCOME=no-verdict; ATTEMPT_REASON=no-verdict-line
  fi
  log "attempt $n end outcome=$ATTEMPT_OUTCOME reason=$ATTEMPT_REASON rc=$rc wall=${ATTEMPT_WALL}s"
}

attempt=1
max_attempts=$(( RETRIES + 1 ))
while :; do
  run_attempt "$attempt"
  [ "$ATTEMPT_OUTCOME" = verdict ] && break
  [ "$ATTEMPT_REASON" = command-not-found ] && break
  [ "$attempt" -ge "$max_attempts" ] && break
  attempt=$(( attempt + 1 ))
done

# Every attempt's output, in order, so a retried review is not lost.
COMBINED="$WORK/combined.out"
: > "$COMBINED"
for i in $(seq 1 "$attempt"); do
  if [ "$attempt" -gt 1 ]; then echo "===== reviewer attempt $i of $attempt =====" >> "$COMBINED"; fi
  cat "$WORK/attempt-$i.out" >> "$COMBINED" 2>/dev/null
done
RESULT="REVIEWER_RESULT: reviewer=$REVIEWER outcome=$ATTEMPT_OUTCOME reason=$ATTEMPT_REASON attempts=$attempt limit_seconds=$LIMIT wall_seconds=$ATTEMPT_WALL"
echo "$RESULT" >> "$COMBINED"

if [ -n "$OUT" ]; then
  mkdir -p "$(dirname "$OUT")"
  cat "$COMBINED" >> "$OUT"
else
  cat "$COMBINED"
fi
[ -n "$OUT" ] && echo "$RESULT" >&2

[ "$ATTEMPT_REASON" = command-not-found ] && exit 3
exit 0
