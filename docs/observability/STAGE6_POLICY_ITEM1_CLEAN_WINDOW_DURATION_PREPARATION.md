# Wave 2 — Stage 6 Policy Item 1 Clean-Window Duration Methodology Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL POLICY METHODOLOGY PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **1 — CLEAN-WINDOW DURATION** |
| **POLICY1_DECISION** | **NOT MADE** |
| **POLICY1_APPROVED** | **NO** |
| **POLICY1_RESOLVED** | **NO** |
| **POLICY1_READINESS** | **NEEDS_EXTERNAL_EVIDENCE** |
| **NUMERIC_DURATION_SELECTED** | **NO** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `00af55c02a07b534cfa4e9e99d3ccd2f4f6870bf` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`,
`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`, or any canonical
architecture document. No source code, migration, config, or test is
modified by this document. **No numeric value of any kind — duration,
hours, minutes, days, percentage, percentile, or SLA — is assigned
anywhere below.** Every quantity is a symbolic variable name only.

---

## 0. Purpose

Answer only: *"What methodology, symbolic temporal model, window-boundary
semantics, interruption/reset model, evidence requirements, and future
decision criteria would Policy Item 1 need before an authorized governance
process could evaluate it?"*

This document does **not** answer *"what is the clean-window duration?"* —
`POLICY1_DECISION` remains `NOT MADE` throughout, exactly as it enters this
round.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE,
SPECIFY, MODEL, DOCUMENT, DERIVE, PACKAGE_FOR_REVIEW. **Forbidden verbs,
never used to mean an actual outcome below:** SELECT, APPROVE, RESOLVE,
AUTHORIZE, CERTIFY, FINALIZE, CHOOSE_NUMERIC_DURATION,
COLLECT_LIVE_EVIDENCE, RUN_PRODUCTION_CANARY, CHANGE_READINESS.

---

## 1. Policy Item 1 canonical definition

Reproduced fresh this round from `DEFERRED_EXTERNAL_GATES.md` §4.3, §5 row
1, and `MIGRATION_ROADMAP.md` §M34/§M8 (not restated from memory of prior
sessions):

```
POLICY1_CANONICAL_DEFINITION:

