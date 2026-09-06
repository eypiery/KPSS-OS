# shellcheck shell=bash
# E1 SERVICE TEST TOPOLOGY — fail-closed process ownership for the G3
# critical-journey gate (.github/workflows/security-gate.yml sources this).
#
# Each of the 8 services runs inside its OWN setsid session (PID == PGID == SID),
# anchored by a small, stable Node supervisor (e1-service-supervisor.mjs) — NOT
# npx/npm — that never exits before its descendants have drained. A per-run
# token, baked into the anchor's environment, is the ownership proof: cleanup
# verifies the LIVE anchor process still carries this run's token, bound to
# the EXACT pgid it just parsed, before it signals anything. Nothing whose
# ownership cannot be proven is ever signalled (fail closed). No pkill /
# killall / pattern kill.
#
# Codex E1 findings addressed across remediation waves:
#   H1  live ownership is proven against a REAL, EXACT /proc/<pgid>/environ
#       record boundary (`grep -z -x -F`), never a text conversion.
#   M1  every metadata read-back checks BOTH the reader's exit status AND the
#       exact value.
#   M2  e1_confirm_tracking / e1_cleanup_service require COMPLETE, exact
#       current-run ownership (format, token, svc, liveness, live environ).
#   M3  own-PGID discovery never numerically coerces malformed `ps` output.
#   SIGNAL-TARGET BINDING (HIGH) — e1_verify_live_ownership takes the exact
#       pgid it must verify as a REQUIRED argument and only ever returns that
#       SAME value on success. Callers assert BOTH the call's exit status AND
#       that the returned value equals the expected pgid before ever using it
#       — a "verifier" that prints the right text but fails is never trusted.
#   METADATA EXACTNESS — e1_parse_meta rejects any embedded NUL byte (checked
#       byte-safely, never via a Bash command substitution which cannot
#       preserve NUL) and requires EXACTLY three newline-terminated records.
#   LEADER-EXIT ANCHOR STABILITY — e1-service-supervisor.mjs is the actual
#       session/group leader (never npx/npm): it spawns the real service
#       command as a child and stays alive, remaining a provable ownership
#       anchor, until every OTHER member of its own process group has
#       drained. It has NO self-exit timeout while descendants remain —an
#       earlier version's unconditional 120s ceiling could destroy the
#       anchor mid-teardown while descendants were still alive; removed.
#   DEAD ANCHOR != DEAD GROUP — a process group survives the death of its
#       original leader PID as long as any member still carries that pgid.
#       Cleanup distinguishes "leader dead, group also gone" (success) from
#       "leader dead, group still exists" (unresolved — fail closed, never a
#       false green).
#   LOST TRACKING != NEVER STARTED — a run-scoped launch marker
#       (<svc>.launch, written + read back before setsid) lets cleanup tell
#       "this service was never handed to e1_launch_service this run"
#       (benign) apart from "it was launched but its ownership record is now
#       missing/corrupt" (a cleanup failure, not silence).
#   OWN-PGID NUL SAFETY — the raw `ps` capture file is checked for an
#       embedded NUL byte byte-safely (grep -aqP, on the file directly)
#       BEFORE any Bash command substitution touches it — command
#       substitution silently deletes NUL bytes rather than preserving or
#       even truncating at them, which could turn "42\0002\n" into "422".
#   OWN-PGID READER STATUS — the final extraction read's own exit status is
#       checked explicitly; a reader that prints a plausible value but
#       fails is never trusted (mirrors the M1 fix, applied consistently
#       here too).
#   NO SILENT LEAK SUCCESS — e1_cleanup_service / e1_cleanup_all return
#       non-zero whenever a group could not be proven fully, safely torn
#       down, and the "Stop services" workflow step propagates that into a
#       failing step while still always dumping logs.

E1_SVC_DIR="${E1_SVC_DIR:-/tmp/kpss-svc}"
E1_SERVICES="${E1_SERVICES:-game ai social progress analytics exams settings planner}"
# The stable ownership-anchor supervisor, resolved once relative to this file
# (works whether this script is sourced by its relative workflow path or by
# an absolute path from the test suite).
E1_SUPERVISOR_JS="${E1_SUPERVISOR_JS:-$(unset CDPATH; cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/e1-service-supervisor.mjs}"

