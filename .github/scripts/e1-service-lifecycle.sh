# shellcheck shell=bash
# E1 SERVICE TEST TOPOLOGY — fail-closed process ownership for the G3
# critical-journey gate (.github/workflows/security-gate.yml sources this).
#
# Each of the 8 services runs inside its OWN setsid session (PID == PGID == SID).
# A per-run token, baked into that session's environment, is the ownership proof:
# cleanup verifies the LIVE process at the recorded PGID still carries this run's
# token before it signals anything. Nothing whose ownership cannot be proven is
# ever signalled (fail closed). No pkill / killall / pattern kill.
#
# Codex E1 findings addressed:
#   H1  live ownership is proven against a REAL, EXACT /proc/<pgid>/environ
#       record boundary (`grep -z -x -F`), never a `tr '\0' '\n'` text
#       conversion. A record's own embedded newlines, or another variable
#       carrying the ownership text as a substring/suffix/prefix, can never
#       be mistaken for the KPSS_E1_OWN=<token>:<svc> entry itself.
#   M1  every metadata read-back checks BOTH the reader's exit status AND the
#       exact value — a reader that prints the right text but exits non-zero
#       is treated as a failure, and the service never execs.
#   M2  e1_confirm_tracking (and cleanup) require COMPLETE, exact current-run
#       ownership: a strictly-shaped 3-field record, matching token AND svc,
#       a live session leader, and the live NUL-delimited environ proof — not
#       just a canonical PGID shape.
#   M3  own-PGID discovery never numerically coerces malformed `ps` output
#       (e.g. "12abc" can never become 12). It trims only real whitespace and
#       then applies the same strict canonical validation as target PGIDs.

E1_SVC_DIR="${E1_SVC_DIR:-/tmp/kpss-svc}"
E1_SERVICES="${E1_SERVICES:-game ai social progress analytics exams settings planner}"

e1_meta_file() { printf '%s/%s.own\n' "$E1_SVC_DIR" "$1"; }
e1_log_file()  { printf '%s/%s.log\n' "$E1_SVC_DIR" "$1"; }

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
#     match patterns (M2 hardening). Rejects empty values and anything outside
#     a conservative safe charset — no newline, no shell metacharacter, no
#     ambiguity that could confuse a record-boundary comparison. RUN_TOKEN
#     (openssl hex) and service names both already satisfy this trivially. ---
e1_is_safe_meta_value() {
  case "$1" in
    "") return 1 ;;
    *[!A-Za-z0-9_.-]*) return 1 ;;
  esac
  return 0
}

# --- parse + fully validate an ownership record file: EXACTLY 3 lines, in
#     the exact written order pgid=/token=/svc=, each field non-empty. Any
#     missing, duplicate, extra, out-of-order, or empty field fails closed
#     (M2: e1_confirm_tracking must reject incomplete metadata, not just
#     check pgid shape). On success sets E1_META_PGID / E1_META_TOKEN /
#     E1_META_SVC. Returns non-zero on any malformed/incomplete record. ---
e1_parse_meta() {
  local file="$1" l1 l2 l3 l4
  [ -s "$file" ] || return 1
  l1="$(sed -n '1p' "$file" 2>/dev/null)" || return 1
  l2="$(sed -n '2p' "$file" 2>/dev/null)" || return 1
  l3="$(sed -n '3p' "$file" 2>/dev/null)" || return 1
  l4="$(sed -n '4p' "$file" 2>/dev/null)" || return 1
  [ -z "$l4" ] || return 1
  case "$l1" in pgid=*)  E1_META_PGID="${l1#pgid=}" ;;   *) return 1 ;; esac
  case "$l2" in token=*) E1_META_TOKEN="${l2#token=}" ;; *) return 1 ;; esac
  case "$l3" in svc=*)   E1_META_SVC="${l3#svc=}" ;;     *) return 1 ;; esac
  [ -n "$E1_META_PGID" ] && [ -n "$E1_META_TOKEN" ] && [ -n "$E1_META_SVC" ]
}

