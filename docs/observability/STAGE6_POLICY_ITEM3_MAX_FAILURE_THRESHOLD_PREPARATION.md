# Wave 2 — Stage 6 Policy Item 3 Maximum Failure Threshold Methodology Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL POLICY METHODOLOGY PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **3 — MAXIMUM FAILURE THRESHOLD** |
| **POLICY3_DECISION** | **NOT MADE** |
| **POLICY3_APPROVED** | **NO** |
| **POLICY3_RESOLVED** | **NO** |
| **POLICY3_READINESS** | **NEEDS_EXTERNAL_EVIDENCE** |
| **NUMERIC_FAILURE_THRESHOLD_SELECTED** | **NO** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `4f73e6be7daae862325c8879b33e6841e815cf87` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`,
`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`,
`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`,
`STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md`, or any
canonical architecture document. No source code, migration, config, or test
is modified by this document. **No numeric value of any kind — percentage,
ratio, count, sample size, percentile, or SLO — is assigned anywhere
below.** Every quantity is a symbolic variable name only.

**Canonical docs and actual source override every prior non-canonical
preparation document**, including this one and its three predecessors.
Where this document's own fresh source inspection differs from anything
stated in a prior preparation document, the fresh finding recorded here is
what this round certifies — never the reverse.

---

## 0. Purpose

Answer only: *"What methodology, runtime-failure taxonomy, numerator/
denominator semantics, transaction/persistence analysis, false-confidence
analysis, and future decision criteria would Policy Item 3 need before an
authorized governance process could evaluate it?"*

This document does **not** answer *"what is the maximum failure
threshold?"* — `POLICY3_DECISION` remains `NOT MADE` throughout.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE,
SPECIFY, MODEL, DOCUMENT, DERIVE, PACKAGE_FOR_REVIEW. **Forbidden verbs,
never used to mean an actual outcome below:** SELECT, APPROVE, RESOLVE,
AUTHORIZE, CERTIFY, FINALIZE, CHOOSE_NUMERIC_THRESHOLD,
COLLECT_EXTERNAL_EVIDENCE, RUN_PRODUCTION_CANARY, CHANGE_READINESS.

---

## 1. Policy Item 3 canonical definition

Reproduced fresh this round, verbatim, from `DEFERRED_EXTERNAL_GATES.md` §5
row 3 and §4.3:

```
POLICY3_CANONICAL_DEFINITION:

"Maximum failure threshold" (DEFERRED_EXTERNAL_GATES.md §5, row 3):
distinguishes a transient blip from a genuine defect that should stop
admissions. Evidence that should inform it: §O36-style SLO framing, scoped
to this gate (Account Lifecycle has no existing PLATFORM_ARCHITECTURE.md
§O35/§O36 tier row of its own). Must be decided before any live Stage-6
canary observation window (§4.2/§4.3) begins. Canonical Approval Owner:
APPROVAL_OWNER_NOT_CANONICALLY_DEFINED.
```

| Fact | Classification | Evidence |
|---|---|---|
| Item 3 is one of the nine REQUIRED, non-waivable conditions of the §4.3 "canary clean" exit gate: "the failure rate stays within the approved bound (item 3)." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3, read fresh this round |
| Canonical text's own rationale distinguishes a **transient blip** from a **genuine defect** — implying the intended purpose is detecting infrastructure/systemic problems, not authorization/business-rule refusals (that purpose belongs to Item 2, §10 below). | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §5 row 3, verbatim |
| Account Lifecycle "has no existing `PLATFORM_ARCHITECTURE.md` §O35/§O36 tier row of its own" — re-confirmed fresh this round by searching `PLATFORM_ARCHITECTURE.md` §O36 for any row naming Account Lifecycle, Stage-6, or suspend/reactivate commands (none found). | `LOCAL_EXISTING_VERIFIED` (an absence) | Fresh grep of `PLATFORM_ARCHITECTURE.md` §O36 this round |
| §O39's multi-window, multi-burn-rate SLO **method** is a platform-wide, already-locked decision (confirmed in the already-accepted `STAGE6_LOCAL_DECISION_EVIDENCE.md` §3 finding, re-verified fresh this round against `PLATFORM_ARCHITECTURE.md` §O39): "method locked, numbers not locked." Account Lifecycle can adopt this method without inventing a new one, but still lacks the concrete burn-rate multipliers/windows §O39 itself leaves open. | `LOCAL_EXISTING_VERIFIED` | `PLATFORM_ARCHITECTURE.md` §O39, re-read fresh this round |
| The exit gate's numeric thresholds, including Item 3's own bound, are explicitly **not** defined canonically: "exact numeric thresholds are migration-runbook decisions" (§M34, reproduced by §4.3). | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M34, cross-referenced in `DEFERRED_EXTERNAL_GATES.md` §4.3 |
| Canonical text does **not** specify a numerator population, a denominator population, or whether the bound is global vs. per-category/per-exception-family — the evidence-input phrase ("SLO framing, scoped to this gate") implies a rate-based (not absolute-count) framing is intended, but does not commit to any specific formula. | `LOCAL_DERIVED_COMPLETE` | `DEFERRED_EXTERNAL_GATES.md` §5 row 3 and §4.3, read fresh this round — no sentence anywhere states a formula |
| Decision timing: "before any live Stage-6 canary observation window (§4.2/§4.3) begins" — the same timing constraint as every other Policy Decision Register item. | `LOCAL_EXISTING_VERIFIED` | Same row, verbatim |
| Decision authority: `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, same as every other register item. | `LOCAL_EXISTING_VERIFIED` | Same row |

---

## 2. Source-defined outcome model

**Freshly reproduced this round, in full, from
`Stage6CommandOutcome.java`** (unchanged since the Item 2 preparation;
re-verified, not merely carried forward):

```java
public enum Stage6CommandOutcome {
  SUCCESS("success"),
  REJECTED("rejected"),
  FAILURE("failure");
}
```

```
SOURCE_DEFINED_OUTCOMES: SUCCESS, REJECTED, FAILURE   (exactly three — no fourth value)
```

No source outcome is invented anywhere in this document. Item 3's own
scope is `Stage6CommandOutcome.FAILURE` only, hard-separated from
`REJECTED` (§10).

---

## 3. Source-defined failure reason set

**Freshly re-examined this round, at the exact statement level, from
`Stage6AccountCommandService.execute()` lines 116–124:**

```java
try {
  AccountStanding result =
      standingRepository.applyTransition(userId, current.statusVersion(), target, "stage6." + command.wire());
  telemetry.commandOutcome(command, Stage6CommandOutcome.SUCCESS, null);
  return result;
} catch (RuntimeException failure) {
  telemetry.commandOutcome(command, Stage6CommandOutcome.FAILURE, "mutation_failed");
  throw failure;
}
```

```
SOURCE_DEFINED_FAILURE_REASON_TOKENS: exactly ONE — "mutation_failed"
```

**There is no second, third, or per-exception-type failure reason token
anywhere in the source.** Every `RuntimeException` that reaches this single
`catch` clause — regardless of its concrete class or root cause — produces
the identical `(outcome=FAILURE, reason="mutation_failed")` telemetry pair.
This is the single most consequential structural fact for Item 3's
methodology (§8, §11, §16).

