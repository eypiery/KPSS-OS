# Wave 2 — Stage 6 Policy Item 2 Maximum Rejection Threshold Methodology Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL POLICY METHODOLOGY PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **2 — MAXIMUM REJECTION THRESHOLD** |
| **POLICY2_DECISION** | **NOT MADE** |
| **POLICY2_APPROVED** | **NO** |
| **POLICY2_RESOLVED** | **NO** |
| **POLICY2_READINESS** | **NEEDS_EXTERNAL_EVIDENCE** |
| **NUMERIC_REJECTION_THRESHOLD_SELECTED** | **NO** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `de87e737fffbf36fbc8077a95dcd1f62ba4b64a5` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`,
`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`,
`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`, or any
canonical architecture document. No source code, migration, config, or test
is modified by this document. **No numeric value of any kind — percentage,
ratio, count, sample size, percentile, or SLA — is assigned anywhere
below.** Every quantity is a symbolic variable name only.

---

## 0. Purpose

Answer only: *"What methodology, rejection taxonomy, numerator/denominator
semantics, classification rules, false-confidence analysis, and future
decision criteria would Policy Item 2 need before an authorized governance
process could evaluate it?"*

This document does **not** answer *"what is the maximum rejection
threshold?"* — `POLICY2_DECISION` remains `NOT MADE` throughout.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE,
SPECIFY, MODEL, DOCUMENT, DERIVE, PACKAGE_FOR_REVIEW. **Forbidden verbs,
never used to mean an actual outcome below:** SELECT, APPROVE, RESOLVE,
AUTHORIZE, CERTIFY, FINALIZE, CHOOSE_NUMERIC_THRESHOLD,
COLLECT_EXTERNAL_EVIDENCE, RUN_PRODUCTION_CANARY, CHANGE_READINESS.

---

## 1. Policy Item 2 canonical definition

Reproduced fresh this round, verbatim, from `DEFERRED_EXTERNAL_GATES.md` §5
row 2 and §4.3:

```
POLICY2_CANONICAL_DEFINITION:

"Maximum rejection threshold" (DEFERRED_EXTERNAL_GATES.md §5, row 2):
separates ordinary noise from a signal the canary should halt on. Evidence
that should inform it: the local Stage5FailClosedValidationIT /
Stage6FailClosedIT rejection-reason taxonomy, re-observed at real volume.
Must be decided before any live Stage-6 canary observation window
(§4.2/§4.3) begins. Canonical Approval Owner:
APPROVAL_OWNER_NOT_CANONICALLY_DEFINED.
```

| Fact | Classification | Evidence |
|---|---|---|
| Item 2 is one of the nine REQUIRED, non-waivable conditions of the §4.3 "canary clean" exit gate: "the rejection rate stays within the approved bound (item 2)." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3, read fresh this round |
| The canonical evidence-input column names **two** distinct local test suites: `Stage5FailClosedValidationIT` and `Stage6FailClosedIT`. | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §5 row 2, read fresh this round |
| **These two suites belong to two different bounded-context concerns**, confirmed by file location this round: `Stage5FailClosedValidationIT` lives in `platform-account/src/test/.../shadow/` (the W2-D event-fed registration-shadow **ingestion** path, non-authoritative) — a fail-closed matrix for consuming external events — while `Stage6FailClosedIT` (package `.../stage6/`) is the fail-closed matrix for the Stage-6 **command** path this document analyzes. Canonical text cites both as evidence inputs without disambiguating whether Stage-5's ingestion-rejection taxonomy is meant to inform Item 2's *denominator population* or is cited only as a *methodological precedent* (an existing fail-closed taxonomy pattern to reuse). This document does not resolve that ambiguity — it is recorded as an open question for a future decision (§9, §25). | `LOCAL_DERIVED_COMPLETE` | Fresh file-location and package inspection this round |
| The exit gate's numeric thresholds, including Item 2's own bound, are explicitly **not** defined canonically: "exact numeric thresholds are migration-runbook decisions" (§M34, reproduced by §4.3). | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M34, cross-referenced in `DEFERRED_EXTERNAL_GATES.md` §4.3 |
| Canonical text does **not** specify a numerator population, a denominator population, or whether the bound is global vs. per-category — the row's evidence-input phrase ("rejection-reason **taxonomy**, re-observed at real volume") implies a reason-level granularity may matter, but does not commit to any specific aggregation scope. | `LOCAL_DERIVED_COMPLETE` | `DEFERRED_EXTERNAL_GATES.md` §5 row 2 and §4.3, read fresh this round — no sentence anywhere states a formula |
| Decision timing: "before any live Stage-6 canary observation window (§4.2/§4.3) begins" — i.e., Item 2 must be resolved **before** the same window Item 1 (duration) and Item 4 (volume) also gate, not derived afterward from observed data. | `LOCAL_EXISTING_VERIFIED` | Same row, verbatim |
| Decision authority: `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, same as every other Policy Decision Register item. | `LOCAL_EXISTING_VERIFIED` | Same row |

---

## 2. Source-defined outcome model

**Freshly reproduced this round, in full, from
`Stage6CommandOutcome.java`:**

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

**On "indeterminate":** the word does **not** appear anywhere in
`Stage6CommandOutcome`. Its actual domain, confirmed fresh this round by
reading `StaffMembershipDecision.java` in full:

```java
public enum StaffMembershipDecision {
  STAFF("staff"),
  NON_STAFF("non_staff"),
  INDETERMINATE("indeterminate");
}
```

`INDETERMINATE` is a **staff-membership resolution** outcome (an
unresolvable/ambiguous cohort lookup — store outage, timeout, malformed
record), emitted on the separate `account_lifecycle.stage6_canary.cohort_decision`
counter — **it is not, and must never be treated as, a fourth
`Stage6CommandOutcome` value.** A command whose membership resolves to
`INDETERMINATE` still receives an ordinary `Stage6CommandOutcome.REJECTED`
classification (§3).

`RoutingDecision` (also confirmed fresh, `RoutingDecision.java`) is a third,
separate three-value enum — `TARGET_TEST`, `LEGACY`, `DENY` — likewise not
part of `Stage6CommandOutcome` (§17).

---

## 3. Source-defined rejection reasons

**Freshly reproduced this round from `Stage6AccountCommandService.execute()`,
read in full.** This table supersedes, and in several places corrects, the
prior-accepted-evidence list this task's prompt supplied — per the task's
own instruction not to trust that list blindly.

### 3.1 `command_outcome` reason tokens (fired by `Stage6AccountCommandService` itself)