"Clean-window duration" (DEFERRED_EXTERNAL_GATES.md §5, row 1): §M34's
exit gate ("a sustained clean window") is meaningless without a bound —
too short risks a false-clean read, too long delays every later wave with
no safety benefit. Evidence that should inform it: comparable Wave-0/
Wave-1 shadow-comparison windows once they exist; real observed traffic
volume at the target environment. Must be decided before any live Stage-6
canary observation window (§4.2/§4.3) begins. Canonical Approval Owner:
APPROVAL_OWNER_NOT_CANONICALLY_DEFINED.
```

| Fact | Classification | Evidence |
|---|---|---|
| Item 1 is the numeric bound for the "observation window" over which the Stage-6 "canary clean" exit gate (§4.3) is evaluated — it does not, by itself, define what "clean" means; it defines how long the §4.3 bullet set must hold. | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3 ("a canary window is 'clean' only if **all** of the following hold simultaneously, **for the whole observation window**"), read fresh this round |
| §4.3's bullet set — reproduced exactly, fresh this round — is: zero cross-user isolation violations; zero non-staff target-routing events; zero illegal lifecycle transitions accepted; zero detected privilege drift on the runtime role; zero unresolved target/legacy standing divergence; failure rate within the approved bound (item 3); rejection rate within the approved bound (item 2); backlog/lag within the approved bound if applicable (item 5); sufficient command/event volume actually observed (item 4). | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §4.3, read fresh this round |
| "Every bullet above is a REQUIRED condition; none may be waived to declare 'canary clean.' The numeric bound for each threshold-bearing bullet is a Policy Decision Register item (§5) and must be resolved before the window is observed, not inferred afterward from whatever the window happened to produce." | `LOCAL_EXISTING_VERIFIED` | Same section, verbatim |
| The exit gate's numeric thresholds, including Item 1's own duration, are explicitly **not** defined canonically: "exact numeric thresholds are migration-runbook decisions" (§M34, reproduced by §4.3). | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M34, cross-referenced in `DEFERRED_EXTERNAL_GATES.md` §4.3 |
| The general (non-Stage-6-specific) migration checklist (§M34) separately lists "Shadow comparison window completed | a sustained clean window (duration = runbook decision)" as one line item among many for **any** context's cutover readiness. | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M34 checklist, read fresh this round |
| **This general §M34 checklist line is not the same evidence item as Policy Item 1.** Item 1 (per §4.3's own heading, "STAGE-6 OPERATIONAL EXIT EVIDENCE") is scoped specifically to the Account Lifecycle Stage-6 staff-only canary's post-entry exit gate — a narrower, later-lifecycle-stage concept than the general pre-cutover "Shadow comparison window" every context's `SHADOWING → READY_FOR_CUTOVER` transition requires. Both share the phrase "sustained clean window," but §4.3 explicitly frames itself as evaluated "from §4.2's live data," which for Account Lifecycle exists only for the staff-cohort canary, not a generic shadow-comparison dataset. | `LOCAL_DERIVED_COMPLETE` | Cross-read of `MIGRATION_ROADMAP.md` §M8/§M34 and `DEFERRED_EXTERNAL_GATES.md` §4/§4.3 this round — not stated as a single sentence anywhere, but unambiguous from the two sections' own scope statements |
| `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` is recorded as **Low**: "Directly addressed (not closed) by §4.3's clean-window structure and Policy Decision Register item 4 (minimum meaningful volume) — remains Low until real operational evidence proves the structure is sufficient in practice." | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §2 open-findings table, read fresh this round |

### 1.1 What duration is intended to demonstrate

The canonical text's own stated rationale (§5 row 1) is explicit: a bound
exists "too short risks a false-clean read, too long delays every later
wave with no safety benefit." Duration exists to give confidence that the
§4.3 zero-tolerance and bounded-rate conditions were observed for long
enough to trust a "nothing bad happened" read — **not** to itself guarantee
sufficient activity occurred (that is Item 4's separate, complementary
concern, §11 below).

### 1.2 Which conditions must remain acceptable throughout the window

All nine §4.3 bullets, without exception, "for the whole observation
window" (§4.3, verbatim, quoted above) — this is a `CANONICAL_REQUIREMENT`,
not an inference. What is **not** canonically specified is the precise
operational meaning of "throughout" (is a single instantaneous violation
sufficient to invalidate the whole window, does the window pause, does it
reset) — that operational meaning is `PROPOSED_SPECIFICATION`, prepared in
§6/§9 below.

### 1.3 Contiguity — canonical vs. derived

Canonical text uses the word "sustained" (§M34) and requires the bullet set
to hold "simultaneously, for the whole observation window" (§4.3). This
supports contiguity as the natural reading, but no canonical sentence
anywhere uses the word "contiguous" or explicitly defines what happens to
elapsed time across an interruption. Contiguity is therefore treated in
this document as `LOCAL_DERIVED_COMPLETE` (a well-supported reading of
"sustained... simultaneously... the whole observation window"), while the
specific **mechanics** of interruption/reset are `PROPOSED_SPECIFICATION`
(§6, §9).

---

## 2. Current local temporal capability

Fresh inspection this round of `Stage6CanaryTelemetry.java`,
`V003__provision_account_lifecycle.sql`, `V004__account_lifecycle_mutation_boundary.sql`,
`Stage6AccountCommandService.java`, `Stage6StopConditionTest.java`, and a
repository-wide search for a `Clock`/fake-clock abstraction in
`services/spring-platform`.

| Locally observable timing/sequence fact | Classification | Evidence |
|---|---|---|
| `account_lifecycle.account_standing.created_at` / `.updated_at` and `account_lifecycle.account_standing_transition.occurred_at` are all `TIMESTAMPTZ NOT NULL DEFAULT now()` — the **database server's own clock** is the single authoritative time source for every durable, subject-attributed record. | `LOCAL_EXISTING_VERIFIED` | `V003__provision_account_lifecycle.sql` lines 38–40, 63, read fresh this round |
| The five `Stage6CanaryTelemetry` OTel counters (§ already established in the Item 4 preparation) do not themselves carry an explicit timestamp attribute — timestamping is delegated to whatever the OpenTelemetry SDK/exporter attaches at collection time, which is a property of the **observability pipeline**, not of this repository's own code. | `LOCAL_EXISTING_VERIFIED` (a scope boundary, not an absence) | `Stage6CanaryTelemetry.java`, re-read this round |
| No `java.time.Clock` field, `Clock.systemUTC()` reference, or injectable/fake-clock test utility exists anywhere in `services/spring-platform` for the Stage-6 or Account Lifecycle code paths — confirmed by a repository-wide search this round. | `LOCAL_ABSENT_VERIFIED` | Repository-wide grep this round, zero matches |
| `Stage6StopConditionTest` exercises stop-condition transitions (e.g. a privilege-drift failure "outlives reconciliation," §M35 prep) through direct method calls and state assertions, not through any simulated elapsed-time mechanism — no test in the repository advances a fake clock or asserts a duration. | `LOCAL_EXISTING_VERIFIED` (an absence, characterized precisely) | `Stage6StopConditionTest.java`, re-read this round |
| `Stage6AccountCommandService`'s command path is synchronous and single-transaction (re-confirmed, §M35/Item-4 preparations) — there is no persistent "canary session" or "observation window" object anywhere in the code that could itself record `T_start`/`T_end`. | `LOCAL_ABSENT_VERIFIED` | `Stage6AccountCommandService.java`, re-read this round |
| No canary enable/disable **timestamped** boundary record exists — `LocalCanaryRoutingPolicy`'s mode transitions (`Stage6DisableRecoveryIT`, already-accepted evidence) are asserted by state, not by recorded time of transition. | `LOCAL_ABSENT_VERIFIED` | `LocalCanaryRoutingPolicy.java` / `Stage6DisableRecoveryIT.java`, re-read this round |
| No duration value, calendar unit, or traffic-time constant exists anywhere in the codebase for this decision (re-confirmed by a fresh repository-wide search this round; consistent with the already-accepted finding in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §1). | `LOCAL_EXISTING_VERIFIED` (an absence) | Repository-wide search this round |
| Real elapsed clean-window duration, real observation-window start/end timestamps, real interruption events during a live canary | `EXTERNAL_FACT_REQUIRED` | No Stage-6 canary has ever run against real traffic (`Real Stage-6 production staff canary: NOT_AUTHORIZED`) |

**Consequence for this document:** there is exactly one authoritative,
already-existing local time source that could ground a future window
calculation (`account_standing_transition.occurred_at`, DB-server `now()`),
and no repository code today that aggregates that time source, or any
other, into a "window" concept at all. Every window-boundary and
interruption model below is therefore `PROPOSED_SPECIFICATION` unless
explicitly marked otherwise.

---

## 3. Window start model

**No start condition below is selected as final** — only §4.1's already-
canonical authorization sequence constrains what must be true beforehand.

| Candidate start condition | Classification | Basis |
|---|---|---|
| The §4.1 pre-execution certification gate has reached `CERTIFIED`, **and** a separate governance decision has authorized real Stage-6 entry (steps 4–6 of the §4 authorization sequence) | `CANONICAL_REQUIREMENT` | `DEFERRED_EXTERNAL_GATES.md` §4, steps 1–9, read fresh this round — the observation window (§4.2/§4.3) cannot even begin to be collected before this point |
| The target is admitted for the **approved** staff cohort specifically (not merely deployed non-authoritatively) | `CANONICAL_REQUIREMENT` | §4.1's own scope note: this gate excludes "any live/observed canary-window dataset" and "any real authoritative Stage-6 command outcome" — those only exist once real cohort-scoped admission is live |
| A specific, recorded instant `T_start` is stamped at the moment the first real authoritative Stage-6 command is admitted | `PROPOSED_SPECIFICATION` | No canonical text names a specific triggering event for `T_start`; this is the most literal reading of "before the first real Stage-6 authoritative staff write" (§4.1 scope note) |
| Alternative: `T_start` is stamped at the moment the routing/feature mechanism is switched to admit the approved cohort, even before its first actual command | `PROPOSED_SPECIFICATION` | An alternative reading — "admission possible" vs. "admission exercised" are different instants; canonical text does not disambiguate them |
| All relevant Stage-6 telemetry (the five `Stage6CanaryTelemetry` counters, §2) must be actively wired to a real observability backend **before** `T_start`, not merely capable of being wired | `CANONICAL_REQUIREMENT` (readiness) / `PROPOSED_SPECIFICATION` (as a start-gating condition specifically) | §4.1 category G requires "a deployed observability backend confirmed READY to receive the Stage-6 telemetry signals... readiness, not observed live data" as a **pre-execution** (§4.1) requirement — treating this as literally gating `T_start` (rather than merely a §4.1 precondition already satisfied earlier) is this document's own proposed tightening, not a distinct canonical sentence |
| A separately recorded "observation beginning" event, independent of the first command, marking a human/operator's decision that the window has formally begun | `PROPOSED_SPECIFICATION` | Not required or forbidden by canonical text; recorded here as an option a future decision could adopt for auditability |

---

## 4. Window end model

**No `T_window` value is assigned.** Symbolically:

```
T_end = T_start + T_window        (candidate shape only — not canonical)
```

**Do not equate mere elapsed time with successful clean-window
completion** — this is a hard requirement of this document, not merely a
style choice: §4.3 defines "clean" as **all nine bullets holding
simultaneously for the whole window**, not merely "an interval of the
chosen length has passed since `T_start`." A future evaluation must
therefore treat window-end in two logically separate steps:

1. **Temporal end condition:** `T_elapsed >= T_window` (or an equivalent
   symbolic condition, §14) — a necessary but not sufficient condition.
2. **Substantive end condition:** every §4.3 bullet (isolation, routing,
   transitions, privilege drift, standing divergence, failure rate,
   rejection rate, backlog/lag, volume) is independently confirmed to have
   held throughout `[T_start, T_end]` — the actually sufficient condition,
   governed jointly by Items 2, 3, 4, 5, and this document's own
   interruption model (§6, §9).

**A window that reaches step 1 without step 2 is not "clean" — it has
merely elapsed.** This distinction is the direct methodology-level
safeguard against exactly the `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`
failure mode (§7).

---

## 5. Contiguity model

Canonical text (§M34: "a sustained clean window"; §4.3: "hold
simultaneously, for the whole observation window") supports contiguity as
the intended reading, but does not use the literal word "contiguous" or
define interruption mechanics. Classification:

```
CONTIGUITY_REQUIREMENT: LOCAL_DERIVED_COMPLETE (strongly supported reading)
INTERRUPTION_MECHANICS: PROPOSED_SPECIFICATION (not canonically defined)
```

Analyzed dimensions (none resolved, all prepared as open questions for §6):

- **Uninterrupted evidence sequence:** would require every §4.3-relevant
  signal (the five telemetry counters plus the transition table, §2) to
  have no unaccounted gap across `[T_start, T_end]` — no local mechanism
  currently detects or records such a gap (§15, §18).
- **Interruptions:** any event that stops evidence collection or admission
  entirely for some sub-interval (§6).
- **Canary disable/re-enable:** `LocalCanaryRoutingPolicy`'s existing
  `OFF`/re-enable mechanism (`Stage6DisableRecoveryIT`, already-accepted
  local evidence) is a concrete, already-implemented example of an event
  that plausibly interrupts a window — whether it invalidates, pauses, or
  requires review is `PROPOSED_SPECIFICATION` (§6).
- **Telemetry gaps:** a period during which the observability backend was
  not receiving signals — not locally detectable today (§2, §15).
- **Unknown-state gaps:** a period whose §4.3-bullet status cannot be
  determined at all (distinct from a period known to have violated a
  bullet) — treated under the fail-closed posture (§19), never assumed
  clean.
- **Service restarts:** analyzed separately in §17.
- **Stop-trigger events:** `Stage6CanaryTelemetry.stopTriggered(...)`
  (`LOCAL_EXISTING_VERIFIED`, §2/Item-4 preparation) is the closest existing
  local signal to an "interruption" event — its four known reason tokens
  (`non_staff_target_attempt_observed`, `status_divergence`,
  `privilege_drift`, `unexpected_command_failure`, per the already-accepted
  `STAGE6_LOCAL_DECISION_EVIDENCE.md` §2 finding) each correspond to a §4.3
  zero-tolerance bullet being violated — analyzed in §6.

**No reset duration, grace period, or cooldown value is proposed anywhere
in this section.**

---

## 6. Interruption / reset model

**Taxonomy prepared; no category below is asserted as canonical unless
explicitly marked, and no numeric duration accompanies any category.**

| Event | Proposed category | Basis | Canonical or proposed? |
|---|---|---|---|
| A failure-rate or rejection-rate excursion beyond whatever bound Items 3/2 eventually approve | `INVALIDATE_WINDOW` | §4.3: these are two of the nine REQUIRED, non-waivable bullets — a breach means the window was not "clean" for the period in which it occurred | `PROPOSED_SPECIFICATION` for the *reset mechanics* (does it invalidate only the violating instant, or the whole window to date); `CANONICAL_REQUIREMENT` that *some* invalidating effect must occur, since no bullet "may be waived" (§4.3, verbatim) |
| A `stop_triggered` event fires (any of the four known reason tokens, §5) | `INVALIDATE_WINDOW` (for the corresponding §4.3 bullet) | Each reason token corresponds to a zero-tolerance condition already named in §4.3 (isolation/routing → `non_staff_target_attempt_observed`; divergence → `status_divergence`; privilege drift → `privilege_drift`; failure → `unexpected_command_failure`) | `PROPOSED_SPECIFICATION` — the mapping is this document's own cross-reference; §4.3 does not itself name the `Stage6CanaryTelemetry` counter by name |
| A confirmed status divergence (target/legacy standing mismatch) that is not yet resolved | `INVALIDATE_WINDOW`, with `REQUIRE_REVIEW` as the recovery path | §4.3's own bullet text: "the required live evidence for this bullet is target/legacy standing comparison, conflicting-standing detection, a stop/disable trigger, operator investigation, and clean evidence before resuming" | `CANONICAL_REQUIREMENT` for the review step; the exact window-arithmetic consequence (does resumed-clean evidence start a **new** window or **resume** counting) is `PROPOSED_SPECIFICATION` |
| Canary disable (operator-triggered `OFF`, e.g. via the kill-switch or a stop-condition response) | `PAUSE_WINDOW` or `INVALIDATE_WINDOW`, undecided | No canonical text states which; `Stage6DisableRecoveryIT`'s already-accepted evidence proves the *mechanism* (routing reverts to `LEGACY`, prior mutated standing is preserved unchanged) but says nothing about how a disable should be treated by a *future* window-duration policy | `PROPOSED_SPECIFICATION` |
| A routing change that is not itself a disable (e.g. a configuration adjustment to `CanaryRoutingPolicy` scope) | `REQUIRE_REVIEW` | No local mechanism categorizes this distinctly from a disable today | `PROPOSED_SPECIFICATION` |
| Writer-fence state becoming uncertain (per `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`, `POLICY7_MECHANISM_SELECTION: UNRESOLVED`) | `INVALIDATE_WINDOW` | If the legacy writer's fenced state cannot be confirmed, the §4.3 "one-writer" precondition underlying the entire canary is itself unverified — a window observed under an unverified fence cannot be treated as demonstrating anything about a fenced system | `PROPOSED_SPECIFICATION` — §4.3 does not explicitly name writer-fence state as a tenth bullet, but the M35/§DP17 "ambiguous fencing outcome is NOT treated as success" discipline (already reproduced in the writer-fencing preparation) extends naturally here |
| Telemetry outage (the observability backend stops receiving signals for some interval) | `INVALIDATE_WINDOW` (that interval is unverifiable, not provably clean) | Consistent with the fail-closed posture (§19); no canonical text names this explicitly | `PROPOSED_SPECIFICATION` |
| Missing evidence for a specific §4.3 bullet, distinct from a known violation | `REQUIRE_REVIEW`, tending toward `INVALIDATE_WINDOW` under fail-closed defaults | Same fail-closed reasoning as above | `PROPOSED_SPECIFICATION` |
| Staff cohort change (a member added or removed) mid-window | `REQUIRE_REVIEW` | Item 4's own preparation already notes that `cohort_size(cohort)` and eligibility depend on Item 6's approved cohort — a cohort change mid-window changes the denominator/eligibility basis the window was being evaluated against | `PROPOSED_SPECIFICATION` — cross-referenced from `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §11, not re-derived independently here |
| Process restart / redeploy | Analyzed separately, §17 | — | `PROPOSED_SPECIFICATION` |
| An unknown period whose state cannot be classified into any of the above | `INVALIDATE_WINDOW` under the fail-closed posture (§19) — never silently treated as `NOT_AFFECT_WINDOW` | Direct consequence of §19's proposed posture | `PROPOSED_SPECIFICATION` |
| Ordinary, in-bound telemetry noise already within the (not-yet-approved) Item 2/3 bounds | `NOT_AFFECT_WINDOW` | This is precisely what Items 2/3's approved bounds exist to distinguish from a genuine excursion (§4.3, §9) | `CANONICAL_REQUIREMENT` in structure (bounded rates are explicitly tolerated by §4.3's own bullet wording — "stays within the approved bound"); which specific rate counts as "within bound" is `POLICY_JUDGMENT_REQUIRED` (Items 2/3, unresolved) |

