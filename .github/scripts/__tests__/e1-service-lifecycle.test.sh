#!/usr/bin/env bash
# Regression coverage for .github/scripts/e1-service-lifecycle.sh and
# .github/scripts/e1-service-supervisor.mjs.
#
# Codex findings addressed (across remediation waves; CLOSED items are
# re-proven here on every run, never assumed):
#   H1 (closed, re-proven)   — NUL-boundary environ ownership impersonation.
#   M1 (closed, re-proven)   — metadata reader correct-output+nonzero-exit.
#   M2/M3 (closed, re-proven)— complete ownership / own-PGID raw validation.
#   SIGNAL-TARGET MISMATCH (HIGH, closed, re-proven) — a verifier must never
#       let its caller signal a DIFFERENT pgid than the one just verified.
#   METADATA PARSER BYPASS (closed, re-proven) — exact byte-safe 3-record
#       shape, never "line 4 happens to read empty".
#   FAKE-READER TEST BUG (closed, re-proven) — hit-marker proves the shim
#       branch actually fired.
#   SUPERVISOR TIMEOUT — an earlier version self-exited after an
#       unconditional 120s ceiling even with live descendants, destroying
#       the ownership anchor mid-teardown. Removed; re-proven with a test
#       that runs PAST 120 seconds.
#   DEAD ANCHOR != DEAD GROUP — a process group survives its leader's death;
#       cleanup must distinguish "leader dead, group also gone" (success)
#       from "leader dead, group still exists" (unresolved failure).
#   LOST TRACKING != NEVER STARTED — a run-scoped launch marker lets cleanup
#       tell "never launched" (benign) apart from "launched, but tracking
#       metadata is now missing" (a cleanup failure).
#   OWN-PGID NUL LOSS — Bash command substitution silently DELETES embedded
#       NUL bytes (not truncates), which could turn "42\0042\n" into the
#       plausible-looking "4242"; own-PGID discovery now rejects any NUL
#       byte-safely before any command substitution touches the raw bytes.
#   OWN-PGID READER STATUS — the final extraction read's own exit status is
#       checked explicitly, mirroring the M1 fix.
#   VERIFIER EXIT STATUS (LOW) — every verification call site requires BOTH
#       the call's own exit status AND the returned value matching the
#       expected pgid — never just "did it print something".
#   REAL-CHAIN FALSE-POSITIVE COVERAGE — an earlier version of these
#       real-npx/tsx tests never actually confirmed the fixture (or its
#       grandchild) had started before declaring the scenario proven.
#       Rewritten to require an explicit, fixture-written ready marker
#       (containing the fixture's own PID) before any precondition or
#       cleanup assertion is made, and to FAIL the test outright if that
#       marker is never observed.
#
# Uses ONLY fake local processes (setsid'd `sleep` trees, tiny shell/node
# scripts, and PATH-shimmed `sed`/`ps`), plus — where npx/tsx are available —
# a throwaway, non-production TypeScript fixture run through the REAL
# npx/tsx toolchain to reproduce Codex's actual observed process topology.
# Touches no external infrastructure. Intended to run in an isolated Linux
# container (ubuntu:24.04, --init --network none).
set -uo pipefail

LIB_DIR="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=../e1-service-lifecycle.sh
source "$LIB_DIR/e1-service-lifecycle.sh"

WORK="$(mktemp -d)"
export E1_SVC_DIR="$WORK"
export E1_SERVICES="alpha beta gamma"
TOKEN="e1-testtoken-$$-aaaaaaaa"

PASS=0
FAIL=0
pass() { PASS=$((PASS + 1)); printf 'ok    %s\n' "$1"; }
fail() { FAIL=$((FAIL + 1)); printf 'FAIL  %s\n' "$1"; }

# ---------------------------------------------------------------------------
# helpers — fake "owned service": setsid session, writes a launch marker +
# .own with its PGID, spawns a parent->child->grandchild tree, becomes
# `sleep` as the leader.
# ---------------------------------------------------------------------------
FAKE_PIDS=()

start_fake_owned() { # $1 svc  $2 token  [$3 "stubborn" -> ignore SIGTERM]
  local svc="$1" token="$2" mode="${3:-normal}"
  printf 'token=%s\nsvc=%s\n' "$token" "$svc" > "$(e1_launch_file "$svc")"
  setsid env "KPSS_E1_OWN=${token}:${svc}" bash -c '
    svc="$1"; token="$2"; dir="$3"; mode="$4"
    printf "pgid=%s\ntoken=%s\nsvc=%s\n" "$$" "$token" "$svc" > "$dir/$svc.own"
    ( ( sleep 300 ) & sleep 300 ) &
    if [ "$mode" = "stubborn" ]; then
      trap "" TERM INT
      while :; do sleep 1; done
    else
      exec sleep 300
    fi
  ' fake "$svc" "$token" "$E1_SVC_DIR" "$mode" >/dev/null 2>&1 &
  FAKE_PIDS+=("$!")
  local i=0
  while [ "$i" -lt 60 ]; do
    [ -s "$E1_SVC_DIR/${svc}.own" ] && return 0
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

# a bare unrelated process WITHOUT the ownership env var
start_unrelated() {
  setsid sleep 300 >/dev/null 2>&1 &
  FAKE_PIDS+=("$!")
  local p
  p="$(ps -o pgid= -p "$!" 2>/dev/null | awk '{printf "%d",$1}')"
  printf '%s' "$p"
}

# an unrelated process carrying an IMPERSONATION env var. $1=env assignment
start_impersonator() {
  local envassign="$1"
  setsid env "$envassign" sleep 300 >/dev/null 2>&1 &
  FAKE_PIDS+=("$!")
  local p
  p="$(ps -o pgid= -p "$!" 2>/dev/null | awk '{printf "%d",$1}')"
  printf '%s' "$p"
}

pgid_alive()   { kill -0 -"$1" 2>/dev/null; }
group_size()   { ps -e -o pgid= | tr -d ' ' | grep -c "^$1$"; }

cleanup_fakes() {
  local p
  for p in "${FAKE_PIDS[@]:-}"; do
    [ -n "$p" ] || continue
    local g
    g="$(ps -o pgid= -p "$p" 2>/dev/null | awk '{printf "%d",$1}')"
    [ -n "$g" ] && kill -KILL -"$g" 2>/dev/null
  done
  pkill -f "fake-svc" 2>/dev/null
  pkill -f "e1-fixture-service" 2>/dev/null
  rm -rf "$WORK"
}
trap cleanup_fakes EXIT

set_own_record() { # $1 svc  $2 raw-pgid-string  [$3 token]  [$4 svc-in-record]
  printf 'pgid=%s\ntoken=%s\nsvc=%s\n' "$2" "${3:-$TOKEN}" "${4:-$1}" > "$(e1_meta_file "$1")"
}

# e1_launch_service backgrounds its setsid supervisor with `&` and returns
# immediately -- the .own file is written asynchronously moments later.
# Reading it without waiting is a race; poll for it the same way
# start_fake_owned does.
wait_for_own() { # $1=svc  [$2=budget deciseconds]
  local svc="$1" budget="${2:-100}" i=0
  while [ "$i" -lt "$budget" ]; do
    [ -s "$(e1_meta_file "$svc")" ] && return 0
    sleep 0.1
    i=$((i + 1))
  done
  return 1
}

OWN_PGID="$(e1_own_pgid)"

echo "======================================================================"
echo "H1 — strict canonical PGID validation (raw record, no transformation)"
echo "======================================================================"
for good in 2 3 42 123 99999 4194304; do
  if e1_is_canonical_pgid "$good"; then pass "accept canonical '$good'"; else fail "accept canonical '$good'"; fi
done
for bad in "" "abc" "12abc" "abc12" "12 34" " 123" "123 " "00" "01" "00123" "007" "-123" "+123" "0" "1" "1e3" "0x2a" "  " "12
34"; do
  if e1_is_canonical_pgid "$bad"; then fail "reject '$bad'"; else pass "reject '$bad'"; fi
done
e1_is_canonical_pgid "12abc"  || pass "mixed text '12abc' is NOT turned into 12"
e1_is_canonical_pgid "abc123" || pass "mixed text 'abc123' is NOT turned into 123"
e1_is_canonical_pgid "00"     || pass "'00' rejected"
e1_is_canonical_pgid "01"     || pass "'01' rejected"
if [ -n "$OWN_PGID" ]; then
  e1_is_canonical_pgid "0${OWN_PGID}" || pass "zero-padded own PGID '0${OWN_PGID}' rejected before any own-group comparison"
fi

echo
echo "======================================================================"
echo "M3/M4/M5 — own-PGID discovery: exactly-one-record + NUL-safety + reader status"
echo "======================================================================"
FAKEPS_DIR="$WORK/fakeps"
mkdir -p "$FAKEPS_DIR"

own_pgid_case() { # $1=description  $2=raw ps output (as a printf-escaped literal)  $3=expected result ("" for reject)
  local desc="$1" rawfmt="$2" expected="$3" result
  cat > "$FAKEPS_DIR/ps" <<EOF
#!/usr/bin/env bash
printf '$rawfmt'
EOF
  chmod +x "$FAKEPS_DIR/ps"
  result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
  if [ "$result" = "$expected" ]; then
    pass "own-pgid: $desc -> '$expected'"
  else
    fail "own-pgid: $desc -> expected '$expected' got '$result'"
  fi
}

own_pgid_case "legitimate ps whitespace around canonical value" '   4242   \n' "4242"
own_pgid_case "mixed text 12abc"                                '12abc\n'      ""
own_pgid_case "internal space 1 23"                             '1 23\n'       ""
own_pgid_case "leading-zero 00123"                              '00123\n'      ""
own_pgid_case "trailing blank line after the value"             '4242\n\n'     ""
own_pgid_case "leading blank line before the value"             '\n4242\n'     ""
own_pgid_case "two records (extra nonblank line)"               '4242\n9999\n' ""
own_pgid_case "empty ps output"                                 ''             ""
own_pgid_case "value with no trailing newline at all"           '4242'         ""
own_pgid_case "trailing blank after canonical + space line"     '4242\n \n'    ""

# --- M4: embedded NUL byte must be rejected byte-safely, BEFORE command
#     substitution silently deletes it (Codex's exact repro: 34 32 00 34 32
#     0a = "42<NUL>42\n", which command substitution turns into the
#     plausible-looking "4242"). ---
printf '#!/usr/bin/env bash\nprintf "42\\000" ; printf "42\\n"\n' > "$FAKEPS_DIR/ps"
chmod +x "$FAKEPS_DIR/ps"
nul_result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
nul_rc=$?
if [ "$nul_rc" -ne 0 ] && [ -z "$nul_result" ]; then
  pass "own-pgid: embedded NUL byte ('42<NUL>42\\n') rejected byte-safely, never coerced to '4242'"
else
  fail "own-pgid: embedded NUL byte was accepted -> '$nul_result' rc=$nul_rc"
fi

# --- M5: a reader (ps itself) that prints the correct value but exits
#     non-zero must be rejected — status is checked separately from bytes. ---
cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf '   4242   \n'
exit 9
EOF
chmod +x "$FAKEPS_DIR/ps"
producer_result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
producer_rc=$?
if [ "$producer_rc" -ne 0 ] && [ -z "$producer_result" ]; then
  pass "own-pgid: ps produced correct text but exited 9 -> rejected (reader status checked, not just bytes)"
else
  fail "own-pgid: ps exit status ignored -> '$producer_result' rc=$producer_rc"
fi

# --- M5 (second vector): the FINAL extraction read (sed) prints the correct
#     value but exits non-zero — a distinct code path from the ps capture
#     above, and the one Codex's independent repro actually exercised. ---
FAKESED_OWNPGID_DIR="$WORK/fakesed-ownpgid"
mkdir -p "$FAKESED_OWNPGID_DIR"
cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf '   4242   \n'
EOF
chmod +x "$FAKEPS_DIR/ps"
cat > "$FAKESED_OWNPGID_DIR/sed" <<'EOF'
#!/usr/bin/env bash
if [ "$1" = "-n" ] && [ "$2" = "1p" ]; then
  printf '   4242   \n'
  exit 9
fi
exec command -p sed "$@"
EOF
chmod +x "$FAKESED_OWNPGID_DIR/sed"
reader_result="$(PATH="$FAKESED_OWNPGID_DIR:$FAKEPS_DIR:$PATH" e1_own_pgid)"
reader_rc=$?
if [ "$reader_rc" -ne 0 ] && [ -z "$reader_result" ]; then
  pass "own-pgid: extraction reader printed correct text but exited 9 -> rejected"
else
  fail "own-pgid: extraction reader exit status ignored -> '$reader_result' rc=$reader_rc"
fi

echo
echo "======================================================================"
echo "H1 — exact NUL-delimited environ ownership proof"
echo "======================================================================"

start_fake_owned h1c "$TOKEN" || fail "H1-C: could not start fake h1c"
H1C_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file h1c)")"
if e1_verify_live_ownership h1c "$TOKEN" "$H1C_PGID" >/dev/null 2>&1; then
  pass "exact NUL-delimited KPSS_E1_OWN entry accepted"
