#!/usr/bin/env bash
# Regression coverage for .github/scripts/e1-service-lifecycle.sh and
# .github/scripts/e1-service-supervisor.mjs.
#
# Codex findings addressed:
#   H1 (closed, re-proven)   — NUL-boundary environ ownership impersonation.
#   M1 (closed, re-proven)   — metadata reader correct-output+nonzero-exit.
#   M2/M3 (closed, re-proven)— complete ownership / own-PGID raw validation.
#   SIGNAL-TARGET MISMATCH (HIGH) — a verifier must never let its caller
#       signal a DIFFERENT pgid than the one just verified (cached-PGID /
#       metadata-swap attack).
#   METADATA PARSER BYPASS — "line 4 reads empty" cannot distinguish EOF from
#       a genuinely blank 4th line followed by more (possibly malicious)
#       content; the parser now requires an EXACT, byte-safe 3-record shape.
#   OWN-PGID EXTRA-LINE GAP — command substitution collapses "4242\n" and
#       "4242\n\n" into the same string; own-PGID discovery now inspects the
#       raw `ps` output file directly.
#   LEADER-EXIT LEAK — npx/tsx can exit before a slower descendant; the new
#       e1-service-supervisor.mjs anchor must outlive that and still let
#       cleanup fully reap the tree.
#   FAKE-READER TEST BUG — the previous shim matched sed's argv at the wrong
#       position ($1, always "-n") and so never actually exercised the
#       exit-9 path; fixed with a hit-marker that proves the shim branch
#       fired.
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
# helpers — fake "owned service": setsid session, writes .own with its PGID,
# spawns a parent->child->grandchild tree, becomes `sleep` as the leader.
# ---------------------------------------------------------------------------
FAKE_PIDS=()

start_fake_owned() { # $1 svc  $2 token  [$3 "stubborn" -> ignore SIGTERM]
  local svc="$1" token="$2" mode="${3:-normal}"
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
echo "M3 — own-PGID discovery: exactly-one-record contract (section 16)"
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

echo
echo "======================================================================"
echo "H1 — exact NUL-delimited environ ownership proof"
echo "======================================================================"

# --- the correct, exact, NUL-delimited record IS accepted ---
start_fake_owned h1c "$TOKEN" || fail "H1-C: could not start fake h1c"
H1C_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file h1c)")"
if e1_verify_live_ownership h1c "$TOKEN" "$H1C_PGID" >/dev/null 2>&1; then
  pass "exact NUL-delimited KPSS_E1_OWN entry accepted"
else
  fail "exact correct ownership entry was rejected"
fi
e1_cleanup_service h1c "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

# --- embedded-newline impersonation must NOT be accepted ---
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

# --- substring impersonation (variable NAME prefix) ---
H1B1_PGID="$(start_impersonator "OTHER_KPSS_E1_OWN=${TOKEN}:h1b1")"
set_own_record h1b1 "$H1B1_PGID"
if e1_verify_live_ownership h1b1 "$TOKEN" "$H1B1_PGID" >/dev/null 2>&1; then
  fail "'OTHER_KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "'OTHER_KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B1_PGID" 2>/dev/null

# --- substring impersonation (variable VALUE prefix) ---
H1B2_PGID="$(start_impersonator "FOO=KPSS_E1_OWN=${TOKEN}:h1b2")"
set_own_record h1b2 "$H1B2_PGID"
if e1_verify_live_ownership h1b2 "$TOKEN" "$H1B2_PGID" >/dev/null 2>&1; then
  fail "'FOO=KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "'FOO=KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B2_PGID" 2>/dev/null

# --- wrong token in the live environment ---
H1D_PGID="$(start_impersonator "KPSS_E1_OWN=OTHER-TOKEN:h1d")"
set_own_record h1d "$H1D_PGID"
if e1_verify_live_ownership h1d "$TOKEN" "$H1D_PGID" >/dev/null 2>&1; then
  fail "wrong live token was ACCEPTED"
else
  pass "wrong live token rejected"
fi
kill -KILL -"$H1D_PGID" 2>/dev/null

# --- wrong service in the live environment ---
H1E_PGID="$(start_impersonator "KPSS_E1_OWN=${TOKEN}:some-other-service")"
set_own_record h1e "$H1E_PGID"
if e1_verify_live_ownership h1e "$TOKEN" "$H1E_PGID" >/dev/null 2>&1; then
  fail "wrong live svc was ACCEPTED"
else
  pass "wrong live svc rejected"
fi
kill -KILL -"$H1E_PGID" 2>/dev/null

# --- /proc/<pgid>/environ unreadable (zombie: mm already released) ---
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
echo "process-group cleanup cases (A–F, K–M, O)"
echo "======================================================================"

# --- A: normal owned group -> whole tree (parent+child+grandchild) terminated ---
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

# --- B: a second owned group is left untouched while cleaning the first ---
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

# --- C: a SIGTERM-ignoring group escalates to SIGKILL, re-proving ownership first ---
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