**No reset duration, grace period, or cooldown numeric value is proposed
anywhere in this taxonomy.**

---

## 7. Rejection-blindness safety (HARD CHECK)

```
W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS: OPEN — Low (unchanged by this document)
```

**This document does not close this finding, and does not claim to.** Per
the canonical text itself, closure requires "real operational evidence
[that] proves the structure above is sufficient in practice"
(`DEFERRED_EXTERNAL_GATES.md` §2) — evidence this preparation round is
explicitly not authorized to collect.

**Methodology ensuring elapsed time alone can never hide the finding's
failure modes** (proposed, building on §4's two-step end model):

- **Rejected commands / failures:** the substantive end condition (§4) is
  independent of, and additional to, the temporal end condition — a window
  cannot be declared clean by `T_elapsed >= T_window` alone; Items 2/3's
  bounds and Item 4's volume condition must be separately confirmed to have
  held (§8, §9).
- **Denominator collapse:** if `N_total_commands` (per Item 4's own
  decomposition, `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §5)
  approaches a degenerate value, any rate computed from it (`R_failure`,
  `R_rejection`) becomes statistically meaningless even if nominally
  "within bound" — this is exactly Item 4's own domain, deliberately not
  re-solved here, only acknowledged as a dependency (§11).
- **No traffic / near-zero traffic:** per the already-accepted local
  reasoning (`STAGE6_LOCAL_DECISION_EVIDENCE.md` §4, re-verified in the
  Item 4 preparation), every §4.3 zero-tolerance bullet is **trivially
  satisfied** when volume is near zero, because no opportunity for a
  violation existed — this is precisely why Item 1 (duration) and Item 4
  (volume) must be evaluated **jointly**, never as substitutes for each
  other (§8).
- **Missing rejection telemetry:** if the rejection/failure signal itself
  cannot be confirmed continuous across the window (§15), the window's
  "zero"/"within bound" claims are unverifiable, not merely unproven — the
  fail-closed posture (§19) treats this as disqualifying, not as a benign
  gap.

**No rejection or failure threshold is invented anywhere in this section**
— Items 2 and 3 remain the sole owners of those numeric decisions (§9).

---

## 8. Volume complement

```
CLEAN_WINDOW_VOLUME_RELATION: COMPLEMENTARY (preserved, unchanged)
```

Symbolically, reusing `T_window` and `N_volume` exactly as scoped by the
task and by the accepted Item 4 preparation:

```
T_window alone is insufficient:
    a window can elapse fully (T_elapsed >= T_window) while
    N_volume ~ 0, satisfying every §4.3 zero-tolerance bullet
    vacuously (§7) — this is the exact W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS
    failure mode.

N_volume alone is insufficient:
    a burst of N_volume commands compressed into an arbitrarily short
    interval demonstrates activity but not sustained stability over time
    — the "too short risks a false-clean read" concern §5 row 1 itself
    names, independent of how much volume occurred within that short
    interval.

is_window_clean(window) requires, at minimum:
    is_window_meaningful(cohort, window)          [Item 4, its own formula]
    AND
    duration_condition_met(window, T_window)      [Item 1, this document]
    AND
    every other §4.3 bullet holds throughout       [Items 2, 3, 5, and the
                                                     zero-tolerance bullets]
```

**No value is selected for `T_window` or for Item 4's `minimum_floor`.**
This document does not resolve Item 4, does not reinterpret its canonical
formula (`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §5, cited not
restated), and Item 4 remains `NOT_READY` (§13).

---

## 9. Policy Items 2 / 3 relationship

**Neither Item 2 (rejection threshold) nor Item 3 (failure threshold) is
resolved by this document.** Freshly determined from §4.3's own text this
round:

| Dimension | Relationship to Item 1 |
|---|---|
| Temporal duration (Item 1) | Defines *how long* the observation must run. |
| Rejection admissibility (Item 2) | Defines *what rejection rate, if any, is tolerable* — a separate, sibling §4.3 bullet ("the rejection rate stays within the approved bound"). |
| Failure admissibility (Item 3) | Defines *what failure rate, if any, is tolerable* — a separate, sibling §4.3 bullet ("the failure rate stays within the approved bound"). |

**Would a violation invalidate a clean window?** Per §4.3's own verbatim
text — "Every bullet above is a REQUIRED condition; none may be waived to
declare 'canary clean'" — a rejection-rate or failure-rate excursion beyond
its eventual approved bound is a `CANONICAL_REQUIREMENT` disqualifier for
the window (or the relevant sub-interval, per §6's `INVALIDATE_WINDOW`
category). What is `PROPOSED_SPECIFICATION` is the precise **arithmetic**
consequence for the overall `T_window` accounting (whether the whole window
restarts, or only the violating interval is excluded) — canonical text does
not specify this, and this document does not resolve it (§6).

No rejection percentage, failure percentage, or rate bound is invented
anywhere in this section — those remain Items 2 and 3's own separate,
unresolved numeric decisions.

---

## 10. Policy Item 4 relationship

```
Policy Item 4: NOT_READY (preserved, unchanged)
NUMERIC_THRESHOLD_SELECTED: NO (preserved, unchanged)
```

This document treats `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` as
**accepted preparation only** — its symbolic formulas (`N_total_commands`,
`expected_window_commands`, `is_window_meaningful`, etc.) are cited by name
in §8 above exactly as that document defines them, without modification,
reinterpretation, or the addition of any numeric value to any of its
variables. §8's "COMPLEMENTARY" relationship is reproduced from that
document's own accepted governance state
(`CLEAN_WINDOW_VOLUME_RELATION: COMPLEMENTARY`, per this task's own
framing), not independently re-derived or altered here.

---

## 11. Policy Item 6 relationship

**Clean-window evidence is scoped to the approved staff cohort — a direct
consequence of §4.3's own scope, not an independent claim of this
document.**

- §4.3 is titled "Stage-6 'canary clean' exit gate," and Stage-6 itself is
  canonically defined as authority "for a staff-only cohort" (§M12.4 row 6,
  re-confirmed this round: "Canary | ... | authoritative for a staff-only
  cohort | new (staff) | new (staff) | ... | admin suspend/reactivate
  flows"). Any window evaluated under §4.3 is therefore inherently scoped
  to whatever cohort Item 6 eventually approves — there is no "clean
  window" concept for Account Lifecycle independent of the staff cohort.
- A mid-window cohort change is analyzed in §6 as `REQUIRE_REVIEW` —
  because the population the window's evidence describes changes when the
  cohort changes.
- No cohort size, member identity, or organizational detail is assumed,
  proposed, or invented anywhere in this document.

```
Policy Item 6: NEEDS_APPROVAL_AUTHORITY (preserved, unchanged)
REAL_STAFF_ROSTER: NOT_CREATED (preserved, unchanged)
```

No placeholder cohort and no fake staff identity of any kind appear
anywhere in this document.

---

## 12. Policy Item 7 relationship

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED (preserved, unchanged)
EV_H_COLLECTION: NOT_AUTHORIZED (preserved, unchanged)
```

**Does writer-fence uncertainty affect the ability to claim a clean
window?** Yes, as methodology, per §6's taxonomy: an unverified or
uncertain writer-fence state is proposed as an `INVALIDATE_WINDOW` event
(§6), because the entire Stage-6 canary's premise — that the Spring target
is the sole authoritative writer for the cohort's commands during the
window — depends on the legacy path being fenced. This document does
**not** select, evaluate, or advance the fencing mechanism itself; it only
notes the **dependency direction** (fence certainty → window validity), the
same direction `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §13's
safety invariants already establish independently ("stale process cannot
regain authority silently").

`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` is not modified,
re-interpreted beyond this citation, or treated as resolved by this
document.

---

## 13. Policy Item 8 separation (HARD SEPARATION)

**Policy Item 1 (clean-window duration) is explicitly NOT Policy Item 8
(rollback observation window).** Freshly determined this round from
`DEFERRED_EXTERNAL_GATES.md` §5 row 8's own text:

```
Row 8 (verbatim): "Rollback decision / observation window — §M36: 'a
bounded period after cutover during which traffic fallback is safe
(runbook decision)' — Stage-6 is a scoped authority transfer, so the same
open question applies to it. Evidence: the same evidence that informs
item 1, plus how fast a clean flag-off can happen before real divergence
accumulates once Stage 6 is live."
```

| Dimension | Item 1 (clean-window duration) | Item 8 (rollback decision window) |
|---|---|---|
| Timeline position | Forward-looking: how long must the canary run *cleanly* before Stage 6 may be considered for exit toward Stage 7 | Backward-looking / contingency: how long *after* a problem is detected is traffic-fallback still considered safe (per §M36's rollback model) |
| Triggering context | Evaluated continuously while Stage 6 is live and admitting cohort traffic | Evaluated only if/when a problem is detected during `STABILIZING`-class monitoring (§M36) |
| Relationship stated canonically | "the same evidence that informs item 1" is explicitly named as a *partial* input to item 8 — a **shared evidence base**, not identity | Distinct decision, distinct approval line in the Policy Decision Register (§5, row 8 vs. row 1) |

**No duration value is selected for either item.** This document prepares
only Item 1's methodology; Item 8 remains untouched and unresolved.

```
Policy Item 8: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
```

---

## 14. Symbolic temporal model

**Symbolic variables only — no numeric value anywhere below.**

```
T_start                the instant a window's observation begins (§3)
T_end                  the instant a window's observation ends (§4)
T_elapsed = T_end - T_start
T_window               a future, unassigned duration value (Item 1's own
                        eventual decision — NOT assigned here)
T_interruption         an interval during which an INVALIDATE_WINDOW or
                        PAUSE_WINDOW event (§6) is in effect
T_observation          the union of all intervals actually counted toward
                        a window's temporal condition

duration_condition_met(window, T_window) :=
    T_observation(window) >= T_window

T_clean <= T_elapsed
    -- T_clean is PROPOSED_SPECIFICATION: the portion of T_elapsed that
    -- excludes any T_interruption interval, IF a future decision adopts
    -- an exclusion-based (rather than whole-window-invalidating) model.
    -- This document does not select which model applies (§6, §21) — the
    -- inequality is recorded only to make the two candidate treatments
    -- (exclude-and-continue vs. invalidate-and-restart) explicit and
    -- distinguishable in any future decision record (§22).
```

No formula above is claimed canonical beyond what §1/§4/§5 already
establish; `T_window`, `T_clean`, and `T_observation`'s precise composition
rules are `PROPOSED_SPECIFICATION`.

---

## 15. Evidence continuity model

**Methodology only — no current code claims to implement this.**

| Continuity concern | Proposed methodology | Local support today |
|---|---|---|
| Telemetry continuity | A future evaluation should require a positive confirmation that all five `Stage6CanaryTelemetry` signal streams (§2) were actively received throughout `[T_start, T_end]`, not merely assume continuity from the absence of an alert. | `LOCAL_ABSENT_VERIFIED` — no gap-detection mechanism exists locally today (§2). |
| Missing intervals | Any interval for which continuity cannot be positively confirmed should be treated as `UNKNOWN_INTERVAL` (§19), never silently treated as "no violations occurred." | `PROPOSED_SPECIFICATION`. |
| Delayed telemetry | A signal arriving after its nominal occurrence time (clock/export lag) should be attributed to its **occurrence** instant, not its **arrival** instant, when reconstructing whether a bullet held at a given point — the DB's `occurred_at` (§2) is the more authoritative instant than any exporter-side arrival time for the transition-table subset of evidence. | `LOCAL_EXISTING_VERIFIED` for which timestamp *would* be authoritative (`occurred_at`, §2, §16); `LOCAL_ABSENT_VERIFIED` for any code that actually performs this reconciliation today. |
| Conflicting counters | If two evidence sources disagree on a count or a state for the same interval (e.g., the OTel counter total vs. a transition-table-derived total, the same asymmetry already identified in the Item 4 preparation), the conflict should be disclosed, never silently resolved in the more favorable direction. | Cross-referenced from `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §3/§17, not re-derived. |
| Clock/timestamp source | See §16. | — |
| Duplicate observations | The retry/duplicate-normalization methodology already prepared for Item 4 (`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §7) applies unchanged to any volume-derived input to a clean-window evaluation — not re-derived here. | Cross-referenced, not restated. |
| Persistence gaps | A gap in the durable transition-table record (e.g., a period with zero rows) is ambiguous between "no activity occurred" and "activity occurred but was not persisted" — the fail-closed posture (§19) treats this as `MISSING_INTERVAL`, never assumed benign. | `PROPOSED_SPECIFICATION`. |
| Restart boundaries | See §17. | — |

**If continuity cannot be established for some interval, this document's
proposed posture is: do not claim clean-window success for that interval**
— consistent with, and not weaker than, the fail-closed posture in §19.

---

## 16. Clock / time-source model

Fresh inspection this round (§2) found exactly the following time sources:

| Time source | Classification | Notes |
|---|---|---|
| PostgreSQL server clock, via `DEFAULT now()` on `account_standing.created_at`/`updated_at` and `account_standing_transition.occurred_at` | `LOCAL_EXISTING_VERIFIED` | The single authoritative source for the durable, subject-attributed record (§2); a single DB instance's clock, not independently cross-checked against any other clock in code. |
| Application/JVM clock, implicitly used by the OpenTelemetry SDK to timestamp exported metric data points | `LOCAL_DERIVABLE` | Not read or asserted anywhere in `Stage6CanaryTelemetry.java` directly — this is a property of the OTel SDK/exporter, not of this repository's own instrumentation code. |
| A test-only or fake clock for deterministic time-based assertions | `LOCAL_ABSENT_VERIFIED` | No `Clock` abstraction of any kind exists in `services/spring-platform` for Stage-6/Account Lifecycle code (§2). |
| A real, hosted-environment NTP-synchronized clock authority | `EXTERNAL_FACT_REQUIRED` | Not assessable from this repository — depends on real infrastructure configuration. |
| Provider/observability-backend ingestion timestamps (as opposed to occurrence timestamps) | `EXTERNAL_FACT_REQUIRED` | Depends on the real observability pipeline's own behavior, not yet deployed. |

**Do not assume all clocks are synchronized.** The DB server clock and the
application/JVM clock (and, if relevant, the observability backend's own
ingestion clock) are three potentially distinct clock sources today, with
no local code that cross-checks or reconciles them.

**Proposed future methodology, not a selection of any provider
configuration:** a future decision should name **one** of these sources as
the authoritative clock for computing `T_start`/`T_end`/`T_elapsed`
(§14) — most plausibly the DB server clock, since it is the only source
already backing a durable, subject-attributed record (§2) — and should
require that other sources' timestamps be treated as advisory/cross-check
data, not authoritative, unless a future design demonstrates bounded clock
skew between sources. **No specific provider, NTP configuration, or skew
bound is proposed here.**

---

## 17. Restart / deployment model

**No canonical text addresses process restart, deployment, canary
disable/re-enable, or configuration reload in relation to clean-window
continuity for Account Lifecycle Stage 6 specifically.** Analyzed as open
methodology only:

- **Process restart:** because no persistent "observation window" object
  exists in code (§2), a restart today would not, by itself, corrupt any
  in-memory window state — but it would also mean any future in-memory
  accounting scheme (if one were ever built) would need to survive a
  restart by relying on the durable DB clock/records (§16) rather than
  process memory. This document does **not** propose building such a
  scheme; it only notes the constraint a future one would face.
- **Deployment:** a new deployment of the Spring modular monolith mid-window
  raises the same question already asked, without resolution, in the
  writer-fencing preparation's "deployment-generation fencing" analysis
  (`LOCAL_ABSENT_VERIFIED` there too) — no local mechanism today
  distinguishes "the same logical Stage-6 canary, redeployed" from "a
  different instance now serving the same role."
- **Canary disable/re-enable:** already analyzed as an `INVALIDATE_WINDOW`-
  or-`PAUSE_WINDOW` open question in §6 — not resolved further here.
- **Configuration reload:** no canonical or local-code treatment exists;
  recorded as a `REQUIRE_REVIEW` candidate by the same reasoning as a
  non-disable routing change (§6).

**No numeric grace window, cooldown, or reset duration is proposed for any
of the above.**

---

## 18. Temporal false-confidence risks

Analyzed as methodology risks — **not** claimed as currently occurring,
detected, or mitigated by any code in this repository:

- **Long idle window:** `T_elapsed >= T_window` satisfied while
  `N_volume ~ 0` throughout — the core `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`
  risk (§7, §8).
- **Burst at beginning then silence:** early activity satisfies Item 4's
  volume condition while the remainder of the window observes nothing,
  giving a false impression that the *whole* window was meaningfully
  exercised.
- **Burst at end only:** symmetric risk — a window that appears to have
  been quiet-but-stable could actually have been quiet because it was
  never really exercised until the very end, leaving no time for a
  problem introduced by that late burst to surface before `T_end`.
- **Telemetry outage inside apparent window:** a gap during which no
  signal was received could be misread as "no violations" rather than
  "unknown" (§15, §19).
- **Restart hidden inside window:** without a restart-boundary marker
  (§17), a window's evidence could silently span two different process
  lifetimes without disclosure.
- **Repeated failures hidden by aggregate time:** if a rate-based bound
  (Items 2/3) is computed only as a single aggregate over the whole
  `T_elapsed`, a cluster of failures concentrated in one sub-interval could
  average out to "within bound" overall while that sub-interval was
  clearly unstable — the temporal granularity at which Items 2/3's bounds
  are evaluated (whole-window average vs. sub-interval/rolling) is itself
  an open question this document does not resolve, but flags as
  consequential.
- **Rejected traffic hidden by success-only persistence:** the same
  asymmetry already identified in the Item 4 preparation
  (`account_standing_transition` records successes only, §2) means a
  window's *apparent* activity level, if read only from the durable table,
  could look lower than the true attempt volume including rejections —
  understating exactly the risk Item 4 exists to catch, not overstating
  it, but still a distortion of the true picture if the two sources are
  conflated.
- **Clock skew:** if `T_start`/`T_end` are stamped from different clock
  sources without reconciliation (§16), `T_elapsed` itself becomes
  unreliable.
- **Missing intervals:** already covered in §15.
- **Changing cohort mid-window:** already covered in §6/§11 — a cohort
  change could make an otherwise-"clean" window's evidence describe a
  population that no longer matches the population being evaluated at
  `T_end`.

**No mitigation value (a specific grace period, exclusion rule, or
tolerance) is selected for any risk above.**

---

## 19. Fail-closed window evaluation

**`PROPOSED_METHODOLOGY` — not a claim about current automated behavior,
since no automated Item 1/§4.3 evaluator exists in this repository today.**

If future evidence presents any of the following, the process must **not**
claim Item 1 (or the broader §4.3 "canary clean" determination) is
satisfied for the affected window:

| Condition | Required posture |
|---|---|
| `UNKNOWN_INTERVAL` | Do not treat as clean; treat as undetermined, not as passing by default. |
| `MISSING_INTERVAL` | Do not infer the missing period was violation-free from the surrounding periods being clean. |
| `CONFLICTING_TIME_SOURCE` | Do not resolve by picking whichever source makes the window look cleaner or longer; disclose the conflict (§16). |
| `UNVERIFIED_RESTART` | Do not assume window continuity survived a restart whose boundary cannot be confirmed (§17). |
| `UNKNOWN_CANARY_STATE` | Do not assume the canary was in an admitting, evidence-generating state during an interval whose state cannot be confirmed. |
| `UNVERIFIED_COHORT_CHANGE` | Do not treat pre- and post-change evidence as describing the same population without confirming what, if anything, changed (§11). |
| `UNMAPPED_REJECTION_TRAFFIC` | Do not treat an unclassifiable rejection as benign noise (§7, §9). |
| `UNVERIFIED_WRITER_FENCE_STATE` | Do not treat the window as demonstrating anything about a fenced system if the fence itself cannot be confirmed held throughout (§12). |

This mirrors the same "ambiguous ≠ success" discipline already canonical
for §M35/§DP17 and the accepted `EV-H` STOP condition, and the equivalent
posture already prepared for Item 4 — applied here to temporal/continuity
evidence specifically.

---

## 20. Future external evidence

**All values below are `NOT_COLLECTED`. External evidence collection
remains `NOT_AUTHORIZED`.** Recorded only as a specification of what a
future, separately-authorized evidence-collection effort would need to
gather:

```
window_start:                 NOT_COLLECTED
window_end:                   NOT_COLLECTED
elapsed_duration:              NOT_COLLECTED
continuity_status:             NOT_COLLECTED
canary_state_history:          NOT_COLLECTED
routing_state_history:         NOT_COLLECTED
stop_trigger_history:          NOT_COLLECTED
failure_observations:          NOT_COLLECTED
rejection_observations:        NOT_COLLECTED
volume_evidence_reference:     NOT_COLLECTED
cohort_reference:              NOT_COLLECTED
writer_fence_reference:        NOT_COLLECTED
telemetry_gap_status:          NOT_COLLECTED
reviewer:                      NOT_COLLECTED
evidence_timestamp:            NOT_COLLECTED

EXTERNAL EVIDENCE COLLECTION: NOT_AUTHORIZED
```

---

## 21. Duration selection options

**Conceptual policy decision models only. No option is selected, ranked,
scored, or given a numeric value.** Consistent with, and cross-referenced
against, the already-drafted (not decided) alternatives in
`STAGE6_POLICY_DECISION_PROPOSALS.md` §1 — reproduced here under this
task's own lettering, without renaming or contradicting that document's
(a)/(b)/(c) labels:

| Option | Conceptual shape | Relationship to the proposal pack's existing draft |
|---|---|---|
| A. Fixed elapsed clean-window duration | `duration_condition_met := T_elapsed >= T_window`, `T_window` a flat constant | Corresponds to proposal-pack alternative (a) "a fixed calendar duration." |
| B. Duration plus minimum meaningful-volume condition | Option A's temporal condition **and** Item 4's `is_window_meaningful` condition (§8), both required | Corresponds most closely to proposal-pack alternative (c) "a hybrid (whichever is longer)" in spirit — both require satisfying two conditions rather than one — though this document does not assert the two are drafted identically; the proposal pack's own "draft recommendation" (§1, non-binding) already observes that only a hybrid-shaped option "cannot, by construction" complete on near-zero traffic. |
| C. Duration plus coverage/composition conditions | Option A plus a condition referencing the coverage/composition dimensions already prepared for Item 4 (`STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §8–§9) | Not drafted in the proposal pack under this exact shape; recorded here as a natural extension. |
| D. Continuous-condition window with reset-on-invalidating-event | `duration_condition_met` requires an **uninterrupted** run of all §4.3 bullets holding, where any `INVALIDATE_WINDOW` event (§6) resets `T_observation` to zero and a new attempt begins | The strictest contiguity reading of §4.3's "sustained... simultaneously... the whole observation window" language (§5); not explicitly drafted in the proposal pack. |
| E. Equivalent independently-reviewable temporal model | Open by definition — any model whose "was this window clean for long enough" determination can be independently reproduced by a reviewer from the same raw telemetry and DB records | Mirrors the same open "equivalent mechanism" extension slot pattern already used for Policy Item 7 (§M35 mechanism 9) and Item 4 (option E) — not itself a concrete model. |

**No option above is marked selected.** A future decision could combine
elements of more than one (e.g., B+D), which this document does not
foreclose or presuppose. **No hours, minutes, or days value is attached to
any option.**

---

## 22. Decision record template

**Blank template. All fields `NOT YET AVAILABLE`. No decision is made by
populating this section — it is the shape a future, separately-authorized
decision would need to fill in.**

```
policy_item:                    1 — Clean-window duration
window_model:                    NOT YET AVAILABLE
duration_value:                  NOT YET AVAILABLE
duration_unit:                   NOT YET AVAILABLE
start_condition:                 NOT YET AVAILABLE
end_condition:                   NOT YET AVAILABLE
reset_conditions:                NOT YET AVAILABLE
continuity_requirements:         NOT YET AVAILABLE
volume_dependency:               NOT YET AVAILABLE
failure_threshold_reference:     NOT YET AVAILABLE
rejection_threshold_reference:   NOT YET AVAILABLE
cohort_reference:                NOT YET AVAILABLE
writer_fence_reference:          NOT YET AVAILABLE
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

## 23. Readiness reassessment criteria

**Readiness is NOT changed by this document.** Prepared only as conditions
that would later justify reevaluating Item 1 (currently
`NEEDS_EXTERNAL_EVIDENCE`):

- Local temporal methodology is complete (this document's §3–§19 claim to
  satisfy this, subject to independent audit — this document does not
  certify itself).
- Canonical dependencies are explicitly mapped (§8–§13), including the
  Item 4 `COMPLEMENTARY` relationship and the Item 8 hard separation.
- Decision authority is established — a resolved `APPROVAL_OWNER` for this
  decision class (currently `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`,
  §25).
- Evidence-source definitions are complete — the window-boundary model
  (§3, §4), interruption taxonomy (§6), and clock-authority model (§16)
  have been narrowed by an authorized decision, not merely enumerated as
  options.
- Required sibling policy values are available where applicable — Items 2
  and 3's bounds (§9) and Item 4's volume methodology and eventual value
  (§8, §10) inform, but per canonical text (§5 row 1's own evidence-input
  column) do not strictly gate, Item 1's own decision; a future
  decision-maker should state explicitly whether it chooses to sequence
  them.
- An external/live evidence plan is prepared (§20's field shape exists;
  its population remains external and unauthorized).
- No unresolved local methodological blocker remains — e.g., the
  clock-authority ambiguity (§16) and the interruption-mechanics ambiguity
  (§6) have either been narrowed by an authorized decision or explicitly
  accepted as an acknowledged limitation.

**None of the above is claimed satisfied by this document.** This section
prepares the criteria; it does not evaluate them as met.

---

## 24. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `00af55c02a07b534cfa4e9e99d3ccd2f4f6870bf`):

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

## 25. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Clean-window-methodology preparation is a
technical specification exercise; it does not mutate approval-authority
governance in any way, and nothing in §1–§23 above proposes, implies, or
depends on `APPROVAL_AUTHORITY_ESTABLISHED` becoming true. **No duration
decision is authorized merely because methodology exists** — the
methodology in this document narrows the *shape* of a future decision; it
does not make that decision.

---

## 26. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
REAL_STAFF_ROSTER: NOT_CREATED
```

Unchanged by this document. §11's discussion of cohort scoping references
the existing canonical fact that Stage 6 is staff-only (§M12.4 row 6) as a
**structural** fact about what a clean window measures — it does not
select, propose, or bias toward any staff-identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole document
addressing that separate open item).

---

## 27. Policy 7 / EV-H boundary

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
WRITER_SWITCH: NONE
```

Unchanged by this document. §12 records a dependency **direction** (fence
uncertainty → window invalidation, as proposed methodology) without
selecting, evaluating, or advancing the fencing mechanism itself.
`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` is not modified.

---

## 28. Low ledger

Preserved exactly, unchanged by this document:

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low (directly related to this
  document's subject, per §1/§7/§8, but **not** closed by it — closure
  requires "real operational evidence [that] proves the structure above is
  sufficient in practice," per `DEFERRED_EXTERNAL_GATES.md` §2, which this
  documentation-only round is not authorized to produce)

**CLOSED (unchanged, remain closed):**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

---

## 29. Safe local actions (what this document does)

- Canonical duration-definition extraction (§1).
- Local time-source inventory (§2, §16).
- Symbolic temporal modeling (§14).
- Window start/end analysis (§3, §4).
- Contiguity and interruption/reset taxonomy (§5, §6).
- Rejection-blindness safety methodology, finding preserved open (§7).
- Volume/duration relationship analysis, no values selected (§8).
- Sibling-item relationship mapping (§9, §10, §11, §12, §13).
- Evidence-continuity methodology (§15).
- Restart/deployment analysis, no grace window (§17).
- Temporal false-confidence risk analysis (§18).
- Fail-closed posture proposal (§19).
- Future-evidence field specification, nothing collected (§20).
- Duration-option enumeration, none selected (§21).
- Blank decision-record template (§22).
- Readiness-reassessment criteria preparation, not applied (§23).

---

## 30. Prohibited actions (explicitly NOT done by this document)

- No numeric duration.
- No hours/minutes/days value.
- No policy approval.
- No policy resolution.
- No readiness mutation.
- No Item 4 threshold.
- No Item 6 resolution.
- No Policy 7 selection.
- No external evidence collection.
- No real canary.
- No `EXTERNAL_CERTIFIED`.
- No `TARGET_AUTHORITY`.
- No M8 advancement.
- No merge.
- No push.
- No closure of `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.
- No Policy Item 9 or 10 creation.

---

## 31. Validation performed this round

- Fresh read of `DEFERRED_EXTERNAL_GATES.md` §4, §4.1–§4.3, §5 (rows 1–8);
  `MIGRATION_ROADMAP.md` §M8/§M34/§M36; `PLATFORM_ARCHITECTURE.md`
  §M12.4 row 6; `architecture/README.md`; and all 9 `STAGE6_*` observability
  documents named in the task, including the newly accepted Item 4 and
  writer-fencing preparations.
- Fresh read of `V003__provision_account_lifecycle.sql` (timestamp
  defaults), `Stage6CanaryTelemetry.java`, `Stage6AccountCommandService.java`,
  `Stage6StopConditionTest.java`, `LocalCanaryRoutingPolicy.java`.
- Repository-wide search this round for a `Clock`/fake-clock abstraction or
  any duration/timeout constant tied to Stage-6 — none found.
- No test suite was executed in this round (documentation-only
  preparation; the already-accepted local test evidence for §4.3's
  zero-tolerance-bullet mechanisms is cited by name from
  `STAGE6_LOCAL_DECISION_EVIDENCE.md` §1 rather than re-run).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 32. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`).
No other file in the repository is modified by this round.

---

## 33. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete.

---

## 34. Governance (unchanged by this document)

```
Accepted lineage head:         00af55c02a07b534cfa4e9e99d3ccd2f4f6870bf
Accepted dossier head:         85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY1_READINESS:             NEEDS_EXTERNAL_EVIDENCE
POLICY1_DECISION:              NOT MADE
POLICY1_APPROVED:              NO
POLICY1_RESOLVED:              NO
NUMERIC_DURATION_SELECTED:     NO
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

## 35. Next step (not performed here)

If this methodology package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a) a
decision narrowing the window start/end model (§3, §4) and the
interruption/reset mechanics (§6, §21); (b) resolving the clock-authority
question (§16) as part of any real target provisioning; (c) a decision
selecting among (or combining) the duration-selection options in §21,
still without this document's involvement; (d) only after Items 2, 3, 4,
and 6 are separately resolved (or explicitly sequenced independently of
Item 1, per §23) and `APPROVAL_AUTHORITY_ESTABLISHED` becomes true,
populating the decision-record template (§22) for the first time.

---

## 36. Verdict

```
READY_FOR_STAGE6_ITEM1_CLEAN_WINDOW_PREP_AUDIT
```