else
  fail "exact correct ownership entry was rejected"
fi
e1_cleanup_service h1c "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

h1a_env="FOO=$(printf 'unrelated-value\nKPSS_E1_OWN=%s:%s' "$TOKEN" "h1a")"
H1A_PGID="$(start_impersonator "$h1a_env")"
set_own_record h1a "$H1A_PGID"
if e1_verify_live_ownership h1a "$TOKEN" "$H1A_PGID" >/dev/null 2>&1; then
  fail "embedded-newline impersonation was ACCEPTED (H1 regression)"
else
  pass "embedded-newline impersonation rejected by exact NUL-record match"
fi
out="$(e1_cleanup_service h1a "$TOKEN" "$OWN_PGID")"
if pgid_alive "$H1A_PGID" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "unrelated process left untouched — cleanup refused to signal it"
else
  fail "unrelated process mis-handled ('$out') alive=$(pgid_alive "$H1A_PGID"; echo $?)"
fi
kill -KILL -"$H1A_PGID" 2>/dev/null

H1B1_PGID="$(start_impersonator "OTHER_KPSS_E1_OWN=${TOKEN}:h1b1")"
set_own_record h1b1 "$H1B1_PGID"
if e1_verify_live_ownership h1b1 "$TOKEN" "$H1B1_PGID" >/dev/null 2>&1; then
  fail "'OTHER_KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "'OTHER_KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B1_PGID" 2>/dev/null

H1B2_PGID="$(start_impersonator "FOO=KPSS_E1_OWN=${TOKEN}:h1b2")"
set_own_record h1b2 "$H1B2_PGID"
if e1_verify_live_ownership h1b2 "$TOKEN" "$H1B2_PGID" >/dev/null 2>&1; then
  fail "'FOO=KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "'FOO=KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B2_PGID" 2>/dev/null

H1D_PGID="$(start_impersonator "KPSS_E1_OWN=OTHER-TOKEN:h1d")"
set_own_record h1d "$H1D_PGID"
if e1_verify_live_ownership h1d "$TOKEN" "$H1D_PGID" >/dev/null 2>&1; then
  fail "wrong live token was ACCEPTED"
else
  pass "wrong live token rejected"
fi
kill -KILL -"$H1D_PGID" 2>/dev/null

H1E_PGID="$(start_impersonator "KPSS_E1_OWN=${TOKEN}:some-other-service")"
set_own_record h1e "$H1E_PGID"
if e1_verify_live_ownership h1e "$TOKEN" "$H1E_PGID" >/dev/null 2>&1; then
  fail "wrong live svc was ACCEPTED"
else
  pass "wrong live svc rejected"
fi
kill -KILL -"$H1E_PGID" 2>/dev/null

(
  sh -c 'exit 0' &
  echo "$!" > "$WORK/zpid"
  sleep 5
) &
ZOMBIE_PARENT=$!
FAKE_PIDS+=("$ZOMBIE_PARENT")
zi=0
while [ "$zi" -lt 30 ]; do
  [ -s "$WORK/zpid" ] && break
  sleep 0.1
  zi=$((zi + 1))
done
zpid="$(cat "$WORK/zpid" 2>/dev/null || true)"
sleep 0.3
if [ -n "$zpid" ] && kill -0 "$zpid" 2>/dev/null; then
  set_own_record zpidsvc "$zpid"
  if e1_verify_live_ownership zpidsvc "$TOKEN" "$zpid" >/dev/null 2>&1; then
    fail "zombie /proc/<pgid>/environ read was ACCEPTED as live ownership"
  else
    pass "zombie process (environ unreadable/empty) handled fail-closed"
  fi
else
  echo "skip  could not reliably reproduce a zombie in this environment — read failure is still fail-closed by construction"
fi
kill -KILL "$ZOMBIE_PARENT" 2>/dev/null

echo
echo "======================================================================"
echo "SIGNAL-TARGET BINDING — metadata swap between parse and signal (HIGH)"
echo "======================================================================"
SWAP_A_PGID="$(start_unrelated)"
start_fake_owned swapsvc "$TOKEN" || fail "swap-setup: could not start fake swapsvc (B)"
SWAP_B_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file swapsvc)")"