# --- D: missing ownership record -> safe skip, rc=0 ---
rm -f "$(e1_meta_file epsilon)"
out="$(e1_cleanup_service epsilon "$TOKEN" "$OWN_PGID")"
D2_RC=$?
if [ "$D2_RC" -eq 0 ] && case "$out" in *"no ownership record"*) true ;; *) false ;; esac; then
  pass "D: missing record handled safely, rc=0"
else
  fail "D: '$out' rc=$D2_RC"
fi

# --- E: dead PGID (record present, process gone) -> safe, rc=0 ---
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

# --- F: completely nonnumeric record -> refuse, never signal, rc<>0 ---
set_own_record eta "not-a-number-at-all"
out="$(e1_cleanup_service eta "$TOKEN" "$OWN_PGID")"
F_RC=$?
if [ "$F_RC" -ne 0 ] && case "$out" in *"non-canonical pgid"*) true ;; *) false ;; esac; then
  pass "F: nonnumeric record refused, rc<>0 (not a silent success)"
else
  fail "F: '$out' rc=$F_RC"
fi

# --- G (record form): mixed text "999xyz" is refused, NOT parsed to 999 ---
theta_target="$(start_unrelated)"          # a real live group we must NOT hit
set_own_record theta "${theta_target}xyz"
out="$(e1_cleanup_service theta "$TOKEN" "$OWN_PGID")"
if pgid_alive "$theta_target" && case "$out" in *"non-canonical pgid"*) true ;; *) false ;; esac; then
  pass "G: '${theta_target}xyz' refused; the real group ${theta_target} was NOT signalled"
else
  fail "G: mixed-text record mis-handled ('$out'), target alive=$(pgid_alive "$theta_target"; echo $?)"
fi

# --- H/I (record form): "00" and "01" records are refused ---
set_own_record iota "00";  out="$(e1_cleanup_service iota  "$TOKEN" "$OWN_PGID")"
case "$out" in *"non-canonical pgid"*) pass 'H: pgid="00" record refused' ;; *) fail "H: '$out'" ;; esac
set_own_record kappa "01"; out="$(e1_cleanup_service kappa "$TOKEN" "$OWN_PGID")"
case "$out" in *"non-canonical pgid"*) pass 'I: pgid="01" record refused' ;; *) fail "I: '$out'" ;; esac

# --- J: zero-padded own PGID record is refused BEFORE the own-group check ---
if [ -n "$OWN_PGID" ]; then
  set_own_record lambda "0${OWN_PGID}"
  out="$(e1_cleanup_service lambda "$TOKEN" "$OWN_PGID")"
  case "$out" in *"non-canonical pgid"*) pass "J: zero-padded own PGID refused at validation" ;; *) fail "J: '$out'" ;; esac
fi

# --- K: record pointing at the cleanup shell's OWN group -> refuse ---
if e1_is_canonical_pgid "$OWN_PGID"; then
  set_own_record mu "$OWN_PGID"
  out="$(e1_cleanup_service mu "$TOKEN" "$OWN_PGID")"
  case "$out" in *"cleanup shell's own process group"*) pass "K: own group refused" ;; *) fail "K: '$out'" ;; esac
else
  printf 'skip  K: own PGID "%s" is non-canonical in this environment (still refused by validation)\n' "$OWN_PGID"
fi

# --- L: valid numeric PGID of an unrelated process (no ownership env) -> refuse ---
unrelated_pgid="$(start_unrelated)"
set_own_record nu "$unrelated_pgid"
out="$(e1_cleanup_service nu "$TOKEN" "$OWN_PGID")"
if pgid_alive "$unrelated_pgid" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "L: unrelated live group ${unrelated_pgid} NOT signalled (ownership unproven)"
else
  fail "L: unrelated group mis-handled ('$out') alive=$(pgid_alive "$unrelated_pgid"; echo $?)"
fi

# --- M: PGID reuse — record token is right, but the live session carries a
#        DIFFERENT run token -> refuse ---
start_fake_owned xi "OTHER-RUN-TOKEN" || fail "M: could not start fake xi"
X_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file xi)")"
set_own_record xi "$X_PGID" "$TOKEN" xi          # our .own claims it, wrong live token
out="$(e1_cleanup_service xi "$TOKEN" "$OWN_PGID")"
if pgid_alive "$X_PGID" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "M: reused PGID with mismatched live token NOT signalled"
else
  fail "M: reused-PGID mis-handled ('$out') alive=$(pgid_alive "$X_PGID"; echo $?)"
fi
kill -KILL -"$X_PGID" 2>/dev/null

# --- M2: run-token argument mismatch (record token != this run's token) -> refuse ---
start_fake_owned omicron "$TOKEN" || fail "M2: could not start fake omicron"
O_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file omicron)")"
out="$(e1_cleanup_service omicron "DIFFERENT-TOKEN" "$OWN_PGID")"
if pgid_alive "$O_PGID" && case "$out" in *"does not match this run"*) true ;; *) false ;; esac; then
  pass "M2: record whose token != caller run-token NOT signalled"
else
  fail "M2: token-mismatch mis-handled ('$out')"
fi
e1_cleanup_service omicron "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