| Fact | Production source location | Trigger | Commands affected | Persisted to DB? | Observable via OTel? |
|---|---|---|---|---|---|
| `"mutation_failed"` | `Stage6AccountCommandService.java` lines 121–123 | Any `RuntimeException` propagating out of `standingRepository.applyTransition(...)` | `SUSPEND`, `REACTIVATE` (the only two commands that ever reach this call, §2 of the Item 2 preparation, re-confirmed) | No — the underlying transaction is rolled back before this line executes (§18) | Yes — a single bounded-cardinality reason token |

---

## 4. Stale version / CAS race (HARD CHECK)

**Freshly re-verified this round, file by file, exception hierarchy by
exception hierarchy — not carried forward from the Item 2 document without
re-checking:**

```java
// PostgresAccountStandingRepository.java, applyTransition(...)
try {
  return tx.execute(status -> jdbc.sql(
      "SELECT ... FROM account_lifecycle.apply_standing_transition(?::uuid, ?, ?, ?)")
      .params(...).query(...).single());
} catch (DataAccessException failure) {
  if (isStaleStandingVersion(failure)) {
    throw new StaleAccountStandingVersionException(
        "expected account status version " + expectedVersion + " does not match the current standing");
  }
  throw failure;
}
```

```java
// StaleAccountStandingVersionException.java
public class StaleAccountStandingVersionException extends PlatformException { ... }

// PlatformException.java
public class PlatformException extends RuntimeException { ... }
```

| Fact | Classification | Evidence |
|---|---|---|
| `StaleAccountStandingVersionException extends PlatformException extends RuntimeException` — a plain unchecked exception, no special marker interface. | `LOCAL_EXISTING_VERIFIED` | `StaleAccountStandingVersionException.java`, `PlatformException.java`, both read fresh this round |
| `isStaleStandingVersion(failure)` walks the exception's cause chain looking for a `java.sql.SQLException` whose `getSQLState()` equals the constant `"AS001"` (the exact SQLSTATE `V004`'s `apply_standing_transition` raises on a CAS mismatch, independently re-confirmed against `V004__account_lifecycle_mutation_boundary.sql`). | `LOCAL_EXISTING_VERIFIED` | `PostgresAccountStandingRepository.java` lines 40, 142–151; `V004` migration, cross-checked this round |
| A stale-version CAS conflict is therefore translated, at the repository layer, into `StaleAccountStandingVersionException` — then, at `Stage6AccountCommandService`'s generic `catch (RuntimeException failure)` (§3), collapsed into `Stage6CommandOutcome.FAILURE` / `"mutation_failed"` — **exactly as the task's supplied "already certified" fact states, independently re-derived here rather than merely trusted.** | `LOCAL_EXISTING_VERIFIED` | Full chain re-traced this round across three files |
| The transaction (`TransactionTemplate`, `PROPAGATION_REQUIRES_NEW`) is rolled back on this exception by Spring's default behavior (no custom rollback rules configured) — no partial mutation is possible (§18). | `LOCAL_EXISTING_VERIFIED` | `PostgresAccountStandingRepository.java` lines 45–50, re-read this round; standard, undocumented-here Spring `TransactionTemplate` semantics for an unhandled `RuntimeException` from its callback |
| **No test anywhere in this repository drives a genuine stale-version CAS race through `Stage6AccountCommandService` and observes the resulting `FAILURE`/`"mutation_failed"` telemetry** — a repository-wide search this round for `StaleAccountStandingVersionException`/`"AS001"` in test code found exactly one hit, `AccountStandingRepositoryIT.aStaleWriterCannotOverwriteANewerStanding`, which exercises `PostgresAccountStandingRepository.applyTransition` **directly**, asserting only that `StaleAccountStandingVersionException` is thrown — it does not invoke `Stage6AccountCommandService` or assert any `Stage6CanaryTelemetry` emission. | `LOCAL_ABSENT_VERIFIED` (a specific, narrow test-coverage gap, not a code-correctness concern — the code path itself is unambiguous from static reading) | Fresh repository-wide search this round |

**Is a stale-version race infrastructure failure, a concurrency conflict,
or both?** Source classifies it as `Stage6CommandOutcome.FAILURE` — the
same bucket as an infrastructure-level failure (§5, §12). Source does
**not** distinguish it from any other cause of `"mutation_failed"`. Any
reasoning that a stale-version race is conceptually "just" an expected
concurrency conflict, distinct from a genuine infrastructure defect, is:

```
STALE_VERSION_AS_CONCURRENCY_CONFLICT: PROPOSED_ANALYTICAL_CLASSIFICATION
(source does not make or support this distinction at the telemetry level, §12)
```

---

## 5. Generic runtime failure collapse

**Freshly confirmed this round: yes, multiple distinct exception classes
collapse into the single `"mutation_failed"` reason token, at two layers
of abstraction:**

1. **At `PostgresAccountStandingRepository.applyTransition`'s own
   `catch (DataAccessException failure)`:** exactly two branches exist —
   (a) the SQLSTATE-`AS001` branch → `StaleAccountStandingVersionException`;
   (b) **every other** `DataAccessException` → re-thrown unchanged via
   `throw failure;`. Branch (b) covers Spring's entire JDBC exception
   translation hierarchy: a revoked `EXECUTE` privilege (Postgres
   permission-denied, SQLSTATE `42501`, translated by Spring to some
   `DataAccessException` subtype — exercised locally by
   `Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary`,
   §4), a connection failure, a query timeout, a malformed-SQL error, or
   any other DB-boundary fault Spring's translator recognizes.