set_own_record swapsvc "$SWAP_A_PGID"
e1_parse_meta "$(e1_meta_file swapsvc)" || fail "swap-setup: could not parse initial A record"
pgid0="$E1_META_PGID"
[ "$pgid0" = "$SWAP_A_PGID" ] || fail "swap-setup: pgid0 did not capture A"

set_own_record swapsvc "$SWAP_B_PGID"   # metadata swapped mid-flight to B

if e1_verify_live_ownership swapsvc "$TOKEN" "$pgid0" >/dev/null 2>&1; then
  fail "verify_live_ownership(stale A) incorrectly SUCCEEDED after the record changed to B"
else
  pass "verify_live_ownership bound to the stale cached pgid (A) fails closed after a metadata swap"
fi

verified_b="$(e1_verify_live_ownership swapsvc "$TOKEN" "$SWAP_B_PGID")"
if [ -n "$verified_b" ] && [ "$verified_b" = "$SWAP_B_PGID" ]; then
  pass "verify_live_ownership(fresh B) succeeds and returns EXACTLY B, never a different value"
else
  fail "verify_live_ownership(B) did not return B ('$verified_b')"
fi

out="$(e1_cleanup_service swapsvc "$TOKEN" "$OWN_PGID")"
if pgid_alive "$SWAP_A_PGID"; then
  pass "e1_cleanup_service never signalled the stale cached pgid (A) — unrelated A survives"
else
  fail "unrelated group A was killed — signal-target binding regressed"
fi
sleep 0.3
if ! pgid_alive "$SWAP_B_PGID"; then
  pass "the CURRENT, legitimately-owned target (B) was the one actually torn down"
else
  fail "B (the current, legitimately-owned target) was NOT cleaned up ('$out')"
fi
kill -KILL -"$SWAP_A_PGID" 2>/dev/null
kill -KILL -"$SWAP_B_PGID" 2>/dev/null

echo
echo "======================================================================"
echo "VERIFIER EXIT STATUS (LOW) — caller must check status, not just text"
echo "======================================================================"

# --- pre-SIGTERM: a shadowed verifier prints the RIGHT pgid but exits
#     non-zero. e1_cleanup_service must refuse to signal. ---
start_fake_owned verifierbad "$TOKEN" || fail "verifier-setup: could not start fake verifierbad"
VB_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file verifierbad)")"
(
  e1_verify_live_ownership() { printf '%s' "$3"; return 9; }
  out="$(e1_cleanup_service verifierbad "$TOKEN" "$OWN_PGID")"
  rc=$?
  if [ "$rc" -ne 0 ] && pgid_alive "$VB_PGID"; then
    echo "PASS_MARK"
  fi
  echo "OUT: $out RC: $rc"
) > "$WORK/verifierbad.out" 2>&1
if grep -q "PASS_MARK" "$WORK/verifierbad.out"; then
  pass "pre-SIGTERM: caller rejects a verifier that prints the right pgid but exits nonzero"
else
  fail "pre-SIGTERM: caller incorrectly proceeded on print-only success ($(cat "$WORK/verifierbad.out"))"
fi
kill -KILL -"$VB_PGID" 2>/dev/null

# --- pre-SIGKILL: the FIRST verification (pre-SIGTERM) genuinely succeeds
#     (so SIGTERM really is sent to a stubborn/TERM-resistant process), but
#     the SECOND call (pre-SIGKILL re-check) prints the right pgid and
#     exits non-zero. e1_cleanup_service must refuse to escalate. ---
start_fake_owned verifierbad2 "$TOKEN" stubborn || fail "verifier-setup: could not start stubborn verifierbad2"
VB2_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file verifierbad2)")"
# NOTE: e1_cleanup_service's two verification calls each happen inside their
# OWN `$(...)` command substitution, and command substitution always forks a
# subshell in Bash -- an in-memory counter variable would reset to 0 (fresh
# fork) on every single call, never actually reaching "call #2". A counter
# FILE is needed so the count survives across those separate forks.
VB2_COUNTER="$WORK/verifierbad2.calls"
echo 0 > "$VB2_COUNTER"
(
  eval "$(declare -f e1_verify_live_ownership | sed '1s/^e1_verify_live_ownership/e1_verify_live_ownership_real/')"
  e1_verify_live_ownership() {
    local n
    n="$(cat "$VB2_COUNTER" 2>/dev/null || echo 0)"
    n=$((n + 1))
    echo "$n" > "$VB2_COUNTER"
    if [ "$n" -ge 2 ]; then
      printf '%s' "$3"
      return 9
    fi
    e1_verify_live_ownership_real "$@"
  }
  out="$(e1_cleanup_service verifierbad2 "$TOKEN" "$OWN_PGID")"
  rc=$?
  if [ "$rc" -ne 0 ] && pgid_alive "$VB2_PGID"; then
    echo "PASS_MARK"
  fi
  echo "OUT: $out RC: $rc"
) > "$WORK/verifierbad2.out" 2>&1
if grep -q "PASS_MARK" "$WORK/verifierbad2.out"; then
  pass "pre-SIGKILL: caller rejects a re-check verifier that prints the right pgid but exits nonzero"
else
  fail "pre-SIGKILL: caller incorrectly escalated on print-only success ($(cat "$WORK/verifierbad2.out"))"
fi
kill -KILL -"$VB2_PGID" 2>/dev/null

echo
echo "======================================================================"
echo "M1 — tracking-before-exec read-back checks EXIT STATUS, not just text"
echo "======================================================================"
FAKESED_DIR="$WORK/fakesed"
mkdir -p "$FAKESED_DIR"
cat > "$FAKESED_DIR/sed" <<'FAKESED_EOF'
#!/usr/bin/env bash
# Real invocation shape from the launcher: `sed -n "<addr>{s/^field=//p}" file`
# -> argv = ( -n  <script>  <file> ). The script is $2, NOT $1 (an earlier
# version of this shim matched on $1, which is always "-n", so it never
# actually poisoned anything -- Codex "fix the fake reader tests" finding).
script="$2"
field=""
case "$script" in
  '1{s/^pgid=//p}')  field=pgid ;;
  '2{s/^token=//p}') field=token ;;
  '3{s/^svc=//p}')   field=svc ;;
esac
if [ -n "$field" ] && [ "${E1_TEST_POISON_FIELD:-}" = "$field" ]; then
  : > "${E1_TEST_POISON_HIT_DIR:?E1_TEST_POISON_HIT_DIR not set}/${field}.hit"
  command -p sed "$@"
  exit 9
fi
# NOTE: cannot `exec` here -- `command` is a shell builtin, not a file on
# disk, and `exec` requires an executable to replace the process image with.
# A plain (non-exec'd) invocation correctly becomes this script's own exit
# status since it is the last command run.
command -p sed "$@"
FAKESED_EOF
chmod +x "$FAKESED_DIR/sed"

poison_readback_test() { # $1 = field name  $2 = test label
  local field="$1" label="$2" svc mark fake_svc hitdir
  svc="poison-${field}"
  mark="$WORK/${svc}.ran"
  hitdir="$WORK/${svc}.hits"
  rm -f "$mark"
  rm -rf "$hitdir"
  mkdir -p "$hitdir"
  fake_svc="$WORK/fake-svc-${svc}.sh"
  printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$mark" > "$fake_svc"
  chmod +x "$fake_svc"
  (
    export PATH="$FAKESED_DIR:$PATH"
    export E1_TEST_POISON_FIELD="$field"
    export E1_TEST_POISON_HIT_DIR="$hitdir"
    export E1_SERVICE_ENTRY="$fake_svc"
    e1_launch_service "$svc" "$TOKEN" 2>/dev/null
  )
  sleep 0.6
  if [ ! -f "${hitdir}/${field}.hit" ]; then
    fail "${label}: fake-sed poison branch for '${field}' was never reached (would be a false-positive regression)"
  elif [ -f "$mark" ]; then
    fail "${label}: shim branch fired but service STILL executed despite ${field} read-back exiting non-zero"
  else
    pass "${label}: ${field} read-back printed correct text but exited non-zero -> shim branch reached AND service did NOT exec"
  fi
  pkill -f "fake-svc-${svc}.sh" 2>/dev/null
}
poison_readback_test pgid  "G"
poison_readback_test token "H"
poison_readback_test svc   "I"

echo
echo "======================================================================"
echo "TRUE metadata write/rename/read-back failure -> service MUST NOT exec"
echo "(log redirection succeeds; ONLY the ownership-metadata path fails)"
echo "======================================================================"
META_DIR_MISSING="$WORK/meta-parent-missing-$$"     # parent dir deliberately never created
MARK_Q="$WORK/svcQ.ran"
rm -f "$MARK_Q"
FAKE_SVC_Q="$WORK/fake-svcQ.sh"
printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$MARK_Q" > "$FAKE_SVC_Q"
chmod +x "$FAKE_SVC_Q"
(
  e1_meta_file() { printf '%s/%s.own\n' "$META_DIR_MISSING" "$1"; }
  export E1_SERVICE_ENTRY="$FAKE_SVC_Q"
  e1_launch_service svcQ "$TOKEN" 2>/dev/null
)
sleep 0.6
Q_LOG="$(e1_log_file svcQ)"
if [ -e "$Q_LOG" ] && [ ! -f "$MARK_Q" ]; then
  pass "service log redirection succeeded; metadata write/rename/read-back failed; fake executable NEVER ran"
