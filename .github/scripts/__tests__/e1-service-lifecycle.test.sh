#!/usr/bin/env bash
# Regression coverage for .github/scripts/e1-service-lifecycle.sh.
# Addresses Codex E1 cleanup findings H1 (unsafe PGID parsing / ownership) and
# M1 (untracked service on PGID-record write failure).
#
# Uses ONLY fake local processes (setsid'd `sleep` trees). Touches no external
# infrastructure. Intended to run in an isolated Linux container.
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

# --- C: a SIGTERM-ignoring group escalates to SIGKILL ---
start_fake_owned delta "$TOKEN" stubborn || fail "C: could not start stubborn delta"
export E1_SERVICES="alpha beta gamma delta"
D_PGID="$(sed -n 's/^pgid=//p' "$(e1_meta_file delta)")"
t0=$SECONDS
e1_cleanup_service delta "$TOKEN" "$OWN_PGID"
if ! pgid_alive "$D_PGID"; then
  pass "C: stubborn group killed via SIGKILL escalation ($((SECONDS - t0))s, bounded)"
else
  fail "C: stubborn group $D_PGID survived"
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

# --- O: second cleanup pass is idempotent / safe ---
export E1_SERVICES="alpha beta gamma delta"
e1_cleanup_all "$TOKEN" >/dev/null 2>&1            # first pass
out2="$(e1_cleanup_all "$TOKEN" 2>&1)"            # second pass must signal nothing
if [ -n "$out2" ] && ! printf '%s' "$out2" | grep -q "stopped "; then
  pass "O: second cleanup pass is a safe no-op"
else
  fail "O: second pass not idempotent -> '$out2'"
fi

echo
echo "======================================================================"
echo "M1 — tracking write failure -> service MUST NOT start"
echo "======================================================================"
# A directory that does not exist and cannot be auto-created -> the supervisor's
# `> "$tmp"` fails -> `set -e` aborts BEFORE `exec` -> the service never runs.
# (root ignores chmod, so use a genuinely unwritable target, not a mode bit.)
RO="/nonexistent-$$/does-not-exist"
( export E1_SVC_DIR="$RO"
  export E1_SERVICE_ENTRY="sleep 300"        # fake long-running "service"
  e1_launch_service nu2 "$TOKEN" FOO=bar 2>/dev/null
  sleep 0.6
  if [ ! -e "$RO/nu2.own" ]; then
    echo "M1-ok: no ownership record was created (write to a non-writable path failed)"
  else
    echo "M1-BAD: ownership record exists"
  fi
) | tee "$WORK/m1.out"
# the supervisor's `exec sleep 300` must never have run: check for a sleep whose
# parent chain is a setsid session we launched with FOO=bar + no valid .own
if grep -q "M1-ok" "$WORK/m1.out"; then
  # extra: ensure there is no orphaned `sleep 300` carrying our test env
  leaked=0
  for p in $(pgrep -x sleep 2>/dev/null || true); do
    if [ -r "/proc/$p/environ" ] && tr '\0' '\n' < "/proc/$p/environ" 2>/dev/null | grep -qx "FOO=bar"; then
      leaked=1
    fi
  done
  if [ "$leaked" -eq 0 ]; then
    pass "N: PGID-record write failure -> supervisor aborted -> service executable never ran"
  else
    fail "N: a service process leaked despite the failed ownership write"
  fi
else
  fail "N: unexpected M1 output"
fi

echo
echo "======================================================================"
printf 'RESULT: %d passed, %d failed\n' "$PASS" "$FAIL"
echo "======================================================================"
[ "$FAIL" -eq 0 ]