2. **At `Stage6AccountCommandService.execute()`'s `catch (RuntimeException
   failure)`:** both `StaleAccountStandingVersionException` (from branch a)
   and any raw `DataAccessException` (from branch b) are `RuntimeException`
   subtypes, so both are caught by this single, generic clause and produce
   the identical `(FAILURE, "mutation_failed")` pair.

**Observability loss, documented precisely:** once an event reaches
`command_outcome{outcome=failure, reason=mutation_failed}`, **no
telemetry attribute distinguishes**:

- a genuine concurrent-CAS race (stale version) from
- a revoked/missing DB privilege from
- a connection-level or transient infrastructure fault from
- any other unexpected `RuntimeException` the mutation boundary might
  someday surface.

**No exception class is claimed reachable beyond what source/test evidence
supports:** this document confirms two concrete, source-grounded causes
(`StaleAccountStandingVersionException` via CAS mismatch, and a
permission-denied-class `DataAccessException` via the local
`Stage6FailClosedIT` test) as `LOCAL_EXISTING_VERIFIED`. Any other
`DataAccessException` subtype (a connection timeout, a network partition) is
`EXTERNAL_FACT_REQUIRED` — plausible given Spring's exception-translation
design, but not locally exercised by any test found this round.

---

## 6. Pre-telemetry validation

**Preserved exactly, per the task's explicit instruction, as the accepted
(non-ledger) Item 2 finding, re-confirmed fresh this round:**

```java
// Stage6AccountCommandService.execute(), line 77–79 — the FIRST statement
if (userId == null || reason == null || reason.isBlank()) {
  throw new ValidationException("stage-6 command requires a userId and a non-blank reason");
}
```

This throws **before any of the three telemetry calls** (`cohortDecision`,
`routeDecision`, `commandOutcome`) — confirmed by re-reading the full
method body this round; the guard is the method's very first statement.

**Relevance to Item 3, specifically:** a malformed invocation is invisible
to `command_outcome` entirely — it is neither `SUCCESS`, `REJECTED`, nor
`FAILURE` in the telemetry stream, even though it is, in a plain-language
sense, "a call that did not do what it was asked to do." A future
numerator or denominator definition (§8, §9) must **not** silently fold
such invocations into `N_failure` (they never reach the mutation boundary
at all, so they are not `FAILURE` under §2's own outcome model) or into
`N_denominator` under any candidate that claims to represent "every
attempt" (§9 candidate B) without accounting for this gap explicitly.

```
Classification: NON_LEDGER_AUDIT_OBSERVATION (preserved, unchanged)
```

This document does **not** promote this observation to the canonical Low
ledger (§34) and does not invent a numeric treatment for it.

---

## 7. Rejection vs. failure separation (HARD SEPARATION)

```
Policy Item 2: MAXIMUM REJECTION THRESHOLD
Policy Item 3: MAXIMUM FAILURE THRESHOLD
```

**Source-grounded `REJECTED` reasons, re-confirmed fresh this round against
`Stage6AccountCommandService.execute()` (unchanged from the Item 2
preparation's own fresh finding):**

```
unsupported_command
not_routed_to_target
not_staff
no_standing
illegal_transition
```

**None of these five is ever paired with `Stage6CommandOutcome.FAILURE`** —
each is thrown at a distinct, separate call site (lines 81, 92, 94, 102–104,
109) that is structurally outside the `try { ... applyTransition ... }
catch (RuntimeException failure)` block (lines 116–124). Only the single
`"mutation_failed"` reason (§3) is ever paired with `FAILURE`.

**This document maintains the hard separation throughout:** every formula
in §13 uses only `outcome = FAILURE` events; `R_rejection` (Item 2's own
domain) is never redefined, referenced as a component of, or combined with
any `R_failure` formula below (§25).

---

## 8. Failure numerator model

**No numerator below is selected as final.**

| Candidate numerator | Definition | Local support |
|---|---|---|
| `N_failure_total` | Every `command_outcome` event with `outcome = FAILURE` | `LOCAL_EXISTING_VERIFIED` — directly the count of `command_outcome{outcome=failure}` |
| `N_failure_reason[r]` | `N_failure_total`, partitioned by reason token | `LOCAL_EXISTING_VERIFIED` in shape, but **degenerate in practice** — there is exactly one reason token (`"mutation_failed"`, §3), so this partition currently has a single non-empty cell; the notation is prepared for a **future** state in which additional reason tokens might be introduced, not for the current source |
| `N_failure_command[c]` | `N_failure_total`, partitioned by `command ∈ {suspend, reactivate}` | `LOCAL_EXISTING_VERIFIED` — the `command` attribute is already emitted per event |
| `N_failure_exception_family[e]` | `N_failure_total`, partitioned by a **conceptual** exception family (e.g. "CAS race" vs. "privilege/connection fault") | `LOCAL_ABSENT_VERIFIED` — no telemetry attribute carries the exception class, SQLSTATE, or any other family-distinguishing signal (§5, §11, §16); this candidate cannot be computed from `command_outcome` alone today |

**Raw failure event vs. unique failure observation:** a single `FAILURE`
`command_outcome` emission is a **raw event**. Whether a retried command
after a transient failure represents an independent new observation or a
duplicate of the same underlying incident is analyzed separately in §20 —
not resolved here.

```
NUMERATOR_SELECTION: UNRESOLVED
```

---

## 9. Failure denominator model

**No denominator below is selected. `DENOMINATOR_SELECTION: UNRESOLVED`.**

| Candidate | Semantic meaning | Local measurability | Relation to §6's pre-telemetry blind spot | Retry/race sensitivity | Routing/cohort sensitivity | Denominator-gaming risk | Should `REJECTED` calls belong? | Should only mutation-attempting commands belong? |
|---|---|---|---|---|---|---|---|---|
| A. All command outcomes | Every `command_outcome` event (`SUCCESS` + `REJECTED` + `FAILURE`) | `LOCAL_EXISTING_VERIFIED` | Excludes the §6 blind spot entirely (that population never emits any `command_outcome` event) | High — every retry that reaches telemetry adds to this denominator (§20) | None by construction — includes every routing/membership outcome | A high volume of trivially-rejected traffic could dilute a failure rate computed against this denominator, masking a smaller number of genuine mutation-boundary failures | Yes, by definition | No — includes attempts that never reached the mutation boundary at all |
| B. All observable command attempts | Every invocation of `execute()`, including the §6 validation-guard path | `LOCAL_ABSENT_VERIFIED` — no counter captures this population; would require new instrumentation ahead of the existing telemetry calls | Closes the §6 blind spot, but not measurable with current instrumentation | Same as A, plus retries that fail validation before telemetry | Same as A | Same as A | Yes | No |
| C. Mutation-attempt population only | Only attempts that reached the `try { applyTransition(...) }` block — i.e., `SUCCESS` + `FAILURE`, excluding every `REJECTED` reason | `LOCAL_DERIVABLE` — computable directly from `command_outcome` by excluding `outcome=rejected` events; no cross-counter correlation needed, unlike Item 2's routing/cohort-scoped candidates | Excludes the §6 blind spot (never reaches this point either) | Same retry exposure as A, but scoped to a narrower, more failure-relevant population | Narrower — excludes routing/membership noise entirely, isolating exactly the population that could ever produce a `FAILURE` | Lower — a population that, by construction, includes only attempts eligible to fail at the mutation boundary is harder to game by manufacturing irrelevant rejected traffic | No | Yes — this is the population definition's entire purpose |
| D. Target-routed admitted command attempts | Only attempts where `routing == TARGET_TEST` **and** the command passed every precondition up to the mutation attempt (effectively identical to C for this specific service, since `REJECTED` and reaching the mutation boundary are mutually exclusive in `execute()`'s control flow) | `LOCAL_DERIVABLE`, same basis as C | Same as C | Same as C | Same as C, and additionally scoped by whatever cohort Item 6 eventually approves (§23) | Same as C | No | Yes |
| E. Equivalent independently reviewable population | Open by definition — any population definition an independent reviewer can reconstruct from the same raw telemetry | Depends entirely on the specific definition proposed | Depends | Depends | Depends | Depends | Depends | Depends |

**A structural observation not present in Item 2's own denominator
analysis:** because `Stage6AccountCommandService.execute()`'s control flow
makes `REJECTED` and "reaching the mutation boundary" **mutually
exclusive** (every `REJECTED` throw site occurs strictly before the
`try`-block, §7), candidates C and D collapse to the same population for
this specific service — a simpler relationship than Item 2 faced for its
own routing-based candidates, where no such mutual exclusivity existed.

**No candidate above is marked selected.**

```
DENOMINATOR_SELECTION: UNRESOLVED
```

---

## 10. Rejection relationship

```
Policy Item 2: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
```

**Hard separation maintained:** `R_rejection` (Item 2's own domain,
`STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md` §7) and
`R_failure` (§13 below) are never combined into one formula, one bound, or
one threshold anywhere in this document. The two outcome classes represent
categorically different concerns per canonical text itself — Item 2
"separates ordinary noise from a signal the canary should halt on"
(authorization/business-rule refusals), while Item 3 "distinguishes a
transient blip from a genuine defect" (infrastructure/mutation-boundary
faults) — and this document's own fresh source tracing (§3, §7) confirms
the code enforces this same separation structurally, not merely
terminologically.

---

## 11. Symbolic failure-rate model

**Symbolic variables only — no numeric value anywhere below.**

```
R_failure = N_failure / N_denominator                -- PROPOSED_METHODOLOGY
                                                          (formula SHAPE
                                                           only; neither
                                                           operand fixed,
                                                           §8, §9)