else
  fail "log_exists=$( [ -e "$Q_LOG" ] && echo yes || echo no ) executable_ran=$( [ -f "$MARK_Q" ] && echo yes || echo no )"
fi
pkill -f "fake-svcQ.sh" 2>/dev/null

echo
echo "======================================================================"
echo "e1_launch_service validates svc/token BEFORE any process starts"
echo "======================================================================"
UNSAFE_TOKEN="$(printf 'bad\ntoken')"
MARK_UNSAFE="$WORK/unsafe-launch.ran"
rm -f "$MARK_UNSAFE"
FAKE_SVC_UNSAFE="$WORK/fake-svc-unsafe.sh"
printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$MARK_UNSAFE" > "$FAKE_SVC_UNSAFE"
chmod +x "$FAKE_SVC_UNSAFE"
(
  export E1_SERVICE_ENTRY="$FAKE_SVC_UNSAFE"
  e1_launch_service "unsafe-svc" "$UNSAFE_TOKEN" 2>/dev/null
)
rc=$?
sleep 0.4
if [ "$rc" -ne 0 ] && [ ! -f "$MARK_UNSAFE" ]; then
  pass "unsafe (newline-embedded) token rejected before setsid/exec — fake executable never ran"
else
  fail "unsafe token was not rejected (rc=$rc, ran=$([ -f "$MARK_UNSAFE" ] && echo yes || echo no))"
fi
pkill -f "fake-svc-unsafe.sh" 2>/dev/null

MARK_UNSAFE2="$WORK/unsafe-launch2.ran"
rm -f "$MARK_UNSAFE2"
FAKE_SVC_UNSAFE2="$WORK/fake-svc-unsafe2.sh"
printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$MARK_UNSAFE2" > "$FAKE_SVC_UNSAFE2"
chmod +x "$FAKE_SVC_UNSAFE2"
(
  export E1_SERVICE_ENTRY="$FAKE_SVC_UNSAFE2"
  e1_launch_service "unsafe svc with space" "$TOKEN" 2>/dev/null
)
rc=$?
sleep 0.4
if [ "$rc" -ne 0 ] && [ ! -f "$MARK_UNSAFE2" ]; then
  pass "unsafe (space-embedded) svc name rejected before setsid/exec"
else
  fail "unsafe svc name was not rejected (rc=$rc)"
fi
pkill -f "fake-svc-unsafe2.sh" 2>/dev/null

echo
echo "======================================================================"
echo "LAUNCH MARKER write failure -> service MUST NOT start (section 5)"
echo "======================================================================"
LM_MARKER_DIR_MISSING="$WORK/launch-marker-parent-missing-$$"
MARK_LM="$WORK/svcLM.ran"
rm -f "$MARK_LM"
FAKE_SVC_LM="$WORK/fake-svcLM.sh"
printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$MARK_LM" > "$FAKE_SVC_LM"
chmod +x "$FAKE_SVC_LM"
(
  e1_launch_file() { printf '%s/%s.launch\n' "$LM_MARKER_DIR_MISSING" "$1"; }
  export E1_SERVICE_ENTRY="$FAKE_SVC_LM"
  e1_launch_service svcLM "$TOKEN" 2>/dev/null
)
lm_rc=$?
sleep 0.4
if [ "$lm_rc" -ne 0 ] && [ ! -f "$MARK_LM" ] && [ ! -e "$(e1_meta_file svcLM)" ]; then
  pass "launch-marker write failure -> refused before setsid; fake executable never ran; no ownership record either"
else
  fail "launch-marker write failure mis-handled (rc=$lm_rc ran=$([ -f "$MARK_LM" ] && echo yes || echo no))"
fi
pkill -f "fake-svcLM.sh" 2>/dev/null

echo
echo "======================================================================"
echo "exact metadata adversarial matrix — byte-safe, exactly-3-records"
echo "======================================================================"
META_TEST_FILE="$WORK/meta-adversarial.own"

meta_case() { # $1 = description  $2 = expect "PASS" or "FAIL"
  local desc="$1" expect="$2" got
  if e1_parse_meta "$META_TEST_FILE" >/dev/null 2>&1; then got="PASS"; else got="FAIL"; fi
  if [ "$got" = "$expect" ]; then
    pass "metadata: $desc -> $expect"
  else
    fail "metadata: $desc -> expected $expect got $got"
  fi
}

printf 'pgid=123\ntoken=abc\nsvc=game\n' > "$META_TEST_FILE"
meta_case "valid exact 3 records" PASS

printf 'pgid=123\ntoken=abc\nsvc=game\n\n' > "$META_TEST_FILE"
meta_case "fourth blank line" FAIL

printf 'pgid=123\ntoken=abc\nsvc=game\n\ntoken=xyz\n' > "$META_TEST_FILE"
meta_case "blank fourth + valid-looking fifth" FAIL

printf 'pgid=123\ntoken=abc\nsvc=game\n\ntoken=abc\nsvc=game\n' > "$META_TEST_FILE"
meta_case "blank fourth + duplicate token/svc later" FAIL

printf 'pgid=123\ntoken=abc\nsvc=game\n\n\n' > "$META_TEST_FILE"
meta_case "extra trailing blank lines" FAIL

printf 'pgid=123\ntoken=abc\nsvc=game\nstray' > "$META_TEST_FILE"
meta_case "extra trailing nonblank (unterminated) line" FAIL

printf 'pgid=123\000\ntoken=abc\nsvc=game\n' > "$META_TEST_FILE"
meta_case "NUL in pgid" FAIL

printf 'pgid=123\ntoken=abc\000\nsvc=game\n' > "$META_TEST_FILE"
meta_case "NUL in token" FAIL

printf 'pgid=123\ntoken=abc\nsvc=game\000\n' > "$META_TEST_FILE"
meta_case "NUL in svc" FAIL

printf 'pgid=123\nsvc=game\n' > "$META_TEST_FILE"
meta_case "missing token" FAIL

printf 'pgid=123\ntoken=abc\n' > "$META_TEST_FILE"
meta_case "missing svc" FAIL

printf 'pgid=123\ntoken=abc\ntoken=xyz\n' > "$META_TEST_FILE"
meta_case "duplicate token (displaces svc)" FAIL

printf 'pgid=123\nsvc=game\nsvc=other\n' > "$META_TEST_FILE"
meta_case "duplicate svc (displaces token)" FAIL

printf 'token=abc\npgid=123\nsvc=game\n' > "$META_TEST_FILE"
meta_case "wrong field order" FAIL

printf 'pgid=\ntoken=abc\nsvc=game\n' > "$META_TEST_FILE"
meta_case "empty pgid value" FAIL

printf '\npgid=123\ntoken=abc\nsvc=game\n' > "$META_TEST_FILE"
meta_case "leading blank line" FAIL

echo
echo "======================================================================"
echo "M3 — never-started vs lost-tracking vs malformed launch marker"
echo "======================================================================"

# --- A: never launched (no marker, no metadata) -> benign success ---
rm -f "$(e1_meta_file neverlaunched)" "$(e1_launch_file neverlaunched)"
out="$(e1_cleanup_service neverlaunched "$TOKEN" "$OWN_PGID")"
nl_rc=$?
if [ "$nl_rc" -eq 0 ] && case "$out" in *"never started"*) true ;; *) false ;; esac; then
  pass "M3-A: never-launched service (no marker, no metadata) -> rc=0"
else
  fail "M3-A: '$out' rc=$nl_rc"
fi

# --- B: launched this run, metadata deliberately removed, group still
#        alive -> cleanup FAILURE, no unsafe signal ---
start_fake_owned losttrack "$TOKEN" || fail "M3-B-setup: could not start fake losttrack"
LT_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file losttrack)")"
rm -f "$(e1_meta_file losttrack)"     # tracking metadata lost; marker still present
out="$(e1_cleanup_service losttrack "$TOKEN" "$OWN_PGID")"
lt_rc=$?
if [ "$lt_rc" -ne 0 ] && pgid_alive "$LT_PGID" && case "$out" in *"tracking lost"*) true ;; *) false ;; esac; then
  pass "M3-B: launched-but-lost-tracking (group alive) -> rc<>0, no unsafe signal sent"