e1_meta_file()   { printf '%s/%s.own\n'    "$E1_SVC_DIR" "$1"; }
e1_log_file()    { printf '%s/%s.log\n'    "$E1_SVC_DIR" "$1"; }
e1_launch_file() { printf '%s/%s.launch\n' "$E1_SVC_DIR" "$1"; }

# --- strict canonical PID/PGID validation — NO transformation of the input ---
# Accepts ONLY: one or more ASCII digits, no sign, no whitespace, no leading
# zero, and a numeric value strictly greater than 1. Rejects "" "abc" "12abc"
# "abc12" "12 34" " 123" "123 " "00" "01" "00123" "-123" "+123" "0" "1".
e1_is_canonical_pgid() {
  case "$1" in
    "" | *[!0-9]*) return 1 ;;   # empty, or any byte that is not 0-9
    0*)            return 1 ;;   # leading-zero form: 0, 00, 01, 007, 0123 …
  esac
  [ "$1" -gt 1 ] 2>/dev/null     # reject 0 and 1 (and never error on huge input)
}

# --- strict value validation for svc/token arguments used to build ownership
#     match patterns. Rejects empty values and anything outside a
#     conservative safe charset — no newline, no shell metacharacter, no
#     ambiguity that could confuse a record-boundary comparison. RUN_TOKEN
#     (openssl hex) and service names both already satisfy this trivially. ---
e1_is_safe_meta_value() {
  case "$1" in
    "") return 1 ;;
    *[!A-Za-z0-9_.-]*) return 1 ;;
  esac
  return 0
}

# --- parse + fully validate an ownership record file: EXACTLY three
#     newline-terminated records, in order pgid=/token=/svc=, each non-empty,
#     with NO embedded NUL byte anywhere. Byte-safe: NUL detection and the
#     record count both come from tools reading the raw file directly (grep,
#     wc, tail), never from a Bash command substitution capturing the whole
#     file — command substitution both silently deletes NUL bytes and strips
#     ALL trailing newlines, which would hide a NUL byte or extra trailing
#     blank lines. Rejects: missing/duplicate/extra/out-of-order/empty
#     fields, a 4th blank OR non-blank line (terminated or not), leading
#     blank line, and any embedded NUL. Sets E1_META_PGID / E1_META_TOKEN /
#     E1_META_SVC on success only. ---
e1_parse_meta() {
  local file="$1" n lastbyte l1 l2 l3
  [ -s "$file" ] || return 1
  grep -aqP '\x00' -- "$file" 2>/dev/null && return 1
  n="$(wc -l < "$file" 2>/dev/null)" || return 1
  [ "$n" -eq 3 ] || return 1
  lastbyte="$(tail -c 1 -- "$file" 2>/dev/null; printf '.')"
  [ "$lastbyte" = $'\n.' ] || return 1
  l1="$(sed -n '1p' "$file" 2>/dev/null)" || return 1
  l2="$(sed -n '2p' "$file" 2>/dev/null)" || return 1
  l3="$(sed -n '3p' "$file" 2>/dev/null)" || return 1
  case "$l1" in pgid=*)  E1_META_PGID="${l1#pgid=}" ;;   *) return 1 ;; esac
  case "$l2" in token=*) E1_META_TOKEN="${l2#token=}" ;; *) return 1 ;; esac
  case "$l3" in svc=*)   E1_META_SVC="${l3#svc=}" ;;     *) return 1 ;; esac
  [ -n "$E1_META_PGID" ] && [ -n "$E1_META_TOKEN" ] && [ -n "$E1_META_SVC" ]
}