R_failure_reason[r] = N_failure_reason[r] / N_denominator  -- PROPOSED_METHODOLOGY
                                                               (currently
                                                                degenerate,
                                                                §8)

R_failure_command[c] = N_failure_command[c] / N_denominator -- PROPOSED_METHODOLOGY
```

**Classification of every formula above:**

```
CANONICAL:            none — canonical text names no formula, only
                       "SLO framing" and "failure rate" (§1)
LOCAL_DERIVATION:      the enumerability of N_failure / N_failure_command[c]
                       from existing telemetry (§8) is locally derivable;
                       N_failure_reason[r] and N_failure_exception_family[e]
                       are locally derivable ONLY in a degenerate/absent
                       sense (§8, §14) given the single-reason-token
                       collapse (§3, §5); the CHOICE of denominator is not
                       locally derivable at all (§9)
PROPOSED_METHODOLOGY:  every ratio formula itself, since it combines an
                       undetermined numerator scope with an undetermined
                       denominator
```

`R_rejection` and `R_success` are not redefined here (§10).

---

## 12. Failure vs. concurrency conflict

**Source classification remains `FAILURE` for a stale-version CAS race —
this document does not relabel it.** Whether a stale-version race should
be conceptually treated, for analytical purposes, as (a) an ordinary
failure indistinguishable from an infrastructure fault, (b) an *expected*
concurrency conflict that a healthy system should tolerate at some
background rate, or (c) a distinct failure subtype worth separate tracking
is **entirely open** and:

```
STALE_VERSION_ANALYTICAL_TREATMENT: PROPOSED_ANALYTICAL_CLASSIFICATION
(source provides no basis to prefer (a), (b), or (c) — §4, §5)
```

**Reasoned observation, not a governance decision:** because Stage-6's own
CAS design intentionally allows a concurrent writer to be told "your
expected version is stale" rather than silently overwriting a newer
standing (the same W2-B CAS discipline documented in the writer-fencing
preparation), a background rate of stale-version-driven `FAILURE` events
under **genuine concurrent staff activity** could be a sign of the system
correctly preventing a lost-update, not a defect — but source telemetry
cannot currently distinguish this cause from a genuine infrastructure fault
(§5), so a future decision-maker evaluating a real observed failure rate
would not be able to tell, from `command_outcome` alone, which
interpretation applies to any given occurrence.

---

## 13. Expected vs. unexpected failure

**Freshly determined this round: source does not define this distinction
anywhere** — `Stage6CommandOutcome`, the single `"mutation_failed"` reason
token, and the exception classes examined in §4/§5 carry no
expected/unexpected label of any kind.

```
EXPECTED_FAILURE:   PROPOSED_ANALYTICAL_CLASSIFICATION
UNEXPECTED_FAILURE: PROPOSED_ANALYTICAL_CLASSIFICATION
```

No enum, constant, or source token is invented to represent these
categories — they remain descriptive labels a future governance decision
could apply to real observed evidence, informed by the exception-family
breakdown §5/§14 already establishes is **not** currently derivable from
telemetry alone.

---

## 14. Telemetry model

**Freshly re-confirmed this round, from `Stage6CanaryTelemetry.java`, with
the specific dimensions Item 3 needs called out:**

| Dimension | Present on `command_outcome`? | Classification |
|---|---|---|
| Instrument count (total distinct counters in the class) | 5 (`route_decision`, `cohort_decision`, `command_outcome`, `stop_triggered`, `status_divergence`) | `LOCAL_EXISTING_VERIFIED` |
| `command` attribute | Yes — `suspend`, `reactivate`, `request_account_deletion`, `terminate_account` (only the first two reachable in practice) | `LOCAL_EXISTING_VERIFIED` |
| `outcome` attribute | Yes — `success`, `rejected`, `failure` | `LOCAL_EXISTING_VERIFIED` |
| `reason` attribute | Yes, optional — for `FAILURE`, always exactly `"mutation_failed"` (§3) | `LOCAL_EXISTING_VERIFIED` |
| `user_id` | No | `LOCAL_ABSENT_VERIFIED` (by design, §O11) |
| Command id / request id | No | `LOCAL_ABSENT_VERIFIED` |
| Trace id | No | `LOCAL_ABSENT_VERIFIED` |
| Idempotency key | No | `LOCAL_ABSENT_VERIFIED` — no such concept exists anywhere in the Stage-6 command path (re-confirmed, §20) |
| Exception class name | No | `LOCAL_ABSENT_VERIFIED` |
| SQLSTATE | No | `LOCAL_ABSENT_VERIFIED` |
| Repository-level error code | No | `LOCAL_ABSENT_VERIFIED` |

**Conclusion, source-grounded:** current instrumentation supports only a
**coarse** failure-rate measurement (§16) — total count and, degenerately,
a single-valued reason partition. It does not support any finer-grained
join to exception cause without new instrumentation this document does not
propose building.

---

## 15. Subject attribution

```
SUBJECT_OUTCOME_JOINABILITY: NO_SINGLE_SOURCE_AND_NO_SAFE_JOIN  (preserved, re-verified fresh this round)
```

Re-confirmed by the same fresh check performed for the Item 2 preparation,
re-applied here: both `INSERT` statements into
`account_lifecycle.account_standing_transition` live exclusively inside the
two **success-path** `SECURITY DEFINER` primitives
(`bootstrap_active_standing`, `apply_standing_transition`'s own success
branch) — a `FAILURE` outcome, by construction, never reaches an `INSERT`
statement (the exception is thrown, and the transaction rolled back,
strictly before any row could be written, §18).

- **Per-user failure rate:** not locally computable — no durable record
  anywhere attaches a `user_id` to a `FAILURE` outcome.
- **Failure concentration:** the same concentration risk already identified
  for rejections (`STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md`
  §12) applies identically to failures — a future
  `MAX_subject_share`-style indicator cannot be computed for the failed
  subset today.
- **Staff-level failure analysis:** cannot be answered from current
  telemetry — only aggregate, non-subject-attributed counts are possible.

**No attribution is invented, approximated, or assumed anywhere in this
document to work around this limitation.**

---

## 16. Exception attribution

**Freshly classified this round, dimension by dimension:**

| Correlation target | Can `command_outcome{outcome=failure}` be joined to it using current implemented stable identifiers? | Classification |
|---|---|---|
| Exception class (e.g. `StaleAccountStandingVersionException` vs. a raw `DataAccessException` subtype) | No | `LOCAL_ABSENT_VERIFIED` — no attribute carries this (§5, §14) |
| SQLSTATE (including `AS001` specifically) | No | `LOCAL_ABSENT_VERIFIED` |
| Stack trace | No | `LOCAL_ABSENT_VERIFIED` — not emitted to any metric; would only exist in application logs, which this document does not assume are correlated to metric events by any stable key |
| Repository log line | No safe join | `EXTERNAL_FACT_REQUIRED` / `LOCAL_ABSENT_VERIFIED` — a log line and a metric event could, in principle, be correlated by proximity in time in a real deployed logging/observability backend, but no stable identifier (trace id, request id) links them today (§14), so any such correlation would be approximate, not a safe join |
| Distributed trace | No | `LOCAL_ABSENT_VERIFIED` — no trace id is attached to any Stage-6 metric (§14) |

**This document does not assume log correlation exists or would be
reliable.** Any future exception-family breakdown (§8's
`N_failure_exception_family[e]`) would require either new metric
dimensions or a verified, stable cross-reference this repository does not
currently implement.

---

## 17. Retry / duplicate model

**Analyzed, none deduplicated by this document.**

| Scenario | Locally deduplicable today? | Basis |
|---|---|---|
| Client retries after a runtime failure (e.g., a UI/tool retries `suspendAccount` after receiving a `FAILURE` response) | No | No correlation key (request id, idempotency key) exists to distinguish a retry from an independent new attempt (§14) |
| Stale-version retries (a caller re-reads the current standing and retries with the correct `expectedVersion`) | Partially — the underlying `apply_standing_transition` primitive's CAS semantics guarantee a *successful* retry produces exactly one durable transition row, never a duplicate mutation — but the **failure telemetry count** itself still records one `FAILURE`/`"mutation_failed"` event per failed attempt, retried or not | `V004__account_lifecycle_mutation_boundary.sql`, re-confirmed this round |
| Operator retries (a human re-issuing the same command) | No | Indistinguishable from a client retry at the telemetry level |
| Repeated transient DB failure (e.g., a flapping connection causing several consecutive `FAILURE` events for what is operationally "one incident") | No | Each occurrence emits its own independent `command_outcome{outcome=failure}` event; nothing correlates a burst of these into a single logical incident |
| The same logical command retried without an idempotency token | No | Confirmed fresh this round: no idempotency-key concept exists anywhere in the Stage-6 command path (`Stage6AccountCommandService`, `PostgresAccountStandingRepository`) — re-verified alongside §14's telemetry-dimension check |

**Proposed posture (not automated behavior):** a future failure-rate
evaluation should not silently treat every `FAILURE` increment as an
independent observation of a distinct underlying incident — the same
`raw operations` vs. `meaningful independent observations` distinction
already prepared for Item 4 and cross-referenced by Item 2 applies
unchanged here, and is not re-derived.

---

## 18. Transaction / persistence semantics

**Freshly verified this round, from `PostgresAccountStandingRepository.java`
lines 45–50, 84–105, and `V004__account_lifecycle_mutation_boundary.sql`:**

| Claim | Verification | Classification |
|---|---|---|
| `applyTransition`'s SQL call runs inside a `TransactionTemplate` configured with `PROPAGATION_REQUIRES_NEW` and `ISOLATION_READ_COMMITTED`. | Confirmed, lines 45–50 | `LOCAL_EXISTING_VERIFIED` |
| On any exception thrown by the transactional callback (including both `DataAccessException` branches, §5), Spring's `TransactionTemplate` rolls back the transaction before the exception propagates — standard, unconfigured-away default behavior; no custom rollback rule narrows this. | Standard Spring `TransactionTemplate` semantics, applied to the code read this round; not itself a claim requiring new source evidence beyond confirming no custom rollback-rule override exists (none found) | `LOCAL_EXISTING_VERIFIED` |
| Independently, the `apply_standing_transition` PL/pgSQL function itself is invoked as a single SQL statement (`SELECT ... FROM account_lifecycle.apply_standing_transition(...)`) — Postgres's own function-invocation semantics mean an exception raised inside the function body (e.g. the `RAISE EXCEPTION ... USING ERRCODE = 'AS001'` for a stale version) unwinds every effect the function attempted, at the database level, independent of the Spring-side transaction wrapper. | Re-confirmed against `V004`'s function body (already read in the writer-fencing preparation, re-cited not re-quoted here) | `LOCAL_EXISTING_VERIFIED` |
| **Conclusion: no partial DB mutation is possible under the current transaction model** — both the Postgres function-atomicity guarantee and the Spring-side rollback-on-exception behavior would have to fail simultaneously (a scenario this document does not consider, being outside what static source reading can establish) for a `FAILURE` outcome to coincide with any durable partial state change. | Derived from the two rows above | `LOCAL_DERIVED_COMPLETE` |
| `account_standing` is never updated and `account_standing_transition` never gains a row on a `FAILURE` path (§15). | Re-confirmed, cross-referenced with §15 | `LOCAL_EXISTING_VERIFIED` |
| **A narrow, previously unnoted edge case, found fresh this round:** the `telemetry.commandOutcome(command, Stage6CommandOutcome.SUCCESS, null)` call (line 119) executes strictly *after* `applyTransition` has already returned — i.e., after the Postgres transaction has already committed. If the process were to crash, or the connection were to drop, in the narrow window between that commit and this telemetry call, the DB would durably show a successful transition while **no** telemetry event of *any* kind (`SUCCESS` or `FAILURE`) would ever be emitted for it. This is a distinct, narrower risk from the already-known "successes are subject-attributed, rejections/failures are not" asymmetry (§15) — it is a possible **undercount of `N_success`** specifically, not an over- or under-count of `N_failure`. | Derived from re-reading the exact statement ordering this round; not observed in any test, and presented as a structural possibility, not a measured occurrence | `LOCAL_DERIVED_COMPLETE` (structural possibility); **`EXTERNAL_FACT_REQUIRED`** for how often, if ever, this actually occurs in a real deployed environment |

---

## 19. Routing effect

**No decision is made.** Documented for a future denominator choice (§9).

- Commands that never reach the mutation boundary at all (every
  `RoutingDecision` other than `TARGET_TEST`, and every `REJECTED`
  precondition failure, §7) have **zero failure exposure by construction**
  — they cannot produce a `FAILURE` outcome, because `FAILURE` is only
  possible from within the `try { applyTransition(...) }` block, which is
  reached only after routing/membership/standing/transition preconditions
  all pass (§9).
- This is a stronger, more mechanical relationship than the corresponding
  Item 2 analysis found for rejections: for **failure** specifically,
  denominator candidates C and D (§9) are not merely "arguably more
  relevant" — they are the **only** candidates that include exclusively
  attempts that were ever capable of producing the outcome being measured.
  Candidates A and B include a large population (every routing/membership
  rejection) that structurally cannot contribute to `N_failure` at all,
  which would passively dilute any rate computed against them without
  representing genuine "failure resistance."
- **No inclusion rule is selected.** This document records the structural
  asymmetry; it does not decide whether a future policy should exploit it.

---

## 20. Staff cohort effect

```
Policy Item 6: NEEDS_APPROVAL_AUTHORITY (preserved, unchanged)
REAL_STAFF_ROSTER: NOT_CREATED (preserved, unchanged)
```

**How an eventual approved cohort would affect Item 3's methodology:**

- Denominator candidates C/D (§9) are, for this specific service, already
  implicitly scoped to `routing == TARGET_TEST` traffic — which is itself
  gated by staff-cohort membership resolution (§7's precondition chain). An
  unresolved Item 6 means this population has no concrete membership yet,
  only a shape.
- Since `FAILURE` can only occur for commands that already passed staff
  membership and routing checks (§19), the failure-rate population is, by
  construction, **already staff-cohort-scoped** in a way Item 2's rejection
  population is not (rejections include non-staff traffic; failures never
  can, §19). This is a genuine methodological simplification specific to
  Item 3, worth recording distinctly from Item 2's own cohort analysis.
- No cohort size, member identity, or organizational detail is assumed,
  proposed, or invented anywhere in this document.

---

## 21. Clean-window relationship

```
Policy Item 1: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
```

**Failure threshold is a distinct §4.3 condition that must hold with
duration, not derived from it.** §4.3's own bullet list requires "the
failure rate stays within the approved bound (item 3)" to hold
simultaneously with every other zero-tolerance/bounded-rate condition, "for
the whole observation window" — this document reproduces, and does not
reinterpret, the already-accepted Item 1 methodology
(`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`), including its
own interruption-taxonomy treatment of a failure-rate excursion as an
`INVALIDATE_WINDOW`-class event (that document's §6, cited not restated).
No Item 1 duration is selected here.

---

## 22. Rejection relationship

See §10 above — the hard separation is stated once and maintained
consistently throughout this document; this section exists to satisfy the
report structure without duplicating §10's content.

```
Policy Item 2: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
No combined R_rejection / R_failure threshold is proposed anywhere in this document.
```

---

## 23. Volume relationship

```
Policy Item 4: NOT_READY (preserved, unchanged)
No numeric volume threshold is invented anywhere in this document.
```

**Denominator sensitivity under tiny volume:** `R_failure = N_failure /
N_denominator` (§11) is a ratio of two small integers when `N_denominator`
is small — one additional failure can swing the ratio by a large relative
amount. This is the same structural argument already established for Item
2's own volume-sensitivity analysis
(`STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md` §18), applied
here to the failure-rate calculation. **A further nuance specific to
failure:** because §19 establishes the failure-eligible population
(candidates C/D) is already a narrower subset of all command attempts, its
`N_denominator` could be smaller in absolute terms than Item 2's own
all-outcomes denominator even at the same overall traffic level — making a
failure rate potentially *more* volume-sensitive than a rejection rate
computed over a broader population, for the same raw command volume. **No
minimum denominator value is chosen here** — that remains Item 4's own,
separately unresolved, numeric decision.

---

## 24. Failure false-confidence risks

Analyzed as methodology risks — **not** claimed as currently occurring,
detected, or mitigated by any code in this repository:

- **Tiny denominator instability:** §23.
- **Retry inflation:** repeated retries of the same logical failed attempt
  could inflate `N_failure` without representing new independent evidence
  (§17).
- **Repeated same mutation race:** a burst of stale-version conflicts
  during a period of genuine concurrent staff activity could dominate
  `N_failure` while representing correct CAS behavior, not a defect (§12).
- **Coarse `mutation_failed` reason collapsing distinct causes:** the
  central finding of this document (§3, §5) — a rate computed from
  `N_failure_total` alone cannot distinguish "the system is experiencing a
  genuine infrastructure defect" from "the system is correctly rejecting
  stale concurrent writes," and a future decision-maker reading only the
  aggregate rate has no way to tell which is occurring.
- **Anonymous metrics:** §15/§16 — no per-subject or per-exception-class
  breakdown is possible from current telemetry.
- **Pre-telemetry blind inputs:** §6 — malformed invocations are invisible
  to every candidate numerator and to candidates A/C/D of the denominator.
- **Routing population mismatch:** §19 — including routing/membership
  rejected traffic in a failure-rate denominator (candidates A/B, §9) would
  dilute the rate with a population that could never have produced a
  failure.
- **Cohort mismatch:** §20 — an unreliable staff-identity mechanism could
  distort which traffic ever reaches the failure-eligible population at
  all.
- **Success-only testing:** a failure rate observed only during synthetic
  test drills (e.g. `Stage6FailClosedIT`'s single privilege-revocation
  scenario, §4) must not be conflated with real Stage-6 canary evidence —
  the same caution already recorded for Items 2 and 4.
- **Failure-path under-exercise:** confirmed fresh this round (§4) — the
  stale-version branch specifically has **no** Stage-6-level test
  exercising it at all; a real observed failure rate composed entirely of
  privilege/connection-class faults (the only branch actually tested
  locally) could look qualitatively different from one that also includes
  genuine CAS races, and neither this document nor any existing test can
  currently characterize that difference.
- **Durable transition absence masking subject attribution:** §15.
- **Transient vs. persistent failure conflation:** a single flapping
  connection producing many consecutive `FAILURE` events could look
  identical, at the telemetry level, to many independent genuine defects
  occurring across many different underlying causes (§17).
- **Stale-version races dominating the failure rate:** if a real cohort
  ever produces enough concurrent write contention, a "healthy" high
  stale-version rate and an "unhealthy" high infrastructure-fault rate
  would be numerically indistinguishable in `R_failure` alone (§5, §12).
- **Hidden unexpected `RuntimeException`s collapsing into the same
  reason:** any *future* runtime exception this repository's mutation
  boundary might someday surface — one not yet observed by any existing
  test — would, by the generic `catch (RuntimeException failure)` clause's
  own design, silently join the same `"mutation_failed"` bucket without any
  code change being required to "support" it, which is a design feature for
  fail-closed coverage but a genuine transparency limitation for root-cause
  analysis (§5).

**No mitigation value (a specific bound, exclusion rule, or tolerance) is
selected for any risk above.**

---

## 25. Fail-closed policy evaluation

**`PROPOSED_METHODOLOGY` — not a claim about current automated behavior,
since no automated Item 3/§4.3 failure-rate evaluator exists in this
repository today.**

If future evidence presents any of the following, the process must **not**
claim Item 3 (or the broader §4.3 "canary clean" determination) is
satisfied for the affected window:

| Condition | Required posture |
|---|---|
| `UNKNOWN_DENOMINATOR` | Do not compute or report a rate without an explicit, disclosed denominator definition (§9). |
| `CONFLICTING_COUNTS` | Do not resolve by picking whichever count makes the rate look more favorable; disclose the conflict. |
| `UNKNOWN_FAILURE_CAUSE` | Do not assume a `"mutation_failed"` event was benign (e.g., a CAS race) rather than a genuine defect, or vice versa, without evidence beyond the aggregate reason token (§5, §12). |
| `UNMAPPED_EXCEPTION` | Do not assume a future exception type reaching the generic catch clause (§24) is covered by this document's two confirmed causes without re-verifying. |
| `UNKNOWN_ROUTING_POPULATION` | Do not assume a denominator candidate scoped to target-routed/mutation-eligible traffic (§9 C/D) is available if that population cannot be reconstructed. |
| `UNKNOWN_COHORT_MEMBERSHIP` | Do not compute a cohort-scoped rate if cohort membership for the relevant identities cannot be confirmed (§20). |
| `UNRESOLVED_RETRY_DUPLICATION` | Do not treat an unresolvable retry-vs-independent-attempt ambiguity (§17) as either fully independent evidence or fully discardable noise; disclose the ambiguity. |
| `MISSING_TELEMETRY` | Do not assume a gap in telemetry (including the §6 validation-guard blind spot, or the §18 crash-window edge case) means "no failures occurred" during that gap. |
| `UNVERIFIED_OUTCOME_MAPPING` | Do not assume a `REJECTED`-classified event should count toward Item 3's failure rate, or vice versa, without re-confirming the current source mapping (§7) — this document's own fresh re-tracing exists precisely because a stale assumption here would silently corrupt the rate. |
| `UNACCOUNTED_PRE_TELEMETRY_PATH` | Do not treat the §6 validation-guard population as either present in or safely absent from a chosen denominator without explicitly stating which (§6, §9). |

This mirrors the same "ambiguous ≠ success" discipline already canonical
for §M35/§DP17 and the accepted `EV-H` STOP condition, and the equivalent
postures already prepared for Items 1, 2, and 4 — applied here to failure
evidence specifically.

---

## 26. Future external evidence

**All values below are `NOT_COLLECTED`. External evidence collection
remains `NOT_AUTHORIZED`.**

```
observation_window_reference:    NOT_COLLECTED
numerator_definition:            NOT_COLLECTED (shape prepared, §8; not chosen)
denominator_definition:          NOT_COLLECTED (candidates prepared, §9; not chosen)
total_observable_outcomes:       NOT_COLLECTED
failure_outcomes:                NOT_COLLECTED
failure_by_command:              NOT_COLLECTED
failure_reason_distribution:     NOT_COLLECTED (degenerate today, §8)
exception_family_distribution:   NOT_COLLECTED (not currently derivable, §5, §16)
stale_version_observations:      NOT_COLLECTED
retry_ambiguity:                 NOT_COLLECTED
cohort_reference:                NOT_COLLECTED
routing_scope:                   NOT_COLLECTED
telemetry_completeness:          NOT_COLLECTED
evidence_source:                 NOT_COLLECTED
reviewer:                        NOT_COLLECTED
evidence_timestamp:              NOT_COLLECTED