else
  fail "M3-B: '$out' rc=$lt_rc alive=$(pgid_alive "$LT_PGID"; echo $?)"
fi
kill -KILL -"$LT_PGID" 2>/dev/null

# --- C: launched this run, metadata removed, group ALSO already gone ->
#        fail-closed per the documented contract (tracking integrity lost,
#        cannot positively prove "fully torn down" without the pgid) ---
start_fake_owned losttrack2 "$TOKEN" || fail "M3-C-setup: could not start fake losttrack2"
LT2_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file losttrack2)")"
kill -KILL -"$LT2_PGID" 2>/dev/null
sleep 0.3
rm -f "$(e1_meta_file losttrack2)"
out="$(e1_cleanup_service losttrack2 "$TOKEN" "$OWN_PGID")"
lt2_rc=$?
if [ "$lt2_rc" -ne 0 ] && case "$out" in *"tracking lost"*) true ;; *) false ;; esac; then
  pass "M3-C: launched-but-lost-tracking (group also gone) -> fail-closed by contract, rc<>0"
else
  fail "M3-C: '$out' rc=$lt2_rc"
fi

# --- D: malformed launch marker for a genuinely never-started service ->
#        must NOT be trusted as proof of a launch attempt; treated the same
#        as "no marker" (benign, since there is also no metadata) ---
rm -f "$(e1_meta_file malformedmarker)"
printf 'not-the-right-shape\n' > "$(e1_launch_file malformedmarker)"
out="$(e1_cleanup_service malformedmarker "$TOKEN" "$OWN_PGID")"
mm_rc=$?
if [ "$mm_rc" -eq 0 ]; then
  pass "M3-D: malformed launch marker (no metadata either) -> benign rc=0, not trusted as a launch proof"
else
  fail "M3-D: '$out' rc=$mm_rc"
fi

# --- E: launch marker for a DIFFERENT token/svc than requested -> must not
#        be accepted as proof this run launched THIS service ---
rm -f "$(e1_meta_file wrongmarker)"
printf 'token=SOME-OTHER-TOKEN\nsvc=wrongmarker\n' > "$(e1_launch_file wrongmarker)"
out="$(e1_cleanup_service wrongmarker "$TOKEN" "$OWN_PGID")"
wm_rc=$?
if [ "$wm_rc" -eq 0 ]; then
  pass "M3-E: launch marker with a mismatched token -> not trusted, benign rc=0 (no metadata either)"
else
  fail "M3-E: '$out' rc=$wm_rc"
fi

echo
echo "======================================================================"
echo "M2 — dead leader vs dead process group (section 3)"
echo "======================================================================"

# --- dead anchor + LIVE group: kill ONLY the specific leader PID, leaving
#     its child (a different pid, same pgid) alive -> cleanup must refuse
#     and return nonzero, never guess success. ---
DA_SVC="deadanchor"
FAKE_DA="$WORK/fake-deadanchor.sh"
printf '#!/usr/bin/env bash\nexec sleep 300\n' > "$FAKE_DA"
chmod +x "$FAKE_DA"
(
  export E1_SERVICES="$DA_SVC"
  export E1_SERVICE_ENTRY="$FAKE_DA"
  e1_launch_service "$DA_SVC" "$TOKEN"
)
if ( export E1_SERVICES="$DA_SVC"; e1_confirm_tracking "$TOKEN" 50 >/dev/null 2>&1 ); then
  DA_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$DA_SVC")")"
  sleep 0.3   # let the supervisor finish spawning its child before we kill it
  kill -KILL "$DA_PGID" 2>/dev/null   # kill ONLY the supervisor's specific pid
  da_i=0
  while [ "$da_i" -lt 20 ]; do
    ! kill -0 "$DA_PGID" 2>/dev/null && kill -0 -"$DA_PGID" 2>/dev/null && break
    sleep 0.1
    da_i=$((da_i + 1))
  done
  if ! kill -0 "$DA_PGID" 2>/dev/null && kill -0 -"$DA_PGID" 2>/dev/null; then
    out="$(e1_cleanup_service "$DA_SVC" "$TOKEN" "$OWN_PGID")"
    rc=$?
    if [ "$rc" -ne 0 ] && pgid_alive "$DA_PGID" && case "$out" in *"process GROUP still exists"*) true ;; *) false ;; esac; then
      pass "dead anchor + live group: cleanup refuses ambiguous state, returns nonzero, group left alone"
    else
      fail "dead anchor + live group mis-handled ('$out') rc=$rc alive=$(pgid_alive "$DA_PGID"; echo $?)"
    fi
    kill -KILL -"$DA_PGID" 2>/dev/null
  else
    echo "skip  dead-anchor+live-group: could not reproduce in this environment (child may share the leader's fate)"
  fi
else
  fail "dead-anchor-setup: ownership could not be confirmed at launch"
fi

# --- dead anchor + DEAD group (both fully gone) -> success ---
DA2_SVC="deadanchor2"
(
  export E1_SERVICES="$DA2_SVC"
  export E1_SERVICE_ENTRY="$FAKE_DA"
  e1_launch_service "$DA2_SVC" "$TOKEN"
)
if ( export E1_SERVICES="$DA2_SVC"; e1_confirm_tracking "$TOKEN" 50 >/dev/null 2>&1 ); then
  DA2_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$DA2_SVC")")"
  kill -KILL -"$DA2_PGID" 2>/dev/null   # kill the WHOLE group this time
  sleep 0.3
  out="$(e1_cleanup_service "$DA2_SVC" "$TOKEN" "$OWN_PGID")"
  rc=$?
  if [ "$rc" -eq 0 ]; then
    pass "dead anchor + dead group: cleanup correctly returns success (fully gone)"
  else
    fail "dead anchor + dead group incorrectly returned nonzero ('$out') rc=$rc"
  fi
else
  fail "dead-anchor2-setup: ownership could not be confirmed at launch"
fi

echo
echo "======================================================================"
echo "process-group cleanup cases (A–F, K–M, O)"
echo "======================================================================"

start_fake_owned alpha "$TOKEN" || fail "A: could not start fake alpha"
A_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file alpha)")"
echo "  alpha pgid=$A_PGID group-size(before)=$(group_size "$A_PGID")"
e1_cleanup_service alpha "$TOKEN" "$OWN_PGID"
A_RC=$?
sleep 0.3
if [ "$A_RC" -eq 0 ] && ! pgid_alive "$A_PGID" && [ "$(group_size "$A_PGID")" -eq 0 ]; then
  pass "A: owned group fully terminated (parent+child+grandchild), rc=0"
else
  fail "A: residual processes in group $A_PGID or rc=$A_RC"
fi

start_fake_owned beta  "$TOKEN" || fail "B: could not start fake beta"
start_fake_owned gamma "$TOKEN" || fail "B: could not start fake gamma"
B_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file beta)")"
G_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file gamma)")"
e1_cleanup_service beta "$TOKEN" "$OWN_PGID"
sleep 0.2
if ! pgid_alive "$B_PGID" && pgid_alive "$G_PGID"; then
  pass "B: cleaning beta did not touch gamma's group"
else
  fail "B: gamma group state wrong (beta_alive=$(pgid_alive "$B_PGID"; echo $?) gamma_alive=$(pgid_alive "$G_PGID"; echo $?))"
fi
e1_cleanup_service gamma "$TOKEN" "$OWN_PGID"; sleep 0.2

start_fake_owned delta "$TOKEN" stubborn || fail "C: could not start stubborn delta"
export E1_SERVICES="alpha beta gamma delta"
D_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file delta)")"
t0=$SECONDS
e1_cleanup_service delta "$TOKEN" "$OWN_PGID"
C_RC=$?
if [ "$C_RC" -eq 0 ] && ! pgid_alive "$D_PGID"; then
  pass "C: stubborn group killed via SIGKILL escalation ($((SECONDS - t0))s, bounded, re-verified before escalating), rc=0"
else
  fail "C: stubborn group $D_PGID survived or rc=$C_RC"
fi

rm -f "$(e1_meta_file epsilon)" "$(e1_launch_file epsilon)"
out="$(e1_cleanup_service epsilon "$TOKEN" "$OWN_PGID")"
D2_RC=$?
if [ "$D2_RC" -eq 0 ] && case "$out" in *"no ownership record"*) true ;; *) false ;; esac; then
  pass "D: missing record (and no launch marker) handled safely, rc=0"
else
  fail "D: '$out' rc=$D2_RC"
fi

start_fake_owned zeta "$TOKEN" || fail "E: could not start fake zeta"
Z_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file zeta)")"
kill -KILL -"$Z_PGID" 2>/dev/null; sleep 0.3
out="$(e1_cleanup_service zeta "$TOKEN" "$OWN_PGID")"
E_RC=$?
if [ "$E_RC" -eq 0 ] && case "$out" in *"not alive"*) true ;; *) false ;; esac; then
  pass "E: dead group handled safely, rc=0"