| Reason token | Outcome it accompanies | Source location | Trigger condition | Commands affected | Persisted to DB? | Observable via OTel? | Expected under normal fail-closed operation? |
|---|---|---|---|---|---|---|---|
| `"unsupported_command"` | `REJECTED` | `execute()` line 81 | `command` is `REQUEST_ACCOUNT_DELETION` or `TERMINATE_ACCOUNT` (never reachable via the public `suspendAccount`/`reactivateAccount` methods — only via the package-private test-only dispatch) | All four `Stage6Command` values, though only the two forbidden ones can trigger it in practice | No | Yes | Yes — this is the class's own documented refusal of a forbidden command, `SOURCE_DEFINED` |
| `"not_routed_to_target"` | `REJECTED` | `execute()` line 92 (`membership == STAFF` branch) | Membership resolved to `STAFF`, but `routing != TARGET_TEST` (i.e., `LEGACY` or `DENY`) | `SUSPEND`, `REACTIVATE` | No | Yes | Yes — a staff member outside the canary's routed scope (e.g. mode `OFF`) is expected to be refused |
| `"not_staff"` | `REJECTED` | `execute()` line 92 (`membership != STAFF` branch) | Membership resolved to `NON_STAFF` **or** `INDETERMINATE`, **and** `routing != TARGET_TEST` | `SUSPEND`, `REACTIVATE` | No | Yes | Yes — the canonical Stage-6 fail-safe: both a confirmed non-member and an unresolvable membership are refused identically at this field |
| `"no_standing"` | `REJECTED` | `execute()` lines 100–104 | No `AccountStanding` row exists for the identity | `SUSPEND`, `REACTIVATE` | No | Yes | Yes — a target-side data-existence precondition, not a security decision |
| `"illegal_transition"` | `REJECTED` | `execute()` lines 108–111 | Current standing does not match the command's required precondition (e.g. `SUSPEND` on an already-`Suspended` account) | `SUSPEND`, `REACTIVATE` | No | Yes | Yes — proven by `Stage6CommandAuthorizationMatrixIT.anIllegalLifecycleTransitionIsAnAcceptedDomainFailure` (already-accepted local evidence, cited not re-run this round) |
| `"mutation_failed"` | **`FAILURE`** (not `REJECTED`) | `execute()` lines 116–124, `catch (RuntimeException failure)` | **Any** `RuntimeException` thrown by `AccountStandingRepository.applyTransition(...)` — confirmed fresh this round to include `StaleAccountStandingVersionException` (`PostgresAccountStandingRepository.java` line 99, thrown on a CAS version mismatch) as well as any other runtime failure at the DB boundary (e.g. a revoked `EXECUTE` privilege) | `SUSPEND`, `REACTIVATE` | No | Yes | Ambiguous by design — this single reason token covers both a benign concurrent-CAS race and a genuine infrastructure defect (§4) |

### 3.2 Corrections to the prompt's supplied "prior accepted evidence" list

| Prompt's suggested token | Fresh finding this round | Correction |
|---|---|---|
| `STALE_VERSION` (implied to be its own `REJECTED`-class reason) | `StaleAccountStandingVersionException` extends `PlatformException extends RuntimeException` (confirmed fresh, both files read this round) and is caught by the **same** generic `catch (RuntimeException failure)` block as any other mutation-boundary runtime failure. | **Not a distinct source-defined reason token, and not a `REJECTED` outcome at all** — it is classified as `Stage6CommandOutcome.FAILURE` with reason `"mutation_failed"`, indistinguishable at the `command_outcome` telemetry level from a privilege-drift/DB-level failure. |
| `INDETERMINATE_STAFF` (implied to be its own `REJECTED`-class reason, parallel to `NOT_STAFF`) | `execute()` line 92's ternary produces exactly `"not_staff"` for **both** `NON_STAFF` and `INDETERMINATE` membership — there is no `"indeterminate_staff"` (or similarly named) token anywhere in `command_outcome`. The `NON_STAFF`/`INDETERMINATE` distinction exists **only** on the separate `cohort_decision{membership}` counter, fired one call earlier in the same request. | **Not a `command_outcome` reason token.** A future rejection-reason analysis that wants this distinction must correlate two separate counters (§11), not read it off a single `reason` field. |
| `STOP_TRIGGERED` (implied to be a `command_outcome`-class rejection reason) | A repository-wide search this round for every call site of `Stage6CanaryTelemetry.stopTriggered(...)` found **exactly four**, all in test code (`Stage6ObservabilityIT`, `Stage6StopConditionTest`) — **zero** call sites anywhere in `Stage6AccountCommandService` or any other `main/java` source file. | **Not a `command_outcome` reason token, and not currently fired by any production/local-main code path at all** — `stop_triggered` is a wholly separate telemetry counter, exercised today only as a specification/contract test of a future monitor's expected behavior (§16). |

### 3.3 `stop_triggered` reason tokens (a distinct, test-only-invoked counter — reproduced for completeness, not to be conflated with §3.1)

| Reason token | Source | Semantic meaning |
|---|---|---|
| `"non_staff_target_attempt_observed"` | `Stage6StopConditionTest.java` line 39 | A pattern of non-staff attempts on the target path was observed (a monitor-level concern, not a per-command outcome) |
| `"status_divergence"` | Same file, line 64 | Target/legacy standing divergence detected |
| `"privilege_drift"` | Same file, line 89 | Runtime DB privilege drift detected |
| `"unexpected_command_failure"` | Same file, line 110 | An unexpected command failure pattern was observed |

**A fifth token, `"simulated_status_divergence"`, appears only in
`Stage6ObservabilityIT`** (a test asserting the telemetry attribute
bounded-vocabulary contract, not a distinct operational reason) — recorded
here for completeness, not counted as a sixth operational stop-reason.

### 3.4 A distinct, telemetry-invisible rejection path

**Fresh finding this round, not present in any prior document reviewed:**
`execute()`'s very first guard clause —

```java
if (userId == null || reason == null || reason.isBlank()) {
  throw new ValidationException("stage-6 command requires a userId and a non-blank reason");
}
```

— throws **before any telemetry call of any kind**. A malformed invocation
(null `userId`, null/blank `reason`) is refused with **zero** emission on
`command_outcome`, `cohort_decision`, or `route_decision`. This is a
genuine local blind spot: such an attempt is invisible to every telemetry
source this document otherwise relies on, and is analyzed further in §9,
§11, and §23.

### 3.5 Expected/unexpected classification is not source-defined

**None** of the six `command_outcome` tokens (§3.1) or four `stop_triggered`
tokens (§3.3) carries a source-defined "expected" or "unexpected" label —
`Stage6CommandOutcome`, the reason strings, and the enums above are the
entire source-defined vocabulary. Any expected/unexpected classification
this document or a future decision applies is:

```
EXPECTED_REJECTION / UNEXPECTED_REJECTION: PROPOSED_ANALYTICAL_CLASSIFICATION
(not a Stage6CommandOutcome value, not a source-defined reason category)
```

