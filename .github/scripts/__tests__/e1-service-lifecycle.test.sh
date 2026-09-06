#!/usr/bin/env bash
# Regression coverage for .github/scripts/e1-service-lifecycle.sh.
# Addresses Codex E1 findings:
#   H1 — live ownership must be proven against the REAL NUL-delimited
#        /proc/<pgid>/environ record boundary, never a text conversion that
#        can be impersonated by an embedded newline or a substring.
#   M1 — every metadata read-back must fail on a bad EXIT STATUS, not just a
#        bad value; a reader that prints the right text but exits non-zero
#        must abort the launcher before exec.
#   M2 — e1_confirm_tracking must prove COMPLETE current-run ownership
#        (format, token, svc, liveness, live environ), not just PGID shape.
#   M3 — own-PGID discovery must never numerically coerce malformed `ps`
#        output ("12abc" must never become 12).
#
# Uses ONLY fake local processes (setsid'd `sleep` trees, tiny shell scripts,
# and PATH-shimmed `sed`/`ps`). Touches no external infrastructure. Intended
# to run in an isolated Linux container (ubuntu:24.04, --init --network none).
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
# G mixed-text / H "00" / I "01" / J zero-padded / plus the full reject matrix
for bad in "" "abc" "12abc" "abc12" "12 34" " 123" "123 " "00" "01" "00123" "007" "-123" "+123" "0" "1" "1e3" "0x2a" "  " "12
34"; do
  if e1_is_canonical_pgid "$bad"; then fail "reject '$bad'"; else pass "reject '$bad'"; fi
done
# explicit Codex cases
e1_is_canonical_pgid "12abc"  || pass "G: mixed text '12abc' is NOT turned into 12"
e1_is_canonical_pgid "abc123" || pass "G: mixed text 'abc123' is NOT turned into 123"
e1_is_canonical_pgid "00"     || pass "H: '00' rejected"
e1_is_canonical_pgid "01"     || pass "I: '01' rejected"
if [ -n "$OWN_PGID" ]; then
  e1_is_canonical_pgid "0${OWN_PGID}" || pass "J: zero-padded own PGID '0${OWN_PGID}' rejected before any own-group comparison"
fi

echo
echo "======================================================================"
echo "M3 — own-PGID discovery: strict raw validation, no numeric coercion"
echo "======================================================================"
FAKEPS_DIR="$WORK/fakeps"
mkdir -p "$FAKEPS_DIR"

cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf '12abc\n'
EOF
chmod +x "$FAKEPS_DIR/ps"
result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
if [ -z "$result" ]; then
  pass "malformed own-PGID output '12abc' rejected (own_pgid empty, NOT coerced to 12)"
else
  fail "malformed own-PGID output coerced to '$result' (expected empty)"
fi

cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf '1 23\n'
EOF
chmod +x "$FAKEPS_DIR/ps"
result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
if [ -z "$result" ]; then
  pass "malformed own-PGID output '1 23' (internal space) rejected"
else
  fail "malformed own-PGID output '1 23' coerced to '$result' (expected empty)"
fi

cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf '   4242   \n'
EOF
chmod +x "$FAKEPS_DIR/ps"
result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
if [ "$result" = "4242" ]; then
  pass "legitimate ps whitespace around canonical PGID normalized to '4242'"
else
  fail "expected '4242' from whitespace-padded ps output, got '$result'"
fi

cat > "$FAKEPS_DIR/ps" <<'EOF'
#!/usr/bin/env bash
printf ''
EOF
chmod +x "$FAKEPS_DIR/ps"
result="$(PATH="$FAKEPS_DIR:$PATH" e1_own_pgid)"
if [ -z "$result" ]; then
  pass "empty ps output rejected (own_pgid empty)"
else
  fail "empty ps output produced '$result' (expected empty)"
fi

echo
echo "======================================================================"
echo "H1 — exact NUL-delimited environ ownership proof"
echo "======================================================================"