EXTERNAL EVIDENCE COLLECTION: NOT_AUTHORIZED
```

---

## 27. Threshold selection options

**Conceptual models only. No option is selected, ranked, or given a
numeric/percentage value.**

| Option | Conceptual shape |
|---|---|
| A. Single global maximum failure ratio | One `R_failure` bound applied across all commands, using whichever denominator (§9) is eventually chosen. |
| B. Global failure ratio plus analytical failure-family review | Option A's global bound, plus a **manual/analytical** (not currently automatable, §5/§16) periodic review of whether observed failures skew toward stale-version-class or infrastructure-class causes, informing but not itself gating the bound. |
| C. Per-command failure bounds | Separate bounds for `suspend` vs. `reactivate` (§8) — of limited practical value while only two commands are reachable, but recorded as a shape a future multi-command Stage-6 design could use. |
| D. Mutation-attempt-scoped failure model | A bound computed only over denominator candidate C/D (§9) — i.e., scoped exclusively to the population that was ever eligible to fail, deliberately excluding routing/membership-rejected traffic (§19). |
| E. Equivalent independently-reviewable model | Open by definition — any model whose rate computation an independent reviewer can reproduce from the same raw telemetry and DB records. |

**No option above is marked selected.** A future decision could combine
elements of more than one (e.g., A+B, or D as the base with B layered on
top), which this document does not foreclose or presuppose. **No
percentage, ratio, or count value is attached to any option.**

---

## 28. Decision record template

**Blank template. All fields `NOT YET AVAILABLE`. No decision is made by
populating this section.**

```
policy_item:                     3 — Maximum failure threshold
numerator_definition:            NOT YET AVAILABLE
denominator_definition:          NOT YET AVAILABLE
scope_model:                     NOT YET AVAILABLE
maximum_failure_threshold:       NOT YET AVAILABLE
failure_reason_model:            NOT YET AVAILABLE
exception_family_model:          NOT YET AVAILABLE
command_scope:                   NOT YET AVAILABLE
routing_scope:                   NOT YET AVAILABLE
cohort_scope:                    NOT YET AVAILABLE
retry_normalization:             NOT YET AVAILABLE
evidence_sources:                NOT YET AVAILABLE
authority_identity:              NOT YET AVAILABLE
authority_basis:                 NOT YET AVAILABLE
independent_reviewer:            NOT YET AVAILABLE
decision_result:                 NOT MADE
decision_timestamp:              NOT YET AVAILABLE
rationale:                       NOT YET AVAILABLE
revalidation_triggers:           NOT YET AVAILABLE
```

---

## 29. Readiness reassessment criteria

**Readiness is NOT changed by this document.** Prepared only as conditions
that would later justify reevaluating Item 3 (currently
`NEEDS_EXTERNAL_EVIDENCE`):

- Source failure taxonomy is reproduced and independently verifiable (this
  document's §2–§5 claim to satisfy this, subject to independent audit —
  this document does not certify itself).
- Numerator semantics are decided by an authorized process (§8 remains
  `UNRESOLVED`).
- Denominator semantics are decided by an authorized process (§9 remains
  `UNRESOLVED`).
- Failure-granularity limitations are understood, including the
  single-reason-token collapse (§3, §5) and the untested stale-version
  branch (§4).
- Retry/race treatment is decided (§17).
- Approval authority is established for this decision class (currently
  `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, §31).