else
  fail "E: '$out' rc=$E_RC"
fi

set_own_record eta "not-a-number-at-all"
out="$(e1_cleanup_service eta "$TOKEN" "$OWN_PGID")"
F_RC=$?
if [ "$F_RC" -ne 0 ] && case "$out" in *"non-canonical pgid"*) true ;; *) false ;; esac; then
  pass "F: nonnumeric record refused, rc<>0 (not a silent success)"
else
  fail "F: '$out' rc=$F_RC"
fi

theta_target="$(start_unrelated)"
set_own_record theta "${theta_target}xyz"
out="$(e1_cleanup_service theta "$TOKEN" "$OWN_PGID")"
if pgid_alive "$theta_target" && case "$out" in *"non-canonical pgid"*) true ;; *) false ;; esac; then
  pass "G: '${theta_target}xyz' refused; the real group ${theta_target} was NOT signalled"
else
  fail "G: mixed-text record mis-handled ('$out'), target alive=$(pgid_alive "$theta_target"; echo $?)"
fi

set_own_record iota "00";  out="$(e1_cleanup_service iota  "$TOKEN" "$OWN_PGID")"
case "$out" in *"non-canonical pgid"*) pass 'H: pgid="00" record refused' ;; *) fail "H: '$out'" ;; esac
set_own_record kappa "01"; out="$(e1_cleanup_service kappa "$TOKEN" "$OWN_PGID")"
case "$out" in *"non-canonical pgid"*) pass 'I: pgid="01" record refused' ;; *) fail "I: '$out'" ;; esac

if [ -n "$OWN_PGID" ]; then
  set_own_record lambda "0${OWN_PGID}"
  out="$(e1_cleanup_service lambda "$TOKEN" "$OWN_PGID")"
  case "$out" in *"non-canonical pgid"*) pass "J: zero-padded own PGID refused at validation" ;; *) fail "J: '$out'" ;; esac
fi

if e1_is_canonical_pgid "$OWN_PGID"; then
  set_own_record mu "$OWN_PGID"
  out="$(e1_cleanup_service mu "$TOKEN" "$OWN_PGID")"
  case "$out" in *"cleanup shell's own process group"*) pass "K: own group refused" ;; *) fail "K: '$out'" ;; esac
else
  printf 'skip  K: own PGID "%s" is non-canonical in this environment (still refused by validation)\n' "$OWN_PGID"
fi

unrelated_pgid="$(start_unrelated)"
set_own_record nu "$unrelated_pgid"
out="$(e1_cleanup_service nu "$TOKEN" "$OWN_PGID")"
if pgid_alive "$unrelated_pgid" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "L: unrelated live group ${unrelated_pgid} NOT signalled (ownership unproven)"
else
  fail "L: unrelated group mis-handled ('$out') alive=$(pgid_alive "$unrelated_pgid"; echo $?)"
fi

start_fake_owned xi "OTHER-RUN-TOKEN" || fail "M: could not start fake xi"
X_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file xi)")"
set_own_record xi "$X_PGID" "$TOKEN" xi
out="$(e1_cleanup_service xi "$TOKEN" "$OWN_PGID")"
if pgid_alive "$X_PGID" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "M: reused PGID with mismatched live token NOT signalled"
else
  fail "M: reused-PGID mis-handled ('$out') alive=$(pgid_alive "$X_PGID"; echo $?)"
fi
kill -KILL -"$X_PGID" 2>/dev/null

start_fake_owned omicron "$TOKEN" || fail "M2: could not start fake omicron"
O_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file omicron)")"
out="$(e1_cleanup_service omicron "DIFFERENT-TOKEN" "$OWN_PGID")"
if pgid_alive "$O_PGID" && case "$out" in *"does not match this run"*) true ;; *) false ;; esac; then
  pass "M2: record whose token != caller run-token NOT signalled"
else
  fail "M2: token-mismatch mis-handled ('$out')"
fi
e1_cleanup_service omicron "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

export E1_SERVICES="alpha beta gamma delta"
e1_cleanup_all "$TOKEN" >/dev/null 2>&1
O_RC1=$?
out2="$(e1_cleanup_all "$TOKEN" 2>&1)"
O_RC2=$?
if [ "$O_RC1" -eq 0 ] && [ "$O_RC2" -eq 0 ] && [ -n "$out2" ] && ! printf '%s' "$out2" | grep -q "stopped "; then
  pass "O: second cleanup pass is a safe no-op, rc=0 both passes"
else
  fail "O: second pass not idempotent -> '$out2' (rc1=$O_RC1 rc2=$O_RC2)"
fi

echo
echo "======================================================================"
echo "M2 — e1_confirm_tracking requires COMPLETE current-run ownership"
echo "======================================================================"

start_fake_owned ctok "$TOKEN" || fail "confirm-setup: could not start fake ctok"
if ( export E1_SERVICES="ctok"; e1_confirm_tracking "$TOKEN" 30 >/dev/null 2>&1 ); then
  pass "confirm: fully-owned current-run record accepted"
else
  fail "confirm: fully-owned current-run record rejected"
fi
e1_cleanup_service ctok "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

start_fake_owned ctok2 "$TOKEN" || fail "confirm-setup: could not start fake ctok2"
CT2_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok2)")"
printf 'pgid=%s\nsvc=%s\n' "$CT2_PGID" "ctok2" > "$(e1_meta_file ctok2)"
if ( export E1_SERVICES="ctok2"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "missing token field was accepted by e1_confirm_tracking"
else
  pass "missing token field rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT2_PGID" 2>/dev/null

start_fake_owned ctok3 "$TOKEN" || fail "confirm-setup: could not start fake ctok3"
CT3_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok3)")"
printf 'pgid=%s\ntoken=%s\n' "$CT3_PGID" "$TOKEN" > "$(e1_meta_file ctok3)"
if ( export E1_SERVICES="ctok3"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "missing svc field was accepted by e1_confirm_tracking"
else
  pass "missing svc field rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT3_PGID" 2>/dev/null

start_fake_owned ctok4 "$TOKEN" || fail "confirm-setup: could not start fake ctok4"
CT4_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok4)")"
printf 'pgid=%s\ntoken=%s\nsvc=%s\n' "$CT4_PGID" "WRONG-TOKEN" "ctok4" > "$(e1_meta_file ctok4)"
if ( export E1_SERVICES="ctok4"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "wrong token accepted by e1_confirm_tracking"
else
  pass "wrong token rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT4_PGID" 2>/dev/null

start_fake_owned ctok5 "$TOKEN" || fail "confirm-setup: could not start fake ctok5"
CT5_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok5)")"
printf 'pgid=%s\ntoken=%s\nsvc=%s\n' "$CT5_PGID" "$TOKEN" "some-other-svc" > "$(e1_meta_file ctok5)"
if ( export E1_SERVICES="ctok5"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "wrong svc accepted by e1_confirm_tracking"
else
  pass "wrong svc rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT5_PGID" 2>/dev/null

ctok6_target="$(start_unrelated)"
set_own_record ctok6 "$ctok6_target"
if ( export E1_SERVICES="ctok6"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "unrelated live pgid accepted by e1_confirm_tracking"
else
  pass "unrelated live pgid rejected by e1_confirm_tracking"
fi

echo
echo "======================================================================"
echo "no-silent-leak: cleanup functions return non-zero on ANY unresolved case"
echo "======================================================================"

start_fake_owned rcgood "$TOKEN" || fail "rc-setup: could not start fake rcgood"
e1_cleanup_service rcgood "$TOKEN" "$OWN_PGID" >/dev/null 2>&1
if [ $? -eq 0 ]; then pass "return-code: normal successful cleanup returns 0"; else fail "return-code: normal successful cleanup did not return 0"; fi

set_own_record rcbad "not-a-number"
e1_cleanup_service rcbad "$TOKEN" "$OWN_PGID" >/dev/null 2>&1
if [ $? -ne 0 ]; then pass "return-code: non-canonical pgid record returns non-zero"; else fail "return-code: non-canonical pgid record incorrectly returned 0"; fi

rcunrel_pgid="$(start_unrelated)"
set_own_record rcunrel "$rcunrel_pgid"
e1_cleanup_service rcunrel "$TOKEN" "$OWN_PGID" >/dev/null 2>&1
if [ $? -ne 0 ]; then pass "return-code: unproven live ownership returns non-zero"; else fail "return-code: unproven ownership incorrectly returned 0"; fi
kill -KILL -"$rcunrel_pgid" 2>/dev/null

rm -f "$(e1_meta_file rcnone)" "$(e1_launch_file rcnone)"
e1_cleanup_service rcnone "$TOKEN" "$OWN_PGID" >/dev/null 2>&1
if [ $? -eq 0 ]; then pass "return-code: never-started service (no record) returns 0"; else fail "return-code: benign no-record case incorrectly returned non-zero"; fi

start_fake_owned rcdead "$TOKEN" || fail "rc-setup: could not start fake rcdead"
RCDEAD_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file rcdead)")"
kill -KILL -"$RCDEAD_PGID" 2>/dev/null; sleep 0.3
e1_cleanup_service rcdead "$TOKEN" "$OWN_PGID" >/dev/null 2>&1
if [ $? -eq 0 ]; then pass "return-code: already-dead session returns 0"; else fail "return-code: already-dead session incorrectly returned non-zero"; fi

(
  export E1_SERVICES="rcgood2 rcbad2"
  start_fake_owned rcgood2 "$TOKEN" || fail "rc-setup: could not start fake rcgood2"
  set_own_record rcbad2 "not-a-number"
  e1_cleanup_all "$TOKEN" >/dev/null 2>&1
  if [ $? -ne 0 ]; then
    pass "return-code: e1_cleanup_all reports non-zero when ANY service is not proven safely torn down"
  else
    fail "return-code: e1_cleanup_all silently returned 0 despite an unresolved service"
  fi
)

echo
echo "======================================================================"
echo "supervisor failure-state tests (sections 2, 23, 36-39)"
echo "======================================================================"

# --- 36: child command exits nonzero with no descendants -> supervisor
#     exits promptly (nothing left to anchor); cleanup sees a fully-gone
#     group and reports success. ---
CHILDFAIL_SVC="childfail"
FAKE_CHILDFAIL="$WORK/fake-childfail.sh"
printf '#!/usr/bin/env bash\nexit 7\n' > "$FAKE_CHILDFAIL"
chmod +x "$FAKE_CHILDFAIL"
(
  export E1_SERVICES="$CHILDFAIL_SVC"
  export E1_SERVICE_ENTRY="$FAKE_CHILDFAIL"
  e1_launch_service "$CHILDFAIL_SVC" "$TOKEN"
)
wait_for_own "$CHILDFAIL_SVC" 50
CF_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$CHILDFAIL_SVC")" 2>/dev/null)"
sleep 1.0
if [ -n "$CF_PGID" ] && ! kill -0 "$CF_PGID" 2>/dev/null; then
  pass "supervisor: exits (does not linger) after its child exits nonzero with no descendants left"