# --- C: the correct, exact, NUL-delimited record IS accepted ---
start_fake_owned h1c "$TOKEN" || fail "H1-C: could not start fake h1c"
if e1_verify_live_ownership h1c "$TOKEN" >/dev/null 2>&1; then
  pass "C: exact NUL-delimited KPSS_E1_OWN entry accepted"
else
  fail "C: exact correct ownership entry was rejected"
fi
e1_cleanup_service h1c "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

# --- A: unrelated env VALUE containing an embedded newline followed by an
#        exact-looking KPSS_E1_OWN line must NOT impersonate a real entry ---
h1a_env="FOO=$(printf 'unrelated-value\nKPSS_E1_OWN=%s:%s' "$TOKEN" "h1a")"
H1A_PGID="$(start_impersonator "$h1a_env")"
set_own_record h1a "$H1A_PGID"
if e1_verify_live_ownership h1a "$TOKEN" >/dev/null 2>&1; then
  fail "A: embedded-newline impersonation was ACCEPTED (H1 regression)"
else
  pass "A: embedded-newline impersonation rejected by exact NUL-record match"
fi
out="$(e1_cleanup_service h1a "$TOKEN" "$OWN_PGID")"
if pgid_alive "$H1A_PGID" && case "$out" in *"NOT this run's owned E1 session"*) true ;; *) false ;; esac; then
  pass "A: unrelated process left untouched — cleanup refused to signal it"
else
  fail "A: unrelated process mis-handled ('$out') alive=$(pgid_alive "$H1A_PGID"; echo $?)"
fi
kill -KILL -"$H1A_PGID" 2>/dev/null

# --- B1: ownership text as a substring of an unrelated VARIABLE NAME ---
H1B1_PGID="$(start_impersonator "OTHER_KPSS_E1_OWN=${TOKEN}:h1b1")"
set_own_record h1b1 "$H1B1_PGID"
if e1_verify_live_ownership h1b1 "$TOKEN" >/dev/null 2>&1; then
  fail "B1: 'OTHER_KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "B1: 'OTHER_KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B1_PGID" 2>/dev/null

# --- B2: ownership text as a substring of an unrelated VARIABLE VALUE ---
H1B2_PGID="$(start_impersonator "FOO=KPSS_E1_OWN=${TOKEN}:h1b2")"
set_own_record h1b2 "$H1B2_PGID"
if e1_verify_live_ownership h1b2 "$TOKEN" >/dev/null 2>&1; then
  fail "B2: 'FOO=KPSS_E1_OWN=...' substring impersonation was ACCEPTED"
else
  pass "B2: 'FOO=KPSS_E1_OWN=...' substring impersonation rejected"
fi
kill -KILL -"$H1B2_PGID" 2>/dev/null

# --- D: wrong token in the live environment -> rejected ---
H1D_PGID="$(start_impersonator "KPSS_E1_OWN=OTHER-TOKEN:h1d")"
set_own_record h1d "$H1D_PGID"
if e1_verify_live_ownership h1d "$TOKEN" >/dev/null 2>&1; then
  fail "D: wrong live token was ACCEPTED"
else
  pass "D: wrong live token rejected"
fi
kill -KILL -"$H1D_PGID" 2>/dev/null

# --- E: wrong service in the live environment -> rejected ---
H1E_PGID="$(start_impersonator "KPSS_E1_OWN=${TOKEN}:some-other-service")"
set_own_record h1e "$H1E_PGID"
if e1_verify_live_ownership h1e "$TOKEN" >/dev/null 2>&1; then
  fail "E: wrong live svc was ACCEPTED"
else
  pass "E: wrong live svc rejected"
fi
kill -KILL -"$H1E_PGID" 2>/dev/null

# --- F: /proc/<pgid>/environ unreadable (zombie: mm already released) ->
#        fail closed. Best-effort — real zombie state depends on the host's
#        reaping behaviour; skip honestly if it cannot be reproduced. ---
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
  if e1_verify_live_ownership zpidsvc "$TOKEN" >/dev/null 2>&1; then
    fail "F: zombie /proc/<pgid>/environ read was ACCEPTED as live ownership"
  else
    pass "F: zombie process (environ unreadable/empty) handled fail-closed"
  fi