- Actual external/live evidence is available (§26's field shape exists;
  its population remains external and unauthorized).
- No unresolved local methodology blocker remains — e.g., a future decision
  to build exception-family-distinguishing instrumentation (or an explicit
  decision not to) has been made, rather than left implicitly undecided.

**None of the above is claimed satisfied by this document.**

---

## 30. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `4f73e6be7daae862325c8879b33e6841e815cf87`):

| Item | Readiness (unchanged) |
|---|---|
| 1 | `NEEDS_EXTERNAL_EVIDENCE` |
| 2 | `NEEDS_EXTERNAL_EVIDENCE` |
| 3 | `NEEDS_EXTERNAL_EVIDENCE` |
| 4 | `NOT_READY` |
| 5 | `LOCAL_DRAFT_READY` |
| 6 | `NEEDS_APPROVAL_AUTHORITY` |
| 7 | `NEEDS_EXTERNAL_EVIDENCE` |
| 8 | `NEEDS_EXTERNAL_EVIDENCE` |

---

## 31. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Failure-methodology preparation is a technical
specification exercise; it does not mutate approval-authority governance in
any way. **No threshold selection can occur merely because methodology
exists** — the methodology in this document narrows the *shape* of a
future decision; it does not make that decision.

---

## 32. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
REAL_STAFF_ROSTER: NOT_CREATED
```

Unchanged by this document. §20's discussion of cohort effects references
the existing routing/membership precondition chain as a **structural** fact
about what current code enforces — it does not select, propose, or bias
toward any staff-identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole document
addressing that separate open item).

---

## 33. Policy 7 / EV-H boundary

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
WRITER_SWITCH: NONE
```