---

## 4. Rejection vs. failure (HARD SEPARATION)

```
Policy Item 2: rejections
Policy Item 3: failures
```

**Exact code semantics, freshly confirmed:**

| Dimension | `REJECTED` | `FAILURE` |
|---|---|---|
| What it represents | A precondition the command service itself evaluates was not met (authorization, routing, data existence, state-machine precondition) | An exception propagated from the DB mutation boundary itself during an otherwise-authorized, otherwise-legal attempt |
| Exceptions thrown | `ForbiddenException` (unsupported command, not routed/not staff), `NotFoundException` (no standing), `ConflictException` (illegal transition) | Any `RuntimeException` from `AccountStandingRepository.applyTransition(...)`, re-thrown after telemetry, including `StaleAccountStandingVersionException` |
| Where in `execute()` | Lines 80–112, each throws immediately after its own `telemetry.commandOutcome(..., REJECTED, ...)` call | Lines 116–124, inside a `try { ... } catch (RuntimeException failure)` wrapping only the `applyTransition` call |
| Precondition-checking vs. execution-time | Precondition checks performed **before** attempting the mutation | Failure occurring **during** the attempted mutation itself |
| Correction from §3.2 | — | **Includes the stale-version CAS race** — this document's central correction to the prompt's supplied prior list |

**This document does not collapse the two categories anywhere.** A future
rejection-rate formula (§7, §10) must use only `REJECTED`-outcome events as
its numerator unless a future decision explicitly and separately chooses to
combine them with Item 3's failure-rate work — which this document does not
propose.

```
Policy Item 3: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged, unresolved by this document)
```

---

## 5. Rejection numerator model

**No numerator below is selected as final.** Candidate definitions, only
where the source-confirmed telemetry semantics (§2, §3) actually support
them:

| Candidate numerator | Definition | Local support |
|---|---|---|
| `N_rejected_total` | Every `command_outcome` event with `outcome = REJECTED`, across all reason tokens, for the observation population in question | `LOCAL_EXISTING_VERIFIED` — directly the sum over `command_outcome{outcome=rejected}` |
| `N_rejected_reason[r]` | `N_rejected_total`, partitioned by the five §3.1 `REJECTED`-class reason tokens | `LOCAL_EXISTING_VERIFIED` — the `reason` attribute is already emitted per event |
| `N_rejected_command[c]` | `N_rejected_total`, partitioned by `command ∈ {suspend, reactivate}` (the only two reachable in practice, §2) | `LOCAL_EXISTING_VERIFIED` — the `command` attribute is already emitted per event |
| `N_rejected_route[p]` | A rejection count partitioned by the `route_decision` counter's `route` attribute rather than `command_outcome`'s own fields | `LOCAL_DERIVABLE` — requires correlating two separate counters (`route_decision` and `command_outcome`), not a single source field; no existing code performs this correlation |

**Raw rejection event vs. unique rejection observation:** a single
`REJECTED` `command_outcome` emission is a **raw event**. Whether a
sequence of raw events represents multiple independent *observations* or a
single retried attempt counted multiple times is a **separate** question,
analyzed in full in §16 — this section defines only what the raw numerator
candidates measure, not whether retries should be deduplicated within them.

**`NUMERATOR_SELECTION: UNRESOLVED`** — no candidate above is chosen.

---

## 6. Denominator model

**No denominator below is selected. `DENOMINATOR_SELECTION: UNRESOLVED`.**
A rejection percentage is meaningless without an explicit denominator —
this section compares candidates without choosing one, per the task's
explicit requirement.