else
  echo "skip  F: could not reliably reproduce a zombie in this environment — read failure is still fail-closed by construction ([ -r ... ] + grep guard)"
fi
kill -KILL "$ZOMBIE_PARENT" 2>/dev/null

echo
echo "======================================================================"
echo "M1 — tracking-before-exec read-back checks EXIT STATUS, not just text"
echo "======================================================================"
FAKESED_DIR="$WORK/fakesed"
mkdir -p "$FAKESED_DIR"
cat > "$FAKESED_DIR/sed" <<'FAKESED_EOF'
#!/usr/bin/env bash
# Mimics the launcher's per-field `sed -n "N{s/^field=//p}" file` read-back:
# for the ONE field named in $E1_TEST_POISON_FIELD, print the CORRECT value
# (via the real sed) but exit 9 -- proving a read-back that trusts only
# stdout text (and discards exit status) is unsafe (M1).
case "$1" in
  '1{s/^pgid=//p}')  [ "${E1_TEST_POISON_FIELD:-}" = "pgid" ]  && { command -p sed "$@"; exit 9; } ;;
  '2{s/^token=//p}') [ "${E1_TEST_POISON_FIELD:-}" = "token" ] && { command -p sed "$@"; exit 9; } ;;
  '3{s/^svc=//p}')   [ "${E1_TEST_POISON_FIELD:-}" = "svc" ]   && { command -p sed "$@"; exit 9; } ;;
esac
exec command -p sed "$@"
FAKESED_EOF
chmod +x "$FAKESED_DIR/sed"

poison_readback_test() { # $1 = field name  $2 = test label
  local field="$1" label="$2" svc mark fake_svc
  svc="poison-${field}"
  mark="$WORK/${svc}.ran"
  rm -f "$mark"
  fake_svc="$WORK/fake-svc-${svc}.sh"
  printf '#!/usr/bin/env bash\ntouch "%s"\nexec sleep 300\n' "$mark" > "$fake_svc"
  chmod +x "$fake_svc"
  (
    export PATH="$FAKESED_DIR:$PATH"
    export E1_TEST_POISON_FIELD="$field"
    export E1_SERVICE_ENTRY="$fake_svc"
    e1_launch_service "$svc" "$TOKEN" 2>/dev/null
  )
  sleep 0.6
  if [ ! -f "$mark" ]; then
    pass "${label}: ${field} read-back printed correct text but exited non-zero -> service did NOT exec"
  else
    fail "${label}: service executed despite ${field} read-back exiting non-zero"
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
  pass "Q: service log redirection succeeded; metadata write/rename/read-back failed; fake executable NEVER ran"
else
  fail "Q: log_exists=$( [ -e "$Q_LOG" ] && echo yes || echo no ) executable_ran=$( [ -f "$MARK_Q" ] && echo yes || echo no )"
fi
pkill -f "fake-svcQ.sh" 2>/dev/null

echo
echo "======================================================================"
echo "ownership value safety — unsafe svc/token arguments refuse to signal"
echo "======================================================================"
start_fake_owned safety1 "$TOKEN" || fail "safety-setup: could not start fake safety1"
S1_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file safety1)")"
BAD_TOKEN="$(printf 'x\nKPSS_E1_OWN=%s:safety1' "$TOKEN")"
out="$(e1_cleanup_service safety1 "$BAD_TOKEN" "$OWN_PGID")"
if pgid_alive "$S1_PGID" && case "$out" in *"unsafe svc/token argument"*) true ;; *) false ;; esac; then
  pass "unsafe (newline-embedded) token argument refused before any record was even read"
else
  fail "unsafe token argument mis-handled ('$out') alive=$(pgid_alive "$S1_PGID"; echo $?)"
fi
e1_cleanup_service safety1 "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

echo
echo "======================================================================"
echo "process-group cleanup cases (A–F, K–M, O)"
echo "======================================================================"