# --- parse + fully validate the run-scoped launch-state marker: EXACTLY two
#     newline-terminated records, token=/svc=, same byte-safety rules as
#     e1_parse_meta. Sets E1_LAUNCH_TOKEN / E1_LAUNCH_SVC on success. Its
#     ONLY purpose is telling "this service was handed to e1_launch_service
#     this run" apart from "it never was" — it is never itself an ownership
#     proof. ---
e1_parse_launch_marker() {
  local file="$1" n lastbyte l1 l2
  [ -s "$file" ] || return 1
  grep -aqP '\x00' -- "$file" 2>/dev/null && return 1
  n="$(wc -l < "$file" 2>/dev/null)" || return 1
  [ "$n" -eq 2 ] || return 1
  lastbyte="$(tail -c 1 -- "$file" 2>/dev/null; printf '.')"
  [ "$lastbyte" = $'\n.' ] || return 1
  l1="$(sed -n '1p' "$file" 2>/dev/null)" || return 1
  l2="$(sed -n '2p' "$file" 2>/dev/null)" || return 1
  case "$l1" in token=*) E1_LAUNCH_TOKEN="${l1#token=}" ;; *) return 1 ;; esac
  case "$l2" in svc=*)   E1_LAUNCH_SVC="${l2#svc=}" ;;     *) return 1 ;; esac
  [ -n "$E1_LAUNCH_TOKEN" ] && [ -n "$E1_LAUNCH_SVC" ]
}