| Candidate (task's lettering) | Semantic meaning | Source measurability | Retry sensitivity | Routing sensitivity | Cohort dependency | Denominator-gaming risk | Blind spots |
|---|---|---|---|---|---|---|---|
| A. All command outcomes | Every `command_outcome` event regardless of value (`SUCCESS` + `REJECTED` + `FAILURE`) | `LOCAL_EXISTING_VERIFIED` — directly the total count across the one counter | High — every retry that reaches `execute()` far enough to emit telemetry adds to this denominator (§16) | None — includes commands regardless of routing outcome, since a `not_routed_to_target`/`not_staff` rejection still emits a `command_outcome` event | Low direct dependency, but composition (how many staff vs. non-staff attempts) shifts the mix | A high volume of trivially-rejected non-staff/malformed attempts could dilute the ratio, masking a smaller number of *staff-cohort* rejections that matter more | **Excludes the §3.4 telemetry-invisible `ValidationException` path entirely** — any invocation with a null/blank `userId`/`reason` is invisible to this denominator, regardless of how it is defined |
| B. All attempted commands | Every invocation of `execute()`, including the §3.4 validation-guard path that emits no telemetry at all | `LOCAL_ABSENT_VERIFIED` — no counter or log captures this population; would require new instrumentation at the very top of `execute()`, before the existing telemetry calls | Same retry exposure as A, plus any retries that fail validation before telemetry | Same as A | Same as A | Same as A | Closes A's specific blind spot, but requires code that does not exist today — not measurable with the current instrumentation |
| C. Target-routed command attempts | Only attempts where `routing == TARGET_TEST` (i.e., excludes `not_routed_to_target`/`not_staff` rejections from the denominator entirely) | `LOCAL_DERIVABLE` — requires correlating `route_decision{route=target_test}` with the corresponding `command_outcome` event, which the existing counters do not link by any shared key (§11, §15) | Same retry exposure as A | By construction, excludes routing-rejected attempts — changes what "rejection rate" measures to "rejection rate **among already-admitted** commands" | Implicitly narrows to whoever was actually routed to the target, which in turn depends on cohort resolution (§18) | Narrower population could be easier to keep artificially clean by restricting who is ever routed at all | Cannot currently be computed without a correlation this repository's telemetry does not perform (§11) |
| D. Admitted staff command attempts | Only attempts where `membership == STAFF` (regardless of routing outcome) | `LOCAL_DERIVABLE` — requires correlating `cohort_decision{membership=staff}` with `command_outcome`, again no shared key exists today | Same retry exposure as A | Distinguishes "staff but not routed" from "non-staff", unlike A/C | Directly tied to whatever cohort Item 6 eventually approves and whatever staff-identity mechanism resolves membership | A narrowly-approved cohort with very low volume could make this denominator collapse toward the Item-4 near-zero-volume risk (§21) | Same correlation gap as C |
| E. Equivalent independently reviewable population | Open by definition — any population definition whose membership an independent reviewer can reconstruct from the same raw telemetry/DB records | Depends entirely on the specific definition proposed | Depends | Depends | Depends | Depends | Would need its own specification before being comparable to A–D |

**No candidate is marked selected.**

```
DENOMINATOR_SELECTION: UNRESOLVED
```

---

## 7. Symbolic rejection-rate model

**Symbolic variables only — no numeric value anywhere below.**

```
R_rejection = N_rejected / N_denominator          -- PROPOSED_METHODOLOGY
                                                      (formula SHAPE only;
                                                       neither operand is
                                                       fixed, §5, §6)

R_reason[r] = N_rejected_reason[r] / N_denominator -- PROPOSED_METHODOLOGY

R_command[c] = N_rejected_command[c] / N_denominator -- PROPOSED_METHODOLOGY
```

**Classification of every formula above:**

```
CANONICAL:            none — canonical text names no formula, only the
                       word "rate" and "rejection-reason taxonomy" (§1)
LOCAL_DERIVATION:      the enumerability of N_rejected / N_rejected_reason[r]
                       / N_rejected_command[c] from existing telemetry
                       (§5) — the SHAPE of a numerator is locally derivable;
                       the CHOICE of denominator is not (§6)
PROPOSED_METHODOLOGY:  every ratio formula itself (R_rejection, R_reason[r],
                       R_command[c]), since it combines an undetermined
                       numerator scope with an undetermined denominator
```

`R_failure` and `R_success` (Item 3's and the general composition domain,
respectively) are **not** redefined here — this document scopes its
formulas to rejection only, consistent with §4's hard separation.

---

## 8. Aggregate vs. category-scoped model

**No scope below is selected.** Analyzed only where source telemetry
supports measurement (§2, §3, §11):

| Scope | Measurable with existing telemetry? | Basis |
|---|---|---|
| `GLOBAL_REJECTION_RATE` | Yes | A single ratio over all `command_outcome{outcome=rejected}` events against whichever denominator (§6) is eventually chosen. |
| `PER_REASON_REJECTION_RATE` | Yes | The `reason` attribute is already emitted per event (§3.1) — five `REJECTED`-class tokens are already distinguishable without new code. |
| `PER_COMMAND_REJECTION_RATE` | Yes | The `command` attribute is already emitted per event — but only two values (`suspend`, `reactivate`) are reachable in practice (§2), so this scope has limited practical granularity today. |
| `PER_ROUTE_REJECTION_RATE` | Only via cross-counter correlation (§6 candidate C, §11) | `route_decision` and `command_outcome` are separate counters with no shared correlation key. |
| `PER_COHORT_REJECTION_RATE` | Only via cross-counter correlation (§6 candidate D, §11), and only once Item 6 resolves what "cohort" means concretely | Same correlation gap, plus a dependency on unresolved Item 6. |

**No scope above is selected.** A future decision could combine more than
one (e.g., a global bound plus per-reason visibility), which this document
does not foreclose or presuppose.

---

## 9. Expected vs. unexpected rejection

**Freshly determined this round: source does not define this distinction
anywhere** (§3.5). Any use of the terms below is:

```
EXPECTED_REJECTION:   PROPOSED_ANALYTICAL_CLASSIFICATION
UNEXPECTED_REJECTION: PROPOSED_ANALYTICAL_CLASSIFICATION
```

**Reasoned examples (illustrative only — not a governance decision, and no
source token is relabeled canonically):**

- A `"not_staff"` rejection for a genuinely non-staff identity, or a
  `"not_routed_to_target"` rejection while the canary mode is intentionally
  `OFF`, are plausible candidates for an `EXPECTED_REJECTION` classification
  under a **future** proposal — they are the system behaving exactly as its
  own fail-closed design intends (§10, §13).
- An `"illegal_transition"` rejection could be expected (an operator issued
  a command against a standing it does not apply to) or could itself be a
  symptom of a **staff cohort member** repeatedly attempting an invalid
  operation — the same reason token cannot distinguish these two
  interpretations without additional context this document does not
  invent.
- A `"mutation_failed"` outcome is `FAILURE`, not `REJECTED` (§4), and is
  therefore out of Item 2's scope regardless of expected/unexpected framing
  — recorded here only to note that conflating it into a rejection-expected
  analysis would itself be an error this document explicitly avoids.

**No source rejection reason is canonically pre-labeled as expected or
unexpected anywhere in this document.** Any such labeling remains a future
governance decision's own responsibility, informed by real observed
frequencies this preparation round is not authorized to collect (§22).

---

## 10. Fail-closed rejections

**Methodology only.** The five `REJECTED`-class reasons (§3.1) each
correspond to the class's own documented fail-closed design (verified fresh
this round against the class-level Javadoc): "mode OFF, non-staff,
indeterminate identity, a cohort/routing resolver failure, an unsupported
command, an illegal transition, or any dependency failure before the
mutation all refuse without ever calling the mutation primitive."

**A high rejection rate is not automatically bad:** a rate composed
entirely of `"not_routed_to_target"`/`"not_staff"` rejections could reflect
a correctly functioning system being probed by non-cohort traffic, or a
canary intentionally scoped to admit only a small fraction of requests —
exactly the behavior the fail-closed design exists to produce.

**A low rejection rate is not automatically healthy:** if the rejection
paths are never exercised at all (§13's already-accepted "every category
has fired only in a test, never under realistic load" finding, cited from
`STAGE6_LOCAL_DECISION_EVIDENCE.md` §2, re-confirmed as still current this
round by the fresh source read in §3), a near-zero rejection rate could
mean either "the system is behaving well under representative traffic" or
"the rejection paths were never given an opportunity to fire at all" — the
same ambiguity §4.3's own volume bullet (Item 4) already exists to guard
against (§21).

**No conclusion about what rate is "good" or "bad" is drawn numerically
anywhere in this document.**

---

## 11. Telemetry model

**Freshly reproduced this round, in full, from `Stage6CanaryTelemetry.java`:**

| Counter | Attributes | What it observes |
|---|---|---|
| `account_lifecycle.stage6_canary.route_decision` | `route ∈ {target_test, legacy, deny}` | Routing decisions only |
| `account_lifecycle.stage6_canary.cohort_decision` | `membership ∈ {staff, non_staff, indeterminate}` | Staff-cohort membership resolutions only |
| `account_lifecycle.stage6_canary.command_outcome` | `command ∈ {suspend, reactivate, request_account_deletion, terminate_account}`, `outcome ∈ {success, rejected, failure}`, optional `reason` (one of the six §3.1 tokens) | Command outcomes — the primary source for Item 2 |
| `account_lifecycle.stage6_canary.stop_triggered` | `reason` (one of the four §3.3 tokens) | Operator/monitor stop decisions — a **separate** stream, not command outcomes (§16) |
| `account_lifecycle.stage6_canary.status_divergence` | `reason` (kind of divergence) | Target/legacy standing comparisons |