# canonical numeric process-group id of the calling shell. Trims ONLY the
# whitespace `ps -o pgid=` legitimately pads with — never numerically coerces
# malformed output (M3). "12abc" / "1 23" / "" all resolve to nothing.
e1_own_pgid() {
  local raw
  raw="$(ps -o pgid= -p "$$" 2>/dev/null)" || return 1
  raw="${raw#"${raw%%[![:space:]]*}"}"   # strip leading whitespace
  raw="${raw%"${raw##*[![:space:]]}"}"   # strip trailing whitespace
  e1_is_canonical_pgid "$raw" && printf '%s' "$raw"
}

# --- launch ONE service under a fail-closed setsid supervisor ---
#   $1 svc   $2 run-token   $3.. : NAME=VALUE env assignments for the service
# The supervisor (a setsid'd `bash -c`) is the session/group leader. It writes
# its own canonical PGID + the run token to <svc>.own, then reads EACH field
# back with its own dedicated `sed` invocation addressed to its exact line —
# so a read-back that fails (non-zero exit OR wrong value) aborts the script
# via `set -e` BEFORE `exec` (M1). The service does not start on any failure.
e1_launch_service() {
  local svc="$1" token="$2"
  shift 2
  local meta log
  meta="$(e1_meta_file "$svc")"
  log="$(e1_log_file "$svc")"
  rm -f "$meta" "$meta".*.tmp

  setsid env \
    "KPSS_E1_OWN=${token}:${svc}" \
    "$@" \
    bash -c '
      set -euo pipefail
      svc="$1"; token="$2"; meta="$3"; entry="$4"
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
      exec ${entry}
    ' kpss-e1 "$svc" "$token" "$meta" "${E1_SERVICE_ENTRY:-npx tsx services/${svc}-api/src/index.ts}" \
    > "$log" 2>&1 < /dev/null &
}

# --- verify COMPLETE current-run live ownership of $1=svc for run-token $2,
#     right now: metadata parses + is canonical + matches this run, the
#     session leader is alive, and its LIVE environment carries the EXACT
#     NUL-delimited KPSS_E1_OWN=<token>:<svc> record (H1). Fails closed on
#     anything unproven, unreadable, or unsafe. On success prints the
#     canonical pgid to stdout — callers MUST check the exit status, never
#     just the output, since a failed call may print partial/no text. ---
e1_verify_live_ownership() {
  local svc="$1" token="$2" meta
  e1_is_safe_meta_value "$svc" || return 1
  e1_is_safe_meta_value "$token" || return 1
  meta="$(e1_meta_file "$svc")"
  e1_parse_meta "$meta" || return 1
  e1_is_canonical_pgid "$E1_META_PGID" || return 1
  [ "$E1_META_TOKEN" = "$token" ] || return 1
  [ "$E1_META_SVC" = "$svc" ] || return 1
  kill -0 "$E1_META_PGID" 2>/dev/null || return 1
  [ -r "/proc/${E1_META_PGID}/environ" ] || return 1
  grep -zqxF -- "KPSS_E1_OWN=${token}:${svc}" "/proc/${E1_META_PGID}/environ" 2>/dev/null || return 1
  printf '%s' "$E1_META_PGID"
}

# --- confirm every service durably recorded COMPLETE, current-run, live
#     ownership; return non-zero (fail the Start step) if any did not.
#   $1 = this run's token (REQUIRED — M2)   $2 = poll budget in deciseconds ---
e1_confirm_tracking() {
  local token="$1" budget="${2:-50}" svc i pgid failed=0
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
    if pgid="$(e1_verify_live_ownership "$svc" "$token")"; then
      echo "  ${svc}: owned session/process-group ${pgid}"
    else
      echo "::error::${svc} failed complete current-run ownership verification — launch failed or unproven"
      failed=1
    fi
  done
  return "$failed"
}

# --- cleanup ONE service: signal its group ONLY if ownership is proven ---
#   $1 svc   $2 run-token   $3 cleanup-shell own-pgid (canonical or empty)
e1_cleanup_service() {
  local svc="$1" token="$2" own="$3"
  local meta pgid n

  if ! e1_is_safe_meta_value "$svc" || ! e1_is_safe_meta_value "$token"; then
    echo "::warning::${svc}: unsafe svc/token argument — refusing to signal"
    return 0
  fi

  meta="$(e1_meta_file "$svc")"
  if [ ! -f "$meta" ]; then
    echo "${svc}: no ownership record (never started / already reaped) — skipped"
    return 0
  fi

  if ! e1_parse_meta "$meta"; then
    echo "::warning::${svc}: ownership record is missing/malformed/incomplete — refusing to signal"
    return 0
  fi
  pgid="$E1_META_PGID"

  if ! e1_is_canonical_pgid "$pgid"; then
    echo "::warning::${svc}: ownership record has a non-canonical pgid ('${pgid}') — refusing to signal"
    return 0
  fi
  if [ "$E1_META_TOKEN" != "$token" ] || [ "$E1_META_SVC" != "$svc" ]; then
    echo "::warning::${svc}: ownership record does not match this run — refusing to signal"
    return 0
  fi
  if e1_is_canonical_pgid "$own" && [ "$pgid" -eq "$own" ]; then
    echo "::warning::${svc}: recorded pgid ${pgid} is the cleanup shell's own process group — refusing to signal"
    return 0
  fi
  if ! kill -0 "$pgid" 2>/dev/null; then
    echo "${svc}: session leader ${pgid} is not alive (crashed / already reaped) — nothing to signal"
    return 0
  fi

  # Full live-ownership proof (exact NUL-delimited environ record, H1),
  # re-checked IMMEDIATELY before signalling — the checks above can be stale
  # by the time we act, so ownership is proven again right here, right
  # before TERM, to defend against PID/PGID reuse in that gap.
  if ! e1_verify_live_ownership "$svc" "$token" >/dev/null; then
    echo "::warning::${svc}: pid ${pgid} is alive but is NOT this run's owned E1 session (pid/pgid reuse) — refusing to signal"
    return 0
  fi

  # Ownership proven — terminate the whole group: supervisor, env, npx, tsx,
  # node and any grandchildren. Bounded TERM wait, then KILL.
  kill -TERM -"$pgid" 2>/dev/null
  n=0
  while [ "$n" -lt 20 ]; do
    kill -0 -"$pgid" 2>/dev/null || break
    sleep 0.25
    n=$((n + 1))
  done
  if kill -0 -"$pgid" 2>/dev/null; then
    # SIGTERM was ignored/slow — the bounded wait was enough time for this
    # pgid to have exited and been reused by something unrelated, so
    # ownership is proven a THIRD time before ever escalating to SIGKILL.
    if ! e1_verify_live_ownership "$svc" "$token" >/dev/null; then
      echo "::warning::${svc}: ownership no longer provable before SIGKILL escalation — refusing to escalate"
      return 0
    fi
    kill -KILL -"$pgid" 2>/dev/null
    sleep 0.25
  fi
  if kill -0 -"$pgid" 2>/dev/null; then
    echo "::warning::${svc}: owned process group ${pgid} still present after SIGKILL"
  else
    echo "stopped ${svc} (owned process group ${pgid})"
  fi
}

# --- cleanup ALL services. $1 = run token (from /tmp/kpss-svc/run-token). ---
e1_cleanup_all() {
  local token="${1:-}" own svc
  own="$(e1_own_pgid)"
  if ! e1_is_canonical_pgid "$own"; then
    echo "::warning::cleanup shell own PGID could not be resolved canonically — skipping all signalling (fail-closed)"
    return 0
  fi
  if ! e1_is_safe_meta_value "$token"; then
    echo "::warning::E1 run token unavailable — cannot prove ownership of any group; skipping all signalling (fail-closed)"
    return 0
  fi
  for svc in $E1_SERVICES; do
    e1_cleanup_service "$svc" "$token" "$own"
  done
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