# --- A: normal owned group -> whole tree (parent+child+grandchild) terminated ---
start_fake_owned alpha "$TOKEN" || fail "A: could not start fake alpha"
A_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file alpha)")"
echo "  alpha pgid=$A_PGID group-size(before)=$(group_size "$A_PGID")"
e1_cleanup_service alpha "$TOKEN" "$OWN_PGID"
sleep 0.3
if ! pgid_alive "$A_PGID" && [ "$(group_size "$A_PGID")" -eq 0 ]; then
  pass "A: owned group fully terminated (parent+child+grandchild)"
else
  fail "A: residual processes in group $A_PGID"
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

# --- C (R/S): a SIGTERM-ignoring group escalates to SIGKILL safely ---
start_fake_owned delta "$TOKEN" stubborn || fail "C: could not start stubborn delta"
export E1_SERVICES="alpha beta gamma delta"
D_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file delta)")"
t0=$SECONDS
e1_cleanup_service delta "$TOKEN" "$OWN_PGID"
if ! pgid_alive "$D_PGID"; then
  pass "C/S: stubborn group killed via SIGKILL escalation ($((SECONDS - t0))s, bounded, re-verified before escalating)"
else
  fail "C/S: stubborn group $D_PGID survived"
fi

# --- D: missing ownership record -> safe skip ---
rm -f "$(e1_meta_file epsilon)"
out="$(e1_cleanup_service epsilon "$TOKEN" "$OWN_PGID")"
case "$out" in *"no ownership record"*) pass "D: missing record handled safely" ;; *) fail "D: '$out'" ;; esac

# --- E: dead PGID (record present, process gone) -> safe ---
start_fake_owned zeta "$TOKEN" || fail "E: could not start fake zeta"
Z_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file zeta)")"
kill -KILL -"$Z_PGID" 2>/dev/null; sleep 0.3
out="$(e1_cleanup_service zeta "$TOKEN" "$OWN_PGID")"
case "$out" in *"not alive"*) pass "E: dead group handled safely" ;; *) fail "E: '$out'" ;; esac

# --- F: completely nonnumeric record -> refuse, never signal ---
set_own_record eta "not-a-number-at-all"
out="$(e1_cleanup_service eta "$TOKEN" "$OWN_PGID")"
case "$out" in *"non-canonical pgid"*) pass "F: nonnumeric record refused" ;; *) fail "F: '$out'" ;; esac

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
  # container artifact: this shell's PGID is 0/1 (e.g. PID-1). e1_is_canonical_pgid
  # already refuses it — run with `docker run --init` for a canonical own PGID.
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

# --- metadata completeness: missing/duplicate/malformed record fields ---
start_fake_owned pi_svc "$TOKEN" || fail "completeness-setup: could not start fake pi_svc"
PI_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file pi_svc)")"
printf 'pgid=%s\nsvc=%s\n' "$PI_PGID" "pi_svc" > "$(e1_meta_file pi_svc)"   # token= line dropped
out="$(e1_cleanup_service pi_svc "$TOKEN" "$OWN_PGID")"
if pgid_alive "$PI_PGID" && case "$out" in *"missing/malformed/incomplete"*) true ;; *) false ;; esac; then
  pass "metadata completeness: record missing the token= field refused"
else
  fail "metadata completeness mis-handled ('$out')"
fi
kill -KILL -"$PI_PGID" 2>/dev/null

start_fake_owned rho_svc "$TOKEN" || fail "completeness-setup: could not start fake rho_svc"
RHO_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file rho_svc)")"
printf 'pgid=%s\ntoken=%s\nsvc=%s\nextra=garbage\n' "$RHO_PGID" "$TOKEN" "rho_svc" > "$(e1_meta_file rho_svc)"
out="$(e1_cleanup_service rho_svc "$TOKEN" "$OWN_PGID")"
if pgid_alive "$RHO_PGID" && case "$out" in *"missing/malformed/incomplete"*) true ;; *) false ;; esac; then
  pass "metadata completeness: record with a 4th unexpected field refused"
else
  fail "unexpected-4th-field mis-handled ('$out')"
fi
kill -KILL -"$RHO_PGID" 2>/dev/null