**Freshly confirmed absent from every counter above** (the class's own
doc comment, re-verified fresh this round): **no `user_id`, no command id,
no trace id, and no retry/idempotency key** is attached to any metric
attribute — every attribute is a member of a small, bounded, low-cardinality
enum, per `PLATFORM_ARCHITECTURE.md` §O11.

```
user_id on metrics:            LOCAL_ABSENT_VERIFIED (by design)
command id on metrics:          LOCAL_ABSENT_VERIFIED
trace id on metrics:            LOCAL_ABSENT_VERIFIED
retry/idempotency key on metrics: LOCAL_ABSENT_VERIFIED
```

**No counter carries a correlation key linking two counters' events from
the same logical `execute()` call to each other** — `cohortDecision(...)`,
`routeDecision(...)`, and `commandOutcome(...)` are three separate calls
within the same method invocation (§3.1), but nothing in their emitted data
proves, after the fact, that any two specific events came from the same
call rather than two different concurrent calls. This is a source-grounded
limitation, not an inferred one — re-confirmed by reading the full method
body this round (§3).

---

## 12. Subject attribution limitation

**Freshly re-verified this round, not merely carried forward:**

```
SUBJECT_OUTCOME_JOINABILITY: NO_SINGLE_SOURCE_AND_NO_SAFE_JOIN  (preserved)
```

- The five OTel counters (§11) carry no subject identity by design.
- `account_lifecycle.account_standing_transition` (re-confirmed fresh this
  round: both `INSERT` statements in `V004__account_lifecycle_mutation_boundary.sql`
  live exclusively inside `bootstrap_active_standing` and
  `apply_standing_transition` — the two **success-path** primitives) is the
  only durable, subject-attributed (`user_id`-bearing) record — and it is
  populated **only on `SUCCESS`**, never on `REJECTED` or `FAILURE`.
- **Effect on per-user rejection rate:** not locally computable — there is
  no record anywhere in this repository that attaches a `user_id` to a
  `REJECTED` or `FAILURE` outcome. A future per-user rejection rate would
  require new instrumentation (e.g., a bounded per-subject rejection log
  distinct from the aggregate OTel counters), which this document does not
  propose building.
- **Effect on concentration analysis:** the same concentration risk already
  identified for Item 4 (`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`
  §6) applies identically to rejections — `MAX_subject_share` cannot be
  computed for the rejected/failed subset today.
- **Effect on staff-level rejection analysis:** a future "which staff
  members are being rejected, and how often" question cannot be answered
  from current telemetry — only aggregate, cohort-membership-class-scoped
  (`staff`/`non_staff`/`indeterminate`) counts are possible, never
  per-individual.

**No attribution is invented, approximated, or assumed anywhere in this
document to work around this limitation.**

---

## 13. Retry / duplicate model

**Analyzed, none deduplicated by this document.**

| Scenario | Locally deduplicable today? | Basis |
|---|---|---|
| Repeated `"not_staff"` attempts (the same identity retried, or genuinely repeated legacy/non-staff traffic) | No | No correlation key exists to distinguish "the same caller retried" from "two different callers, coincidentally both non-staff" (§11) |
| Repeated `"illegal_transition"` attempts | No | Same limitation — `command_outcome` alone cannot distinguish a retry from an independent new attempt by a different (or the same) subject |
| Stale-version retries (a `"mutation_failed"`/`FAILURE` outcome from a CAS race, §3.2, followed by a caller retrying) | Partially — the underlying DB primitive's own CAS semantics (`apply_standing_transition`'s `p_expected_version`, re-confirmed in the writer-fencing preparation) guarantee that a *successful* retry after a stale-version failure produces exactly one durable transition row, not a duplicate — but the **rejection/failure telemetry count itself** still records one `FAILURE` event per attempt, retried or not | `V004__account_lifecycle_mutation_boundary.sql`, re-confirmed this round |
| Operator retries (a human re-issuing the same command believing it did not take effect) | No | Indistinguishable from a client retry at the telemetry level — no operator/session identifier is attached to any counter (§11) |
| Client retries (automated retry-on-timeout logic in a future real UI/tool) | No | Same limitation |
| Repeated identical command attempts in general | No | The closed vocabulary (`command`, `outcome`, `reason`) is identical whether an attempt is a first try or the tenth retry of the same logical operation |