Unchanged by this document. This document does not reference, reinterpret,
or depend on the writer-fencing mechanism preparation
(`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` is not modified) — a
failure-rate methodology is orthogonal to which mechanism eventually fences
the legacy writer.

---

## 34. Low ledger

Preserved exactly, unchanged by this document:

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low

**CLOSED (unchanged, remain closed):**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

**Pre-telemetry validation blind spot (§6):**

```
Classification: NON_LEDGER_AUDIT_OBSERVATION (preserved, unchanged)
```

**Not promoted to the canonical Low ledger by this document**, per the
task's explicit instruction — this remains an audit observation only,
pending any future canonical governance decision to treat it otherwise.

---

## 35. Safe local actions (what this document does)

- Canonical definition extraction (§1).
- Fresh source-defined outcome and failure-reason reproduction (§2, §3).
- Full exception-chain re-tracing for the stale-version CAS path (§4).
- Generic-runtime-failure-collapse analysis, both layers (§5).
- Pre-telemetry blind-spot relevance analysis, kept non-ledger (§6).
- Rejection-vs-failure hard separation, re-confirmed (§7).
- Numerator and denominator candidate comparison, none selected (§8, §9).
- Symbolic failure-rate formulas, no numbers (§11).
- Failure-vs-concurrency-conflict analysis, marked proposed (§12).
- Expected/unexpected classification, marked proposed (§13).
- Telemetry model reproduction, Item-3-specific dimensions (§14).
- Subject-attribution limitation, re-verified (§15).
- Exception-attribution classification (§16).
- Retry/duplicate analysis (§17).
- Transaction/persistence semantics verification, including a new edge
  case (§18).