# --- O (T): second cleanup pass is idempotent / safe ---
export E1_SERVICES="alpha beta gamma delta"
e1_cleanup_all "$TOKEN" >/dev/null 2>&1            # first pass
out2="$(e1_cleanup_all "$TOKEN" 2>&1)"            # second pass must signal nothing
if [ -n "$out2" ] && ! printf '%s' "$out2" | grep -q "stopped "; then
  pass "O/T: second cleanup pass is a safe no-op"
else
  fail "O/T: second pass not idempotent -> '$out2'"
fi

echo
echo "======================================================================"
echo "M2 — e1_confirm_tracking requires COMPLETE current-run ownership"
echo "======================================================================"

# --- correct, fully-owned record -> confirm_tracking PASSES ---
start_fake_owned ctok "$TOKEN" || fail "confirm-setup: could not start fake ctok"
if ( export E1_SERVICES="ctok"; e1_confirm_tracking "$TOKEN" 30 >/dev/null 2>&1 ); then
  pass "confirm: fully-owned current-run record accepted"
else
  fail "confirm: fully-owned current-run record rejected"
fi
e1_cleanup_service ctok "$TOKEN" "$OWN_PGID" >/dev/null 2>&1

# --- J: missing token field -> FAILS ---
start_fake_owned ctok2 "$TOKEN" || fail "confirm-setup: could not start fake ctok2"
CT2_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok2)")"
printf 'pgid=%s\nsvc=%s\n' "$CT2_PGID" "ctok2" > "$(e1_meta_file ctok2)"   # token= line dropped
if ( export E1_SERVICES="ctok2"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "J: missing token field was accepted by e1_confirm_tracking"
else
  pass "J: missing token field rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT2_PGID" 2>/dev/null

# --- K: missing svc field -> FAILS ---
start_fake_owned ctok3 "$TOKEN" || fail "confirm-setup: could not start fake ctok3"
CT3_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok3)")"
printf 'pgid=%s\ntoken=%s\n' "$CT3_PGID" "$TOKEN" > "$(e1_meta_file ctok3)"  # svc= line dropped
if ( export E1_SERVICES="ctok3"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "K: missing svc field was accepted by e1_confirm_tracking"
else
  pass "K: missing svc field rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT3_PGID" 2>/dev/null

# --- L: wrong token in the record -> FAILS ---
start_fake_owned ctok4 "$TOKEN" || fail "confirm-setup: could not start fake ctok4"
CT4_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok4)")"
printf 'pgid=%s\ntoken=%s\nsvc=%s\n' "$CT4_PGID" "WRONG-TOKEN" "ctok4" > "$(e1_meta_file ctok4)"
if ( export E1_SERVICES="ctok4"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "L: wrong token accepted by e1_confirm_tracking"
else
  pass "L: wrong token rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT4_PGID" 2>/dev/null

# --- M: wrong svc in the record -> FAILS ---
start_fake_owned ctok5 "$TOKEN" || fail "confirm-setup: could not start fake ctok5"
CT5_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file ctok5)")"
printf 'pgid=%s\ntoken=%s\nsvc=%s\n' "$CT5_PGID" "$TOKEN" "some-other-svc" > "$(e1_meta_file ctok5)"
if ( export E1_SERVICES="ctok5"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "M: wrong svc accepted by e1_confirm_tracking"
else
  pass "M: wrong svc rejected by e1_confirm_tracking"
fi
kill -KILL -"$CT5_PGID" 2>/dev/null

# --- N: record points at a live but UNOWNED (unrelated) process -> FAILS ---
ctok6_target="$(start_unrelated)"
set_own_record ctok6 "$ctok6_target"
if ( export E1_SERVICES="ctok6"; e1_confirm_tracking "$TOKEN" 5 >/dev/null 2>&1 ); then
  fail "N: unrelated live pgid accepted by e1_confirm_tracking"
else
  pass "N: unrelated live pgid rejected by e1_confirm_tracking"
fi

echo
echo "======================================================================"
printf 'RESULT: %d passed, %d failed\n' "$PASS" "$FAIL"
echo "======================================================================"
[ "$FAIL" -eq 0 ]