**Proposed posture (not automated behavior):** a future rejection-rate
evaluation should not silently treat every `command_outcome{outcome=rejected}`
increment as an independent observation — the same
`raw operations` vs. `meaningful independent observations` distinction
already prepared for Item 4
(`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §7) applies unchanged
here, and is not re-derived, only cross-referenced.

---

## 14. Routing denominator effect

**No decision is made. Documented for a future denominator choice (§6).**

- `RoutingDecision.TARGET_TEST` — eligible for the local Stage-6 target
  path.
- `RoutingDecision.LEGACY` — not eligible; belongs on the legacy path.
- `RoutingDecision.DENY` — the routing decision itself could not be made
  safely (an ambiguous input or unknown mode caused `resolveRoutingFailClosed`
  to fall back to `DENY`, re-confirmed fresh this round at
  `Stage6AccountCommandService.java` lines 136–143).

**Should `LEGACY`/`DENY`-routed commands belong in a future rejection
denominator?** Not decided. Arguments exist on both sides, recorded neutrally:

- *For inclusion* (denominator candidates A/B, §6): every attempt that
  reached `execute()` is real system load, and excluding routed-away
  attempts could understate how often the canary boundary itself is being
  probed.
- *For exclusion* (denominator candidates C, §6): a rejection rate meant to
  detect problems in the **target** command path specifically may be
  diluted or rendered meaningless by including attempts that were never
  eligible to reach that path at all.

**A structural fact, not a recommendation:** `DENY` and `LEGACY` are
**collapsed into the same `command_outcome.reason` value** at the
individual-event level (§3.1 — the ternary at line 92 depends only on
`membership`, not on which of `LEGACY`/`DENY` `routing` actually was) — a
future analysis wanting to distinguish "genuinely not-a-staff-cohort-member
traffic" (`LEGACY`) from "the routing decision itself failed closed"
(`DENY`) must read the separate `route_decision` counter, not
`command_outcome` alone.

---

## 15. Staff cohort effect

```
Policy Item 6: NEEDS_APPROVAL_AUTHORITY (preserved, unchanged)
REAL_STAFF_ROSTER: NOT_CREATED (preserved, unchanged)
```

**How an eventual approved cohort would affect Item 2's methodology:**

- **Eligible denominator:** denominator candidates D and (for the
  target-routed subset) C (§6) are both scoped, directly or indirectly, to
  whoever the approved cohort turns out to be — an unresolved Item 6 means
  neither candidate has a concrete population yet, only a shape.
- **`NOT_STAFF` (i.e., `"not_staff"` reason, §3.1) rejections:** these
  occur regardless of which cohort is eventually approved — a wider cohort
  reduces how often genuinely eligible staff are refused for this reason,
  and correspondingly changes the *mix* of reasons within `N_rejected_total`,
  without this document proposing any numeric relationship.
- **`INDETERMINATE` (folded into `"not_staff"`, §3.2) rejections:**
  depend entirely on the reliability of whatever staff-identity mechanism
  Item 6/the staff-identity preparation eventually selects — an unreliable
  mechanism would inflate this sub-population independent of true cohort
  membership, a risk already noted structurally in
  `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`, not re-derived here.
- **Cohort-scoped metrics (`PER_COHORT_REJECTION_RATE`, §8):** cannot exist
  as a concrete scope until Item 6 defines what "cohort" denotes
  operationally, beyond the existing `STAFF`/`NON_STAFF`/`INDETERMINATE`
  three-value abstraction.

**No cohort size, member identity, or organizational detail is assumed,
proposed, or invented anywhere in this document.**

---

## 16. Stop-trigger effect

**Freshly determined this round (§3.2, §3.3): `stop_triggered` is a
SEPARATE counter from `command_outcome`, and is never invoked by
`Stage6AccountCommandService` or any other `main/java` source file — only
by test code exercising a specification of a future monitor's expected
behavior.**

**Is a `STOP_TRIGGERED` event a command rejection, a separate stop metric,
or potentially represented in both streams?**

```
Today, in the actual source:  a separate stop metric ONLY.
                               No command_outcome REJECTED event is ever
                               accompanied by an automatic stop_triggered
                               emission, because nothing in
                               Stage6AccountCommandService calls
                               stopTriggered(...) at all.
```

**Double-counting risk analysis (forward-looking, since no such linkage
exists today):** if a future monitor is built that (a) observes a pattern
of `command_outcome{outcome=rejected, reason=not_staff}` events and (b)
independently emits a `stop_triggered{reason=non_staff_target_attempt_observed}`
event once some pattern is detected, a naive future rejection-rate
computation that summed **both** streams together would double-count the
same underlying attempts once as ordinary rejections and again as a stop
signal. This is `PROPOSED_METHODOLOGY` risk analysis for a monitor that
does not exist yet, not a description of a defect in current code — no
such monitor is built, wired, or proposed for construction by this
document.

**Proposed posture, not current behavior:** a future rejection-rate formula
(§7) should draw its numerator exclusively from `command_outcome`, and
treat `stop_triggered` as an operationally distinct signal (closer to Item
1's interruption model,
`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md` §6, than to a
rejection-rate input) — never summed into the same ratio without an
explicit, separately-justified design decision this document does not make.

---

## 17. Clean-window relationship

```
Policy Item 1: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS: OPEN — Low (preserved, unchanged)
```

**Why a clean window cannot ignore rejection evidence:** §4.3's own bullet
list requires "the rejection rate stays within the approved bound (item 2)"
to hold **simultaneously** with every other zero-tolerance/bounded-rate
condition, "for the whole observation window" — a window is not "clean"
merely because sufficient time elapsed (Item 1) or sufficient volume
occurred (Item 4); the rejection-rate condition is an independent,
equally-required axis. This document does not select Item 1's duration and
does not reinterpret Item 1's own already-accepted methodology
(`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`), cited here
only for consistency.

**Direct connection to `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`:** the
finding's own name concerns exactly this axis — a window whose apparent
"zero unbounded rejection" reading is actually an artifact of near-zero
traffic (Item 4's concern) rather than genuinely low rejection *among
real activity*. Item 2's own denominator-integrity work (§6, §10, §21) is
one of the two structural pieces (alongside Item 4's volume methodology)
this finding's own closure condition depends on — closure itself remains
external, unauthorized, and not claimed by this document.

---

## 18. Volume relationship

```
Policy Item 4: NOT_READY (preserved, unchanged)
No numeric volume threshold is invented anywhere in this document.
```

**Why a rejection rate becomes unstable or misleading with a too-small
denominator:** `R_rejection = N_rejected / N_denominator` (§7) is a ratio
of two small integers when `N_denominator` is small — a single additional
rejection can swing the ratio by a large relative amount, and a ratio
computed from a handful of attempts carries far less evidentiary weight
than the same ratio computed from a large, representative population. This
is the same "why zero/near-zero volume is invalid" structural argument
already established for Item 4
(`STAGE6_LOCAL_DECISION_EVIDENCE.md` §4, re-confirmed in the Item 4
preparation), applied here to the rejection-rate calculation specifically
rather than to the volume bullet in isolation. **No minimum denominator
value is chosen here** — that remains Item 4's own, separately unresolved,
numeric decision.

---

## 19. Policy Item 3 separation

```
Policy Item 3: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
```

**Rejection rate and failure rate remain separate throughout this
document**, even though both are read from the same `Stage6CommandOutcome`
enum and the same `command_outcome` counter (§2, §4):

- `R_rejection` (§7) is computed only from `outcome = REJECTED` events.
- A hypothetical `R_failure` (Item 3's own domain, not defined by this
  document) would be computed only from `outcome = FAILURE` events.
- **No combined threshold, combined ratio, or combined formula is proposed
  anywhere in this document.** §4's hard separation is maintained
  consistently through every symbolic formula in §7, §8, and §21.

---

## 20. Rejection false-confidence risks

Analyzed as methodology risks — **not** claimed as currently occurring,
detected, or mitigated by any code in this repository:

- **Denominator collapse:** a very small `N_denominator` (§6, §18) makes
  `R_rejection` swing wildly on single events.
- **Near-zero traffic:** the same `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`
  risk applies to rejection-rate evaluation specifically, not only to the
  volume bullet in isolation (§17, §18).
- **Retry inflation:** repeated retries of the same logical attempt could
  inflate `N_rejected` without representing new independent evidence (§13).
- **Repeated same rejection reason:** a rejection rate dominated entirely
  by one reason token (e.g., all `"not_staff"`) could look numerically
  "within bound" while never exercising the other four `REJECTED`-class
  paths, leaving those paths' correctness unvalidated by the window.
- **Cohort misclassification:** an unreliable staff-identity mechanism
  (§15) could inflate `INDETERMINATE`-driven `"not_staff"` rejections for
  reasons unrelated to true cohort membership.
- **Routing-denominator mismatch:** choosing a denominator that includes
  or excludes `LEGACY`/`DENY`-routed attempts inconsistently across two
  evaluation periods would make rejection rates incomparable across those
  periods (§14).
- **Success-only testing:** a rejection rate observed only during synthetic
  test drills (never real cohort traffic) must not be conflated with real
  Stage-6 canary evidence — the same caution already recorded for Item 4
  (`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §16), applied here.
