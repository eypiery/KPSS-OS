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
#   H1  the PGID record is read RAW and accepted only if it is a canonical
#       decimal integer > 1 (digits only, no sign, no whitespace, no leading
#       zero). Malformed text is never transformed into a target.
#   M1  the launcher writes + verifies its ownership record BEFORE exec'ing the
#       service; a write/verify failure means the service never starts and the
#       Start step fails.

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

# canonical numeric process-group id of the calling shell (no padding, no spaces)
e1_own_pgid() {
  ps -o pgid= -p "$$" 2>/dev/null | awk 'NR==1 { n = $1 + 0; if (n > 0) printf "%d", n }'
}

# --- launch ONE service under a fail-closed setsid supervisor ---
#   $1 svc   $2 run-token   $3.. : NAME=VALUE env assignments for the service
# The supervisor (a setsid'd `bash -c`) is the session/group leader. It writes
# its own canonical PGID + the run token to <svc>.own, verifies the readback,
# and ONLY THEN exec's the service. `set -e` guarantees a failed or unverifiable
# write aborts before exec — the service does not start.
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
      test "$(sed -n "s/^pgid=//p" "$meta" | head -n1)"  = "$$"
      test "$(sed -n "s/^token=//p" "$meta" | head -n1)" = "$token"
      test "$(sed -n "s/^svc=//p" "$meta" | head -n1)"   = "$svc"
      exec ${entry}
    ' kpss-e1 "$svc" "$token" "$meta" "${E1_SERVICE_ENTRY:-npx tsx services/${svc}-api/src/index.ts}" \
    > "$log" 2>&1 < /dev/null &
}

# --- confirm every service durably recorded a canonical-PGID ownership record;
#     return non-zero (fail the Start step) if any did not. $1 = deciseconds. ---
e1_confirm_tracking() {
  local budget="${1:-50}" svc i pgid failed=0
  for svc in $E1_SERVICES; do
    i=0
    while [ "$i" -lt "$budget" ]; do
      [ -s "$(e1_meta_file "$svc")" ] && break
      sleep 0.1
      i=$((i + 1))
    done
    pgid="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$svc")" 2>/dev/null | head -n1)"
    if [ -s "$(e1_meta_file "$svc")" ] && e1_is_canonical_pgid "$pgid"; then
      echo "  ${svc}: owned session/process-group ${pgid}"
    else
      echo "::error::${svc} did not durably record a canonical E1 ownership record — launch failed"
      failed=1
    fi
  done
  return "$failed"
}

# --- cleanup ONE service: signal its group ONLY if ownership is proven ---
#   $1 svc   $2 run-token   $3 cleanup-shell own-pgid (canonical or empty)
e1_cleanup_service() {
  local svc="$1" token="$2" own="$3"
  local meta pgid rtoken rsvc environ n
  meta="$(e1_meta_file "$svc")"

  if [ ! -f "$meta" ]; then
    echo "${svc}: no ownership record (never started / already reaped) — skipped"
    return 0
  fi
  pgid="$(sed -n 's/^pgid=//p' "$meta" | head -n1)"
  rtoken="$(sed -n 's/^token=//p' "$meta" | head -n1)"
  rsvc="$(sed -n 's/^svc=//p' "$meta" | head -n1)"

  if ! e1_is_canonical_pgid "$pgid"; then
    echo "::warning::${svc}: ownership record has a non-canonical pgid ('${pgid}') — refusing to signal"
    return 0
  fi
  if [ -z "$rtoken" ] || [ "$rtoken" != "$token" ] || [ "$rsvc" != "$svc" ]; then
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
  environ=""
  [ -r "/proc/${pgid}/environ" ] && environ="$(tr '\0' '\n' < "/proc/${pgid}/environ" 2>/dev/null)"
  if ! printf '%s\n' "$environ" | grep -qxF "KPSS_E1_OWN=${token}:${svc}"; then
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
  if [ -z "$token" ]; then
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