else
  fail "supervisor: did not exit after child failure (pgid=$CF_PGID)"
fi
out="$(e1_cleanup_service "$CHILDFAIL_SVC" "$TOKEN" "$OWN_PGID")"
cf_rc=$?
if [ "$cf_rc" -eq 0 ]; then
  pass "supervisor child-exit failure: cleanup correctly reports success once the (now fully dead) group is confirmed gone"
else
  fail "supervisor child-exit failure: cleanup unexpectedly failed ('$out') rc=$cf_rc"
fi

# --- 37: the service command cannot be found/spawned at all (npx "unavailable") ---
NPXGONE_SVC="npxgone"
(
  export E1_SERVICES="$NPXGONE_SVC"
  export E1_SERVICE_ENTRY="/nonexistent/path/npx-does-not-exist tsx foo.ts"
  e1_launch_service "$NPXGONE_SVC" "$TOKEN"
)
wait_for_own "$NPXGONE_SVC" 50
NG_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$NPXGONE_SVC")" 2>/dev/null)"
sleep 1.0
if [ -n "$NG_PGID" ] && ! kill -0 "$NG_PGID" 2>/dev/null; then
  pass "supervisor: exits cleanly (no lingering anchor) when the service command cannot be spawned"
else
  fail "supervisor: did not handle a spawn failure correctly (pgid=$NG_PGID)"
fi
out="$(e1_cleanup_service "$NPXGONE_SVC" "$TOKEN" "$OWN_PGID")"
ng_rc=$?
if [ "$ng_rc" -eq 0 ]; then pass "npx-unavailable: cleanup correctly reports success (nothing left running)"; else fail "npx-unavailable: cleanup rc=$ng_rc ('$out')"; fi

# --- 39: an injected, HANDLED exception inside the supervisor while its
#     descendant is still alive must NOT destroy the ownership anchor. ---
INJECT_SVC="injectexc"
FAKE_INJECT="$WORK/fake-inject.sh"
printf '#!/usr/bin/env bash\nexec sleep 300\n' > "$FAKE_INJECT"
chmod +x "$FAKE_INJECT"
(
  export E1_SERVICES="$INJECT_SVC"
  export E1_SERVICE_ENTRY="$FAKE_INJECT"
  export E1_TEST_INJECT_EXCEPTION=1
  e1_launch_service "$INJECT_SVC" "$TOKEN"
)
wait_for_own "$INJECT_SVC" 50
IJ_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$INJECT_SVC")" 2>/dev/null)"
sleep 0.8
if [ -n "$IJ_PGID" ] && kill -0 "$IJ_PGID" 2>/dev/null && kill -0 -"$IJ_PGID" 2>/dev/null; then
  pass "supervisor: survives an injected handled exception while its descendant is still alive (anchor NOT destroyed)"
else
  fail "supervisor: did not survive the injected exception (pgid=$IJ_PGID)"
fi
out="$(e1_cleanup_service "$INJECT_SVC" "$TOKEN" "$OWN_PGID")"
ij_rc=$?
sleep 0.3
if [ "$ij_rc" -eq 0 ] && ! pgid_alive "$IJ_PGID"; then
  pass "supervisor: after the injected exception, cleanup still fully tears down the (still-owned) group"
else
  fail "supervisor exception case: cleanup mis-handled ('$out') rc=$ij_rc"
fi

echo
echo "======================================================================"
echo "SUPERVISOR >120s LONGEVITY — must NOT self-exit while descendants live"
echo "(section 19 — required despite its duration)"
echo "======================================================================"
LONGLIVED_SVC="longlived"
FAKE_LONGLIVED="$WORK/fake-longlived.sh"
printf '#!/usr/bin/env bash\nexec sleep 200\n' > "$FAKE_LONGLIVED"
chmod +x "$FAKE_LONGLIVED"
(
  export E1_SERVICES="$LONGLIVED_SVC"
  export E1_SERVICE_ENTRY="$FAKE_LONGLIVED"
  e1_launch_service "$LONGLIVED_SVC" "$TOKEN"
)
if ! ( export E1_SERVICES="$LONGLIVED_SVC"; e1_confirm_tracking "$TOKEN" 50 >/dev/null 2>&1 ); then
  fail "longevity: ownership could not be confirmed at launch"
else
  LL_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$LONGLIVED_SVC")")"
  echo "  waiting 125s past the old 120s supervisor ceiling (required by the task)..."
  sleep 125
  ll_pid_ok=0
  read -r ll_pid ll_pgid2 ll_sid < <(ps -o pid=,pgid=,sid= -p "$LL_PGID" 2>/dev/null | tr -s ' ')
  ll_pid="${ll_pid# }"; ll_pgid2="${ll_pgid2# }"; ll_sid="${ll_sid# }"
  if [ -n "$ll_pid" ] && [ "$ll_pid" = "$LL_PGID" ] && [ "$ll_pgid2" = "$LL_PGID" ] && [ "$ll_sid" = "$LL_PGID" ]; then
    ll_pid_ok=1
  fi
  if e1_verify_live_ownership "$LONGLIVED_SVC" "$TOKEN" "$LL_PGID" >/dev/null 2>&1; then
    ll_marker_ok=1
  else
    ll_marker_ok=0
  fi
  ll_group_size="$(group_size "$LL_PGID")"
  if [ "$ll_pid_ok" -eq 1 ] && [ "$ll_marker_ok" -eq 1 ] && [ "$ll_group_size" -ge 2 ]; then
    pass "longevity: supervisor still alive as PID==PGID==SID with a valid ownership marker and its descendant still present after 125s"
  else
    fail "longevity: pid_ok=$ll_pid_ok marker_ok=$ll_marker_ok group_size=$ll_group_size (pid=$ll_pid pgid=$ll_pgid2 sid=$ll_sid, expected $LL_PGID)"
  fi
  e1_cleanup_service "$LONGLIVED_SVC" "$TOKEN" "$OWN_PGID"
  ll_rc=$?
  sleep 0.3
  if [ "$ll_rc" -eq 0 ] && [ "$(group_size "$LL_PGID")" -eq 0 ]; then
    pass "longevity: cleanup fully tears down the long-lived group after 125s, rc=0"
  else
    fail "longevity: cleanup failed after 125s wait, rc=$ll_rc remaining=$(group_size "$LL_PGID")"
  fi
fi
export E1_SERVICES="alpha beta gamma"