- **Rejection-path under-exercise:** a low observed rate could mean the
  rejection paths were simply never triggered, not that the system is
  healthy under representative load (§10).
- **Hidden failure misclassified as rejection:** because both categories
  share the same `Stage6CommandOutcome` enum and, in the case of
  stale-version CAS races, could plausibly be miscategorized by a **future**
  analyst unfamiliar with §3.2's correction, a failure could be
  mis-attributed to Item 2's rejection-rate work rather than Item 3's — the
  hard separation in §4 exists specifically to prevent this.
- **Stop-trigger double counting:** analyzed in full in §16 — a risk only
  for a future monitor, not current code.
- **Aggregate masking of one severe category:** a `GLOBAL_REJECTION_RATE`
  (§8) could stay "within bound" in aggregate while one specific reason
  (e.g., `"illegal_transition"`, potentially indicating a client-side logic
  defect) spikes — only a `PER_REASON_REJECTION_RATE` view would surface
  this, and no scope is selected here (§8).
- **Anonymous metrics preventing concentration analysis:** the §11/§12
  subject-attribution limitation means no future analysis can detect
  whether a rejection-rate reading is being driven by one identity's
  repeated attempts vs. many distinct identities each rejected once —
  directly analogous to Item 4's concentration risk, applied to rejections
  rather than raw volume.

**No mitigation value (a specific bound, exclusion rule, or tolerance) is
selected for any risk above.**

---

## 21. Fail-closed policy evaluation

**`PROPOSED_METHODOLOGY` — not a claim about current automated behavior,
since no automated Item 2/§4.3 rejection-rate evaluator exists in this
repository today.**

If future evidence presents any of the following, the process must **not**
claim Item 2 (or the broader §4.3 "canary clean" determination) is
satisfied for the affected window:

| Condition | Required posture |
|---|---|
| `UNKNOWN_DENOMINATOR` | Do not compute or report a rate without an explicit, disclosed denominator definition (§6). |
| `CONFLICTING_COUNTS` | Do not resolve by picking whichever count makes the rate look more favorable; disclose the conflict. |
| `UNMAPPED_REJECTION_REASON` | Do not treat a reason token outside the closed six-value §3.1 vocabulary as benign; treat as an `UNEXPECTED_REJECTION`-class signal requiring review (§9). |
| `UNKNOWN_ROUTING_POPULATION` | Do not assume a denominator candidate that depends on routing correlation (§6 candidate C, §14) is available if the correlation itself cannot be reconstructed. |
| `UNKNOWN_COHORT_MEMBERSHIP` | Do not compute a cohort-scoped rate (§8, §15) if cohort membership for the relevant identities cannot be confirmed. |
| `UNRESOLVED_RETRY_DUPLICATION` | Do not treat an unresolvable retry-vs-independent-attempt ambiguity (§13) as either fully independent evidence or fully discardable noise; disclose the ambiguity. |
| `MISSING_TELEMETRY` | Do not assume a gap in telemetry (including the §3.4 validation-guard blind spot) means "no rejections occurred" during that gap. |
| `UNVERIFIED_OUTCOME_MAPPING` | Do not assume a `FAILURE`-classified event should count toward Item 2's rejection rate, or vice versa, without re-confirming the current source mapping (§4) — this document's own §3.2 correction exists precisely because a stale assumption here would silently corrupt the rate. |

This mirrors the same "ambiguous ≠ success" discipline already canonical
for §M35/§DP17 and the accepted `EV-H` STOP condition, and the equivalent
postures already prepared for Items 1 and 4 — applied here to rejection
evidence specifically.

---

## 22. Future external evidence

**All values below are `NOT_COLLECTED`. External evidence collection
remains `NOT_AUTHORIZED`.**

```
observation_window_reference:   NOT_COLLECTED
numerator_definition:           NOT_COLLECTED (shape prepared, §5; not chosen)
denominator_definition:         NOT_COLLECTED (candidates prepared, §6; not chosen)
total_outcomes:                 NOT_COLLECTED
rejected_outcomes:               NOT_COLLECTED
rejection_by_reason:             NOT_COLLECTED
rejection_by_command:            NOT_COLLECTED
rejection_by_route:              NOT_COLLECTED
cohort_reference:                NOT_COLLECTED
retry_ambiguity:                 NOT_COLLECTED
telemetry_completeness:          NOT_COLLECTED
evidence_source:                 NOT_COLLECTED
reviewer:                        NOT_COLLECTED
evidence_timestamp:              NOT_COLLECTED

EXTERNAL EVIDENCE COLLECTION: NOT_AUTHORIZED
```

---

## 23. Threshold selection options

**Conceptual models only. No option is selected, ranked, or given a
numeric/percentage value.**

| Option | Conceptual shape |
|---|---|
| A. Single global maximum rejection ratio | One `R_rejection` bound applied across all reasons/commands/routes, using whichever denominator (§6) is eventually chosen. |
| B. Global ratio plus per-reason constraints | Option A's global bound, plus additional per-reason `R_reason[r]` bounds (§7, §8) so no single reason can dominate even within an overall-acceptable aggregate. |
| C. Per-command rejection bounds | Separate bounds for `suspend` vs. `reactivate` (§8) — of limited practical value while only two commands are reachable, but recorded as a shape a future multi-command Stage-6 design could use. |
| D. Cohort/routing-scoped model | Bounds computed only over a specific denominator candidate (§6 C or D) — e.g., a bound scoped to target-routed staff attempts only, deliberately excluding `LEGACY`/`DENY` traffic. |
| E. Equivalent independently-reviewable model | Open by definition — any model whose rate computation an independent reviewer can reproduce from the same raw telemetry and DB records. |

**No option above is marked selected.** A future decision could combine
elements of more than one (e.g., A+B), which this document does not
foreclose or presuppose. **No percentage, ratio, or count value is attached
to any option.**

---

## 24. Decision record template

**Blank template. All fields `NOT YET AVAILABLE`. No decision is made by
populating this section.**