# --- O: second cleanup pass is idempotent / safe, rc=0 ---
export E1_SERVICES="alpha beta gamma delta"
e1_cleanup_all "$TOKEN" >/dev/null 2>&1            # first pass
O_RC1=$?
out2="$(e1_cleanup_all "$TOKEN" 2>&1)"            # second pass must signal nothing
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
printf 'pgid=%s\nsvc=%s\n' "$CT2_PGID" "ctok2" > "$(e1_meta_file ctok2)"   # token= line dropped
if ( export E1_SERVICES="ctok2"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "missing token field was accepted by e1_confirm_tracking"
else
  pass "missing token field rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT2_PGID" 2>/dev/null

start_fake_owned ctok3 "$TOKEN" || fail "confirm-setup: could not start fake ctok3"
CT3_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok3)")"
printf 'pgid=%s\ntoken=%s\n' "$CT3_PGID" "$TOKEN" > "$(e1_meta_file ctok3)"  # svc= line dropped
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

rm -f "$(e1_meta_file rcnone)"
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
echo "REAL npx/tsx process-tree tests (section 18)"
echo "======================================================================"
if command -v npx >/dev/null 2>&1 && npx --yes tsx --version >/dev/null 2>&1 && command -v node >/dev/null 2>&1; then
  FIXTURE_TS="$WORK/e1-fixture-service.ts"
  cat > "$FIXTURE_TS" <<'FIXTURE_EOF'
// Throwaway, non-production fixture used ONLY by this regression suite to
// reproduce the real npx -> tsx -> service [-> grandchild] process shape.
import { spawn } from "node:child_process";

const mode = process.env.E1_FIXTURE_MODE || "normal";
console.log(`[fixture] started pid=${process.pid} mode=${mode}`);

function spawnGrandchild(stubborn: boolean) {
  return spawn(process.execPath, ["-e", `
    if (process.env.E1_GC_STUBBORN === "1") { process.on("SIGTERM", () => {}); }
    console.log("[grandchild] started pid=" + process.pid);
    setInterval(() => {}, 1000);
  `], {
    stdio: "inherit",
    env: { ...process.env, E1_GC_STUBBORN: stubborn ? "1" : "0" },
    detached: false,
  });
}

if (mode === "grandchild-lingers") {
  // Simulate the intermediate process (what would be npx/tsx) exiting
  // early while a descendant is left running under the same group.
  spawnGrandchild(false);
  setTimeout(() => process.exit(0), 300);
} else if (mode === "grandchild-stubborn") {
  spawnGrandchild(true);
  setInterval(() => {}, 1000);
} else {
  setInterval(() => {}, 1000);
}
FIXTURE_EOF

  real_chain_case() { # $1=mode $2=svc $3=label
    local mode="$1" svc="$2" label="$3" pgid before rc
    (
      export E1_SERVICES="$svc"
      export E1_SERVICE_ENTRY="npx tsx $FIXTURE_TS"
      e1_launch_service "$svc" "$TOKEN" "E1_FIXTURE_MODE=${mode}" 2>/dev/null
      wait_i=0
      while [ "$wait_i" -lt 100 ]; do
        [ -s "$(e1_meta_file "$svc")" ] && break
        sleep 0.1
        wait_i=$((wait_i + 1))
      done
    )
    if [ ! -s "$(e1_meta_file "$svc")" ]; then
      fail "${label}: service never recorded an ownership file"
      return
    fi
    pgid="$(sed -n 's/^pgid=//p' "$(e1_meta_file "$svc")")"
    sleep 1.0   # let the tree fully materialize: npx -> tsx -> fixture [-> grandchild]
    if ! ( export E1_SERVICES="$svc"; e1_confirm_tracking "$TOKEN" 50 >/dev/null 2>&1 ); then
      fail "${label}: ownership could not be confirmed before the test could proceed"
      kill -KILL -"$pgid" 2>/dev/null
      return
    fi
    before="$(group_size "$pgid")"
    e1_cleanup_service "$svc" "$TOKEN" "$OWN_PGID"
    rc=$?
    sleep 0.3
    if [ "$rc" -eq 0 ] && ! pgid_alive "$pgid" && [ "$(group_size "$pgid")" -eq 0 ]; then
      pass "${label}: full real npx/tsx group reaped (was ${before} members), no leak, cleanup rc=0"
    else
      fail "${label}: leak or false failure — rc=$rc alive=$(pgid_alive "$pgid"; echo $?) remaining=$(group_size "$pgid") (was ${before})"
    fi
  }

  real_chain_case normal              rchainA "real-chain A: normal shutdown"
  real_chain_case grandchild-lingers  rchainB "real-chain B: intermediate process exits before grandchild (leader-exit repro)"
  real_chain_case grandchild-stubborn rchainC "real-chain C: TERM-resistant grandchild requires SIGKILL escalation"
  export E1_SERVICES="alpha beta gamma"
else
  echo "skip  section 18: npx/tsx not available in this environment — real npx/tsx process-tree tests skipped"
fi

echo
echo "======================================================================"
printf 'RESULT: %d passed, %d failed\n' "$PASS" "$FAIL"
echo "======================================================================"
[ "$FAIL" -eq 0 ]