echo
echo "======================================================================"
echo "REAL npx/tsx process-tree tests (section 18) — marker-proven preconditions"
echo "======================================================================"
if command -v npx >/dev/null 2>&1 && npx --yes tsx --version >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  MARKER_DIR="$WORK/markers"
  mkdir -p "$MARKER_DIR"
  FIXTURE_TS="$WORK/e1-fixture-service.ts"
  cat > "$FIXTURE_TS" <<'FIXTURE_EOF'
// Throwaway, non-production fixture used ONLY by this regression suite to
// reproduce the real npx -> tsx -> service [-> grandchild] process shape.
// Writes an explicit ready marker (its own PID) so the TEST HARNESS can
// prove the fixture (and, where relevant, its grandchild) actually started
// before making any precondition or cleanup assertion -- an earlier version
// of this suite reported PASS without ever confirming that.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const mode = process.env.E1_FIXTURE_MODE || "normal";
const markerDir = process.env.E1_FIXTURE_MARKER_DIR;
const svc = process.env.E1_FIXTURE_SVC || "fixture";

function mark(name: string) {
  if (markerDir) writeFileSync(`${markerDir}/${svc}.${name}.ready`, String(process.pid));
}

console.log(`[fixture] started pid=${process.pid} mode=${mode}`);
mark("fixture");

function spawnGrandchild(stubborn: boolean) {
  return spawn(process.execPath, ["-e", `
    const fs = require("fs");
    if (process.env.E1_GC_STUBBORN === "1") { process.on("SIGTERM", () => {}); }
    console.log("[grandchild] started pid=" + process.pid);
    if (process.env.E1_GC_MARKER) { fs.writeFileSync(process.env.E1_GC_MARKER, String(process.pid)); }
    setInterval(() => {}, 1000);
  `], {
    stdio: "inherit",
    env: {
      ...process.env,
      E1_GC_STUBBORN: stubborn ? "1" : "0",
      E1_GC_MARKER: markerDir ? `${markerDir}/${svc}.grandchild.ready` : "",
    },
    detached: false,
  });
}

if (mode === "grandchild-lingers") {
  spawnGrandchild(false);
  setTimeout(() => process.exit(0), 300);
} else if (mode === "grandchild-stubborn") {
  spawnGrandchild(true);
  setInterval(() => {}, 1000);
} else {
  setInterval(() => {}, 1000);
}
FIXTURE_EOF

  wait_for_marker() { # $1=path  $2=bounded decisecond budget
    local path="$1" budget="${2:-100}" i=0
    while [ "$i" -lt "$budget" ]; do
      [ -s "$path" ] && return 0
      sleep 0.1
      i=$((i + 1))
    done
    return 1
  }

  real_chain_case() { # $1=mode $2=svc $3=label
    local mode="$1" svc="$2" label="$3"
    local fixture_marker="$MARKER_DIR/${svc}.fixture.ready"
    local gc_marker="$MARKER_DIR/${svc}.grandchild.ready"
    rm -f "$fixture_marker" "$gc_marker"

    (
      export E1_SERVICES="$svc"
      export E1_SERVICE_ENTRY="npx tsx $FIXTURE_TS"
      # npm_config_offline: a real GitHub Actions runner has network and npx
      # resolves tsx (already a local devDependency) instantly either way;
      # this ONLY matters for --network none test execution, where npx would
      # otherwise hang trying to reach the registry for a freshness check
      # even though tsx is already locally resolvable -- forcing offline
      # mode makes it use the local resolution path immediately.
      e1_launch_service "$svc" "$TOKEN" "E1_FIXTURE_MODE=${mode}" "E1_FIXTURE_MARKER_DIR=${MARKER_DIR}" "E1_FIXTURE_SVC=${svc}" "npm_config_offline=true"
    )

    if ! wait_for_marker "$fixture_marker" 150; then
      fail "${label}: fixture-ready marker never observed — fixture did not actually start (would be false-positive coverage)"
      return
    fi
    local fixture_pid
    fixture_pid="$(cat "$fixture_marker")"

    local pgid
    pgid="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$svc")" 2>/dev/null)"
    if [ -z "$pgid" ] || ! ( export E1_SERVICES="$svc"; e1_confirm_tracking "$TOKEN" 50 >/dev/null 2>&1 ); then
      fail "${label}: supervisor ownership could not be confirmed"
      [ -n "$pgid" ] && kill -KILL -"$pgid" 2>/dev/null
      return
    fi

    local gc_pid=""
    case "$mode" in
      grandchild-lingers|grandchild-stubborn)
        if ! wait_for_marker "$gc_marker" 100; then
          fail "${label}: grandchild-ready marker never observed — grandchild did not actually start"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        gc_pid="$(cat "$gc_marker")"
        ;;
    esac

    case "$mode" in
      normal)
        if ! kill -0 "$fixture_pid" 2>/dev/null; then
          fail "${label}: precondition failed — fixture process is not alive before cleanup"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        ;;
      grandchild-lingers)
        local wi=0
        while kill -0 "$fixture_pid" 2>/dev/null && [ "$wi" -lt 30 ]; do sleep 0.1; wi=$((wi + 1)); done
        if kill -0 "$fixture_pid" 2>/dev/null; then
          fail "${label}: precondition failed — intermediate fixture process never exited"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        if ! kill -0 "$gc_pid" 2>/dev/null; then
          fail "${label}: precondition failed — grandchild is not alive after the intermediate process exited"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        if ! kill -0 "$pgid" 2>/dev/null; then
          fail "${label}: precondition failed — supervisor anchor did not survive the intermediate process exiting"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        ;;
      grandchild-stubborn)
        if ! kill -0 "$gc_pid" 2>/dev/null; then
          fail "${label}: precondition failed — stubborn grandchild is not alive before cleanup"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        if ! kill -0 "$pgid" 2>/dev/null; then
          fail "${label}: precondition failed — supervisor anchor not alive before cleanup"
          kill -KILL -"$pgid" 2>/dev/null
          return
        fi
        ;;
    esac

    echo "  ${label}: precondition PROVEN (fixture_pid=${fixture_pid:-n/a} gc_pid=${gc_pid:-n/a} supervisor_pgid=$pgid)"
    local before t0 rc
    before="$(group_size "$pgid")"
    t0=$SECONDS
    e1_cleanup_service "$svc" "$TOKEN" "$OWN_PGID"
    rc=$?
    sleep 0.3
    if [ "$rc" -eq 0 ] && ! pgid_alive "$pgid" && [ "$(group_size "$pgid")" -eq 0 ]; then
      pass "${label}: precondition proven, then full group reaped (was ${before} members, $((SECONDS - t0))s), no leak, cleanup rc=0"
    else
      fail "${label}: leak or false failure — rc=$rc alive=$(pgid_alive "$pgid"; echo $?) remaining=$(group_size "$pgid") (was ${before})"
    fi
  }

  real_chain_case normal              rchainA "real-chain A: normal shutdown"
  real_chain_case grandchild-lingers  rchainB "real-chain B: intermediate process exits before grandchild (leader-exit repro)"
  real_chain_case grandchild-stubborn rchainC "real-chain C: TERM-resistant grandchild requires SIGKILL escalation"

  # --- 38: a REAL tsx launch failure (nonexistent target file) ---
  TSXFAIL_SVC="tsxfail"
  (
    export E1_SERVICES="$TSXFAIL_SVC"
    export E1_SERVICE_ENTRY="npx tsx $WORK/does-not-exist-xyz.ts"
    e1_launch_service "$TSXFAIL_SVC" "$TOKEN" "npm_config_offline=true"
  )
  wait_for_own "$TSXFAIL_SVC" 50
  TF_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$TSXFAIL_SVC")" 2>/dev/null)"
  sleep 2.0
  if [ -n "$TF_PGID" ] && ! kill -0 "$TF_PGID" 2>/dev/null; then
    pass "supervisor: exits cleanly after a real tsx launch failure (nonexistent target file)"
  else
    fail "supervisor: did not exit after tsx launch failure (pgid=$TF_PGID)"
  fi
  out="$(e1_cleanup_service "$TSXFAIL_SVC" "$TOKEN" "$OWN_PGID")"
  tf_rc=$?
  if [ "$tf_rc" -eq 0 ]; then pass "tsx-launch-failure: cleanup correctly reports success"; else fail "tsx-launch-failure: cleanup rc=$tf_rc ('$out')"; fi

  export E1_SERVICES="alpha beta gamma"
else
  echo "skip  section 18: npx/tsx not available in this environment — real npx/tsx process-tree tests skipped"
fi

echo
echo "======================================================================"
printf 'RESULT: %d passed, %d failed\n' "$PASS" "$FAIL"
echo "======================================================================"
[ "$FAIL" -eq 0 ]