```
policy_item:                     2 — Maximum rejection threshold
numerator_definition:            NOT YET AVAILABLE
denominator_definition:          NOT YET AVAILABLE
scope_model:                     NOT YET AVAILABLE
maximum_rejection_threshold:     NOT YET AVAILABLE
reason_specific_constraints:     NOT YET AVAILABLE
command_specific_constraints:    NOT YET AVAILABLE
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

## 25. Readiness reassessment criteria

**Readiness is NOT changed by this document.** Prepared only as conditions
that would later justify reevaluating Item 2 (currently
`NEEDS_EXTERNAL_EVIDENCE`):

- Rejection taxonomy is reproduced and independently verifiable (this
  document's §2–§3 claim to satisfy this, subject to independent audit —
  this document does not certify itself).
- Denominator semantics are formally decided by an authorized process (§6
  remains `UNRESOLVED`).
- Telemetry completeness is understood, including the §3.4 validation-guard
  blind spot and the §11 correlation-key absence.
- Retry-ambiguity treatment is decided (§13, §16).
- Cohort dependencies are understood, and Item 6 has progressed beyond
  `NEEDS_APPROVAL_AUTHORITY` to the extent Item 2's chosen denominator (if
  cohort-scoped) requires.
- The Stage5/Stage6 dual-evidence-input ambiguity noted in §1 is resolved
  by a future decision-maker (i.e., whether Stage-5's shadow-ingestion
  taxonomy is meant to inform Item 2's population or only its methodology).
- Approval authority is established for this decision class (currently
  `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, §27).
- Actual external/live evidence is available (§22's field shape exists;
  its population remains external and unauthorized).
- No unresolved local methodology blocker remains.

**None of the above is claimed satisfied by this document.**

---

## 26. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `de87e737fffbf36fbc8077a95dcd1f62ba4b64a5`):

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

## 27. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Rejection-methodology preparation is a
technical specification exercise; it does not mutate approval-authority
governance in any way. **No threshold selection can occur merely because
methodology exists** — the methodology in this document narrows the
*shape* of a future decision; it does not make that decision.

---

## 28. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
REAL_STAFF_ROSTER: NOT_CREATED
```

Unchanged by this document. §15's discussion of cohort effects references
the existing three-value `StaffMembershipDecision` enum as a **structural**
fact about what current telemetry can distinguish — it does not select,
propose, or bias toward any staff-identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole document
addressing that separate open item).

---

## 29. Policy 7 / EV-H boundary

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
WRITER_SWITCH: NONE
```

Unchanged by this document. This document does not reference, reinterpret,
or depend on the writer-fencing mechanism preparation
(`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` is not modified) — a
rejection-rate methodology is orthogonal to which mechanism eventually
fences the legacy writer.

---

## 30. Low ledger

Preserved exactly, unchanged by this document:

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low (directly related to this
  document's subject via §17/§18, but **not** closed by it)

**CLOSED (unchanged, remain closed):**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

---

## 31. Safe local actions (what this document does)

- Canonical definition extraction (§1).
- Fresh source-defined outcome and rejection-reason reproduction, with
  explicit corrections to the supplied prior list (§2, §3).
- Rejection-vs-failure hard separation (§4).
- Numerator and denominator candidate comparison, none selected (§5, §6).
- Symbolic rejection-rate formulas, no numbers (§7).
- Aggregate/category-scope comparison (§8).
- Expected/unexpected classification, marked proposed (§9).
- Fail-closed rejection methodology (§10).
- Telemetry model reproduction (§11).
- Subject-attribution limitation, re-verified (§12).
- Retry/duplicate analysis (§13).
- Routing and cohort denominator-effect analysis (§14, §15).
- Stop-trigger effect and double-counting analysis (§16).
- Clean-window and volume relationship analysis, no values (§17, §18).
- Policy Item 3 separation, maintained throughout (§4, §19).
- False-confidence risk analysis (§20).
- Fail-closed posture proposal (§21).
- Future-evidence field specification, nothing collected (§22).
- Threshold-option enumeration, none selected (§23).
- Blank decision-record template (§24).
- Readiness-reassessment criteria preparation, not applied (§25).

---

## 32. Prohibited actions (explicitly NOT done by this document)

- No numeric rejection threshold.
- No percentage.
- No ratio bound.
- No reason-specific threshold.
- No command-specific threshold.
- No denominator minimum.
- No sample-size minimum.
- No policy approval.
- No policy resolution.
- No readiness mutation.
- No Item 1 duration.
- No Item 3 failure threshold.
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
- No collapsing of rejection into failure.
- No Policy Item 9 or 10 creation.

---

## 33. Validation performed this round

- Fresh read of `DEFERRED_EXTERNAL_GATES.md` §4.3, §5 (rows 1–8);
  `MIGRATION_ROADMAP.md` §M8/§M34; `PLATFORM_ARCHITECTURE.md` §O11; and all
  10 `STAGE6_*` observability documents named in the task, including the
  Item 1, Item 4, and writer-fencing preparations.
- Fresh, full read of `Stage6CommandOutcome.java`,
  `Stage6AccountCommandService.java` (entire class, all 145 lines),
  `StaffMembershipDecision.java`, `RoutingDecision.java`,
  `Stage6CanaryTelemetry.java`.
- Fresh, targeted read of `StaleAccountStandingVersionException.java`,
  `PlatformException.java` (confirmed the exception hierarchy feeding the
  `FAILURE`/`"mutation_failed"` classification), and
  `PostgresAccountStandingRepository.java` (confirmed the throw site).
- Repository-wide search this round for every call site of
  `Stage6CanaryTelemetry.stopTriggered(...)` — confirmed zero call sites in
  `main/java`, exactly four in test code.
- Repository-wide search this round for the `account_standing_transition`
  `INSERT` statements — re-confirmed both live exclusively inside the two
  success-path `SECURITY DEFINER` primitives.
- Located and classified `Stage5FailClosedValidationIT.java` by package
  path, confirming it belongs to a different bounded-context concern
  (shadow ingestion) than `Stage6FailClosedIT`.
- No test suite was executed in this round (documentation-only
  preparation).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 34. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md`).
No other file in the repository is modified by this round.

---

## 35. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete.

---

## 36. Governance (unchanged by this document)

```
Accepted lineage head:         de87e737fffbf36fbc8077a95dcd1f62ba4b64a5
Accepted dossier head:         85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY2_READINESS:             NEEDS_EXTERNAL_EVIDENCE
POLICY2_DECISION:              NOT MADE
POLICY2_APPROVED:              NO
POLICY2_RESOLVED:              NO
NUMERIC_REJECTION_THRESHOLD_SELECTED: NO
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

## 37. Next step (not performed here)

If this methodology package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a) a
decision resolving the numerator/denominator ambiguity (§5, §6) and the
Stage5/Stage6 dual-evidence-input question (§1); (b) a decision on retry
normalization (§13) and cross-counter correlation (§11), including whether
new instrumentation should be built to close the §3.4 validation-guard
blind spot; (c) a decision selecting among (or combining) the
threshold-selection options in §23, still without this document's
involvement; (d) only after Items 1, 3, 4, and 6 are separately resolved
(or explicitly sequenced independently of Item 2) and
`APPROVAL_AUTHORITY_ESTABLISHED` becomes true, populating the
decision-record template (§24) for the first time.

---

## 38. Verdict

```
READY_FOR_STAGE6_ITEM2_REJECTION_PREP_AUDIT
```