# canonical numeric process-group id of the calling shell. Requires `ps` to
# have produced EXACTLY one output record with NO embedded NUL byte —
# captured to a temp file and inspected with `grep -aqP` / `wc -l` /
# `tail -c1` directly on the raw bytes (never plain command substitution,
# which both silently deletes NUL bytes — "42\0042\n" would otherwise
# become the plausible-looking "4242" — and collapses "4242\n", "4242\n\n"
# and "\n4242\n" into indistinguishable strings). The final extraction
# read's own exit status is checked explicitly too: a reader that prints a
# plausible value but exits non-zero is never trusted. Never numerically
# coerces malformed content.
e1_own_pgid() {
  local tmp n lastbyte raw
  tmp="$(mktemp 2>/dev/null)" || return 1
  if ! ps -o pgid= -p "$$" > "$tmp" 2>/dev/null; then
    rm -f "$tmp"
    return 1
  fi
  if grep -aqP '\x00' -- "$tmp" 2>/dev/null; then
    rm -f "$tmp"
    return 1
  fi
  n="$(wc -l < "$tmp" 2>/dev/null)" || { rm -f "$tmp"; return 1; }
  if [ "$n" -ne 1 ]; then
    rm -f "$tmp"
    return 1
  fi
  lastbyte="$(tail -c 1 -- "$tmp" 2>/dev/null; printf '.')"
  if [ "$lastbyte" != $'\n.' ]; then
    rm -f "$tmp"
    return 1
  fi
  if ! raw="$(sed -n '1p' "$tmp" 2>/dev/null)"; then
    rm -f "$tmp"
    return 1
  fi
  rm -f "$tmp"
  raw="${raw#"${raw%%[![:space:]]*}"}"   # strip leading whitespace
  raw="${raw%"${raw##*[![:space:]]}"}"   # strip trailing whitespace
  e1_is_canonical_pgid "$raw" && printf '%s' "$raw"
}

# --- launch ONE service under a fail-closed, stable-anchor supervisor ---
#   $1 svc   $2 run-token   $3.. : NAME=VALUE env assignments for the service
# Before starting anything, writes + reads back a run-scoped launch marker
# (Codex M3: distinguishes "never launched" from "launched but tracking was
# lost") — if that fails, the service does not start. The setsid'd `bash -c`
# is the session/group leader. It writes its own canonical PGID + the run
# token to <svc>.own, reads EACH field back with its own dedicated `sed`
# invocation addressed to its exact line (so a read-back that fails —
# non-zero exit OR wrong value — aborts via `set -e` BEFORE anything
# execs), and ONLY THEN execs into e1-service-supervisor.mjs, which inherits
# this exact PID/PGID/SID and the KPSS_E1_OWN environment entry, and spawns
# (never execs) the real service command as its child so the anchor outlives
# npx/tsx exiting early (Codex leader-exit finding).
e1_launch_service() {
  local svc="$1" token="$2"
  shift 2
  if ! e1_is_safe_meta_value "$svc" || ! e1_is_safe_meta_value "$token"; then
    echo "::error::${svc}: unsafe svc/token argument — refusing to launch"
    return 1
  fi
  local meta log marker tmp
  meta="$(e1_meta_file "$svc")"
  log="$(e1_log_file "$svc")"
  marker="$(e1_launch_file "$svc")"
  rm -f "$meta" "$meta".*.tmp "$marker" "$marker".*.tmp

  tmp="${marker}.$$.tmp"
  if ! { printf 'token=%s\n' "$token"
         printf 'svc=%s\n' "$svc"; } > "$tmp" 2>/dev/null; then
    rm -f "$tmp"
    echo "::error::${svc}: could not write launch-state marker — refusing to launch"
    return 1
  fi
  if ! mv -f "$tmp" "$marker" 2>/dev/null; then
    rm -f "$tmp" "$marker"
    echo "::error::${svc}: could not commit launch-state marker — refusing to launch"
    return 1
  fi
  if ! e1_parse_launch_marker "$marker" || [ "$E1_LAUNCH_TOKEN" != "$token" ] || [ "$E1_LAUNCH_SVC" != "$svc" ]; then
    rm -f "$marker"
    echo "::error::${svc}: launch-state marker read-back failed — refusing to launch"
    return 1
  fi

  setsid env \
    "KPSS_E1_OWN=${token}:${svc}" \
    "$@" \
    bash -c '
      set -euo pipefail
      svc="$1"; token="$2"; meta="$3"; supervisor="$4"; entry="$5"
      tmp="${meta}.$$.tmp"
      { printf "pgid=%s\n" "$$"
        printf "token=%s\n" "$token"
        printf "svc=%s\n" "$svc"; } > "$tmp"
      mv -f "$tmp" "$meta"
      pgid_read="$(sed -n "1{s/^pgid=//p}" "$meta")"
      test "$pgid_read" = "$$"
      token_read="$(sed -n "2{s/^token=//p}" "$meta")"
      test "$token_read" = "$token"
      svc_read="$(sed -n "3{s/^svc=//p}" "$meta")"
      test "$svc_read" = "$svc"
      exec node "$supervisor" "$svc" "$token" -- ${entry}
    ' kpss-e1 "$svc" "$token" "$meta" "$E1_SUPERVISOR_JS" "${E1_SERVICE_ENTRY:-npx tsx services/${svc}-api/src/index.ts}" \
    > "$log" 2>&1 < /dev/null &
}

# --- verify COMPLETE, current-run, live ownership of $1=svc / $2=token,
#     BOUND EXACTLY to $3=expected_pgid (REQUIRED). This can never verify one
#     pgid and let a caller signal another: it only succeeds if the metadata
#     CURRENTLY on disk still names expected_pgid — if it has changed since
#     an earlier parse (metadata swap / Codex HIGH), or points anywhere
#     else, this fails closed instead of "helpfully" verifying whatever the
#     new value happens to be. On success it prints expected_pgid — never a
#     different value. Fails closed on anything unproven, unreadable, or
#     unsafe. Callers MUST check BOTH the call's own exit status AND that
#     the returned value equals expected_pgid before trusting it — never
#     just whether it printed something (a shadowed/adversarial "verifier"
#     could print the right text and still fail). ---
e1_verify_live_ownership() {
  local svc="$1" token="$2" expected_pgid="$3" meta
  e1_is_safe_meta_value "$svc" || return 1
  e1_is_safe_meta_value "$token" || return 1
  e1_is_canonical_pgid "$expected_pgid" || return 1
  meta="$(e1_meta_file "$svc")"
  e1_parse_meta "$meta" || return 1
  [ "$E1_META_PGID" = "$expected_pgid" ] || return 1
  [ "$E1_META_TOKEN" = "$token" ] || return 1
  [ "$E1_META_SVC" = "$svc" ] || return 1
  kill -0 "$expected_pgid" 2>/dev/null || return 1
  [ -r "/proc/${expected_pgid}/environ" ] || return 1
  grep -zqxF -- "KPSS_E1_OWN=${token}:${svc}" "/proc/${expected_pgid}/environ" 2>/dev/null || return 1
  printf '%s' "$expected_pgid"
}

# --- require BOTH: e1_verify_live_ownership exits 0 AND returns EXACTLY
#     $3=expected_pgid. Prints expected_pgid and returns 0 only when both
#     hold; otherwise prints nothing and returns 1. This is the one place
#     callers should call through, so the "check status AND value, not just
#     whether something was printed" discipline can never be forgotten at a
#     call site (Sections 9/10 — pre-SIGTERM / pre-SIGKILL verifier
#     exit-status LOW finding). ---
e1_require_verified_pgid() {
  local svc="$1" token="$2" expected_pgid="$3" got
  if ! got="$(e1_verify_live_ownership "$svc" "$token" "$expected_pgid")"; then
    return 1
  fi
  [ "$got" = "$expected_pgid" ] || return 1
  printf '%s' "$got"
}

# --- confirm every service durably recorded COMPLETE, current-run, live
#     ownership; return non-zero (fail the Start step) if any did not.
#   $1 = this run's token (REQUIRED)   $2 = poll budget in deciseconds ---
e1_confirm_tracking() {
  local token="$1" budget="${2:-50}" svc i pgid candidate failed=0
  if ! e1_is_safe_meta_value "$token"; then
    echo "::error::e1_confirm_tracking: run token missing/unsafe — cannot prove ownership"
    return 1
  fi
  for svc in $E1_SERVICES; do
    i=0
    while [ "$i" -lt "$budget" ]; do
      [ -s "$(e1_meta_file "$svc")" ] && break
      sleep 0.1
      i=$((i + 1))
    done
    candidate=""
    if e1_parse_meta "$(e1_meta_file "$svc")"; then
      candidate="$E1_META_PGID"
    fi
    if [ -n "$candidate" ] && pgid="$(e1_require_verified_pgid "$svc" "$token" "$candidate")"; then
      echo "  ${svc}: owned session/process-group ${pgid}"
    else
      echo "::error::${svc} failed complete current-run ownership verification — launch failed or unproven"
      failed=1
    fi
  done
  return "$failed"
}

# --- cleanup ONE service: signal its group ONLY if ownership is proven, and
#     ONLY the exact pgid just (re-)proven — never a stale cached value.
#   $1 svc   $2 run-token   $3 cleanup-shell own-pgid (canonical or empty)
#   Returns 0 ONLY when one of these is proven: (A) the service was never
#   attempted this run (no launch marker, no ownership record); (B) the
#   owned process group is fully gone; (C) the group was successfully
#   signalled and confirmed gone. Returns non-zero for every other case:
#   launch attempted + metadata missing/corrupt, malformed launch marker,
#   malformed ownership record, identity mismatch, leader dead but the
#   process GROUP still exists, live ownership unprovable, a verifier that
#   fails its own exit-status check, or a group still present after
#   SIGKILL. A refusal must never look like success. ---
e1_cleanup_service() {
  local svc="$1" token="$2" own="$3"
  local meta marker pgid n verified_pgid verified_pgid2

  if ! e1_is_safe_meta_value "$svc" || ! e1_is_safe_meta_value "$token"; then
    echo "::error::${svc}: unsafe svc/token argument — refusing to signal"
    return 1
  fi

  meta="$(e1_meta_file "$svc")"
  marker="$(e1_launch_file "$svc")"

  if [ ! -f "$meta" ]; then
    if [ -f "$marker" ] && e1_parse_launch_marker "$marker" && [ "$E1_LAUNCH_TOKEN" = "$token" ] && [ "$E1_LAUNCH_SVC" = "$svc" ]; then
      echo "::error::${svc}: launch was attempted this run (marker present) but ownership metadata is missing — tracking lost, cleanup NOT proven safe"
      return 1
    fi
    echo "${svc}: no ownership record and no launch marker (never started / already reaped) — skipped"
    return 0
  fi

  if ! e1_parse_meta "$meta"; then
    echo "::error::${svc}: ownership record is missing/malformed/incomplete — refusing to signal"
    return 1
  fi
  pgid="$E1_META_PGID"

  if ! e1_is_canonical_pgid "$pgid"; then
    echo "::error::${svc}: ownership record has a non-canonical pgid ('${pgid}') — refusing to signal"
    return 1
  fi
  if [ "$E1_META_TOKEN" != "$token" ] || [ "$E1_META_SVC" != "$svc" ]; then
    echo "::error::${svc}: ownership record does not match this run — refusing to signal"
    return 1
  fi
  if e1_is_canonical_pgid "$own" && [ "$pgid" -eq "$own" ]; then
    echo "::error::${svc}: recorded pgid ${pgid} is the cleanup shell's own process group — refusing to signal"
    return 1
  fi
  if ! kill -0 "$pgid" 2>/dev/null; then
    # The leader PID is dead, but a process GROUP survives its leader as
    # long as any member still carries that pgid (Codex M2). "leader dead"
    # is only safe to treat as "fully gone" once the GROUP is confirmed
    # gone too — otherwise this is an unresolved, ambiguous state: the
    # ownership anchor is lost while descendants may still be running, and
    # that must never look like success.
    if kill -0 -"$pgid" 2>/dev/null; then
      echo "::error::${svc}: session leader ${pgid} is dead but its process GROUP still exists — ownership anchor lost while descendants may survive; refusing to guess, cleanup NOT proven safe"
      return 1
    fi
    echo "${svc}: session leader ${pgid} is not alive and its process group is gone — nothing to signal"
    return 0
  fi

  # Bind verification to the EXACT pgid just parsed, and require BOTH the
  # call's own exit status AND that it returned exactly this pgid — never
  # trust a "verifier" merely because it printed something (Codex LOW).
  if ! verified_pgid="$(e1_require_verified_pgid "$svc" "$token" "$pgid")"; then
    echo "::error::${svc}: pid ${pgid} is alive but is NOT this run's owned E1 session, or its metadata changed since it was read (pid/pgid reuse or metadata swap) — refusing to signal"
    return 1
  fi

  kill -TERM -"$verified_pgid" 2>/dev/null
  n=0
  while [ "$n" -lt 20 ]; do
    kill -0 -"$verified_pgid" 2>/dev/null || break
    sleep 0.25
    n=$((n + 1))
  done
  if kill -0 -"$verified_pgid" 2>/dev/null; then
    # Still alive after the bounded grace period — re-prove ownership of the
    # SAME verified target before ever escalating to SIGKILL. The stable E1
    # supervisor anchor (not npx/tsx) is what makes this re-check meaningful
    # even if npx/tsx themselves already exited during the wait.
    if ! verified_pgid2="$(e1_require_verified_pgid "$svc" "$token" "$verified_pgid")"; then
      echo "::error::${svc}: ownership could not be re-proven before SIGKILL escalation — refusing to escalate (cleanup NOT proven safe)"
      return 1
    fi
    kill -KILL -"$verified_pgid2" 2>/dev/null
    sleep 0.25
  fi
  if kill -0 -"$verified_pgid" 2>/dev/null; then
    echo "::error::${svc}: owned process group ${verified_pgid} still present after SIGKILL — cleanup FAILED"
    return 1
  fi
  echo "stopped ${svc} (owned process group ${verified_pgid})"
  return 0
}

# --- cleanup ALL services. $1 = run token (from /tmp/kpss-svc/run-token).
#     Attempts every service regardless of earlier failures and returns
#     non-zero if ANY service could not be proven fully, safely torn down —
#     callers (the workflow step) must propagate this as a failure, not hide
#     it behind an always-green cleanup step. ---
e1_cleanup_all() {
  local token="${1:-}" own svc overall=0
  own="$(e1_own_pgid)"
  if ! e1_is_canonical_pgid "$own"; then
    echo "::error::cleanup shell own PGID could not be resolved canonically — cannot safely signal ANY group (fail-closed); cleanup INCOMPLETE"
    return 1
  fi
  if ! e1_is_safe_meta_value "$token"; then
    echo "::error::E1 run token unavailable/unsafe — cannot prove ownership of any group; cleanup INCOMPLETE"
    return 1
  fi
  for svc in $E1_SERVICES; do
    e1_cleanup_service "$svc" "$token" "$own" || overall=1
  done
  return "$overall"
}

# --- dump the last lines of every service log, with secret redaction ---
e1_dump_logs() {
  local f
  for f in "$E1_SVC_DIR"/*.log; do
    [ -f "$f" ] || continue
    echo "::group::service log $(basename "$f")"
    tail -n 60 "$f" | sed -E 's/(eyJ[A-Za-z0-9._-]{6,})|([0-9a-f]{32,})|(postgres(ql)?:\/\/[^ "]+)/[redacted]/g'
    echo "::endgroup::"
  done
}