- Routing and cohort denominator-effect analysis (§19, §20).
- Clean-window, rejection, and volume relationship analysis, no values
  (§21, §22, §23).
- False-confidence risk analysis (§24).
- Fail-closed posture proposal (§25).
- Future-evidence field specification, nothing collected (§26).
- Threshold-option enumeration, none selected (§27).
- Blank decision-record template (§28).
- Readiness-reassessment criteria preparation, not applied (§29).

---

## 36. Prohibited actions (explicitly NOT done by this document)

- No numeric failure threshold.
- No percentage.
- No ratio bound.
- No absolute failure ceiling.
- No denominator floor.
- No sample-size minimum.
- No policy approval.
- No policy resolution.
- No readiness mutation.
- No Item 1 duration.
- No Item 2 rejection threshold.
- No Item 4 volume threshold.
- No Item 6 resolution.
- No Policy 7 selection.
- No external evidence collection.
- No real canary.
- No `EXTERNAL_CERTIFIED`.
- No `TARGET_AUTHORITY`.
- No M8 advancement.
- No merge.
- No push.
- No collapsing of failure into rejection.
- No promotion of the pre-telemetry blind spot to the canonical Low ledger.
- No Policy Item 9 or 10 creation.

---

## 37. Validation performed this round

- Fresh read of `DEFERRED_EXTERNAL_GATES.md` §4.3, §5 (rows 1–8);
  `MIGRATION_ROADMAP.md` §M8/§M34; `PLATFORM_ARCHITECTURE.md` §O36/§O39/§O11;
  and all 11 `STAGE6_*` observability documents named in the task, including
  the Item 1, Item 2, Item 4, and writer-fencing preparations.
- Fresh, full re-read of `Stage6CommandOutcome.java`,
  `Stage6AccountCommandService.java` (the complete `execute()` method,
  statement by statement), `PostgresAccountStandingRepository.java`
  (complete `applyTransition` method and its transaction configuration),
  `StaleAccountStandingVersionException.java`, `PlatformException.java`.
- Fresh, full read of `Stage6FailClosedIT.java` (all seven test methods) —
  confirmed exactly one test
  (`missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary`) exercises
  the `FAILURE`/`"mutation_failed"` path, via privilege revocation, not via
  a stale-version race.
- Repository-wide search this round for every test referencing
  `StaleAccountStandingVersionException`/`"AS001"` — found exactly one,
  `AccountStandingRepositoryIT.aStaleWriterCannotOverwriteANewerStanding`,
  confirmed to test the repository layer directly, not through
  `Stage6AccountCommandService`, and not asserting any telemetry outcome.
- Re-confirmed, cross-checked against the accepted Item 2 preparation, that
  no drift exists between this round's fresh findings and that document's
  own fresh findings for the shared source facts (outcome enum, REJECTED
  reason set, `PlatformException` hierarchy).
- No test suite was executed in this round (documentation-only
  preparation).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 38. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_POLICY_ITEM3_MAX_FAILURE_THRESHOLD_PREPARATION.md`).
No other file in the repository is modified by this round.

---

## 39. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete.

---

## 40. Governance (unchanged by this document)

```
Accepted lineage head:         4f73e6be7daae862325c8879b33e6841e815cf87
Accepted dossier head:         85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY3_READINESS:             NEEDS_EXTERNAL_EVIDENCE
POLICY3_DECISION:              NOT MADE
POLICY3_APPROVED:              NO
POLICY3_RESOLVED:              NO
NUMERIC_FAILURE_THRESHOLD_SELECTED: NO
POLICY2_READINESS:             NEEDS_EXTERNAL_EVIDENCE
POLICY1_READINESS:             NEEDS_EXTERNAL_EVIDENCE
POLICY4_READINESS:             NOT_READY
POLICY7_MECHANISM_SELECTION:   UNRESOLVED
EV_H_COLLECTION:               NOT_AUTHORIZED
STAFF_IDENTITY_SELECTION:      UNRESOLVED
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER:                 APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
Policies approved:              0 / 8
Policies resolved:              0 / 8
External evidence collection:   NOT_AUTHORIZED
Real Stage-6 production staff canary: NOT_AUTHORIZED
Account Lifecycle M8:           LEGACY_AUTHORITY
targetProvisioned:              false
EXTERNAL_CERTIFIED:             NO / DEFERRED
TARGET_AUTHORITY:               NOT_AUTHORIZED
Production Cutover:             NOT_AUTHORIZED
Merge:                          NOT_AUTHORIZED
Push:                           NOT_AUTHORIZED
```

---

## 41. Next step (not performed here)

If this methodology package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a) a
decision on numerator/denominator (§8, §9), likely favoring the
mutation-attempt-scoped candidates C/D given the structural exclusivity
found in §19; (b) a decision on whether to invest in exception-family-
distinguishing instrumentation to resolve the coarse-granularity limitation
(§5, §16), or to explicitly accept it as a permanent limitation; (c)
closing the stale-version Stage-6-level test-coverage gap identified in §4,
as an engineering task separate from this policy-preparation round; (d) a
decision selecting among (or combining) the threshold-selection options in
§27; (e) only after Items 1, 2, 4, and 6 are separately resolved (or
explicitly sequenced independently of Item 3) and
`APPROVAL_AUTHORITY_ESTABLISHED` becomes true, populating the
decision-record template (§28) for the first time.

---

## 42. Verdict

```
READY_FOR_STAGE6_ITEM3_FAILURE_PREP_AUDIT
```
