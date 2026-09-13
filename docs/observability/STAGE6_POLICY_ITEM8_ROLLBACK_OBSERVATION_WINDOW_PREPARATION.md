# Wave 2 — Stage 6 Policy Item 8 Rollback Observation Window Methodology Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL POLICY METHODOLOGY PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **POLICY ITEM** | **8 — ROLLBACK DECISION / OBSERVATION WINDOW** |
| **POLICY8_DECISION** | **NOT MADE** |
| **POLICY8_APPROVED** | **NO** |
| **POLICY8_RESOLVED** | **NO** |
| **POLICY8_READINESS** | **NEEDS_EXTERNAL_EVIDENCE** |
| **NUMERIC_ROLLBACK_OBSERVATION_DURATION_SELECTED** | **NO** |
| **ROLLBACK_TRIGGER_SELECTED** | **NO** |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT_AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT_AUTHORIZED** |
| **PRODUCTION CUTOVER** | **NOT_AUTHORIZED** |
| **TARGET AUTHORITY** | **NOT_AUTHORIZED** |
| **SOURCE LINEAGE HEAD** | `64fb0daae4c2cb1f22cdcf5d714bf14770c166b7` |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`, or any of the six prior accepted
Stage-6 preparation documents (Items 1, 2, 3, 4, staff-identity,
writer-fencing), or any canonical architecture document. No source code,
migration, config, or test is modified by this document. **No numeric value
of any kind — duration, hours, minutes, days, percentage, or threshold — is
assigned anywhere below.** Every quantity is a symbolic variable name only.

**This document does not authorize, imply, or move toward:** cutover,
authority transfer, writer-fencing selection, rollback execution,
stabilization entry, legacy read-only transition, or legacy retirement.
`Account Lifecycle M8` remains `LEGACY_AUTHORITY` throughout and after this
round.

---

## 0. Purpose

Answer only: *"What methodology, temporal/window semantics, rollback-
trigger model, capability inventory, and future decision criteria would
Policy Item 8 need before an authorized governance process could evaluate
it?"*

This document does **not** answer *"what is the rollback observation
window, and what triggers it?"* — `POLICY8_DECISION` remains `NOT MADE`
throughout.

**Allowed verbs used throughout:** DRAFT, ANALYZE, COMPARE, PREPARE,
SPECIFY, MODEL, DOCUMENT, DERIVE, PACKAGE_FOR_REVIEW. **Forbidden verbs,
never used to mean an actual outcome below:** SELECT, APPROVE, RESOLVE,
AUTHORIZE, CERTIFY, FINALIZE, CHOOSE_NUMERIC_DURATION,
CHOOSE_ROLLBACK_THRESHOLD, TRIGGER_ROLLBACK, TRANSFER_AUTHORITY,
COLLECT_EXTERNAL_EVIDENCE, RUN_PRODUCTION_CANARY, RUN_PRODUCTION_CUTOVER,
CHANGE_READINESS.

---

## 1. Policy Item 8 canonical definition

Reproduced fresh this round, verbatim, from `DEFERRED_EXTERNAL_GATES.md` §5
row 8, `MIGRATION_ROADMAP.md` §M36, and §M12.4's stage table:

```
POLICY8_CANONICAL_DEFINITION:

"Rollback decision / observation window" (DEFERRED_EXTERNAL_GATES.md §5,
row 8): §M36: "a bounded period after cutover during which traffic
fallback is safe (runbook decision)" — Stage-6 is a scoped authority
transfer, so the same open question applies to it. Evidence that should
inform it: the same evidence that informs item 1, plus how fast a clean
flag-off can happen before real divergence accumulates once Stage 6 is
live. Must be decided before any live Stage-6 canary observation window
(§4.2/§4.3) begins. Canonical Approval Owner:
APPROVAL_OWNER_NOT_CANONICALLY_DEFINED.
```

| Fact | Classification | Evidence |
|---|---|---|
| Item 8's own text explicitly names §M36 as its source concept, and explicitly extends it "by analogy" to Stage-6 ("Stage-6 is a scoped authority transfer, so the same open question applies to it") — Item 8 does **not** invent a new rollback concept; it asks whether/how the already-canonical M36 model applies to the narrower Stage-6 canary. | `LOCAL_EXISTING_VERIFIED` | `DEFERRED_EXTERNAL_GATES.md` §5 row 8, read fresh this round |
| §M36's own text (re-read fresh, in full, this round): "Rollback is NOT 'turn the old writer back on immediately' — that risks split brain." Rollback means **traffic fallback only** (route reads/writes back to the old, still-fenced-snapshot owner), with target writes since cutover **preserved, never discarded**, and a **default posture of forward-fix** unless a safe reverse-sync was designed up front. | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M36, read fresh this round |
| §M36 defines "Rollback decision window" as "a bounded period after cutover during which traffic fallback is safe (runbook decision)" — an explicit numeric value is a **runbook decision**, i.e., deliberately left open by canonical text, exactly as Item 8's own row states. | `LOCAL_EXISTING_VERIFIED` | Same section |
| The decision-timing column places Item 8's resolution "before any live Stage-6 canary observation window (§4.2/§4.3) begins" — i.e., the *policy* must be pre-established even though the *triggering event* it governs (a real problem detected during a live canary) is necessarily a future, reactive occurrence. | `LOCAL_EXISTING_VERIFIED` | Same row, verbatim |
| The evidence-input phrase explicitly couples Item 8 to Item 1 ("the same evidence that informs item 1") while adding a distinct, Item-8-specific element: "how fast a clean flag-off can happen before real divergence accumulates once Stage 6 is live." This confirms Item 8 is not merely Item 1 renamed — it has its own additional evidence requirement centered on the **speed and safety of the existing "flag off" mechanism** (§15). | `LOCAL_DERIVED_COMPLETE` | Same row, read fresh this round |
| Canonical text does **not** specify a numerator, denominator, or formula for Item 8 — only the words "bounded period," "traffic fallback," and "clean flag-off." | `LOCAL_DERIVED_COMPLETE` | Full re-read of both sources this round |
| Whether Item 8 canonically includes **trigger** semantics (what *causes* a rollback decision to be evaluated at all), as opposed to only the **duration** of the window once triggered, is **not** explicitly disambiguated by either source — §M36's flowchart begins from "problem detected in STABILIZING" without defining what counts as "a problem," and Item 8's own row does not separately enumerate trigger conditions the way Items 2/3 enumerate rate-threshold breaches. | `LOCAL_DERIVED_COMPLETE` (an observed gap, not a claim of what should fill it) | Cross-read of §M36 and §5 row 8 this round |
| §M12.4's own stage table (row 6, "Canary") lists its own, **separate**, already-implemented rollback mechanism: **"flag off."** This is textually and mechanically distinct from §M12.4 row 8 ("Stabilize")'s rollback mechanism: **"traffic fallback only"** — the literal M36 mechanism, which applies only after row 7 ("Cutover," full context authority, old writer fenced). | `LOCAL_EXISTING_VERIFIED` | `MIGRATION_ROADMAP.md` §M12.4 table, read fresh this round (full table, rows 0–10) |

---

## 2. M8 positioning

**No M8 state transition is authorized, implied, or advanced by this
document.** Current actual state, re-verified against the governance block
supplied for this round: `Account Lifecycle M8: LEGACY_AUTHORITY`.

| M8 state | Conceptually related to Item 8? | Classification |
|---|---|---|
| `LEGACY_AUTHORITY` (current actual state) | This is the state the system is in **now**, and remains in after this document. Item 8's subject matter (a rollback *after* some authority transfer) has no referent yet at this state. | `CANONICAL_REQUIREMENT` (that this is the current, unchanged state) |
| `READY_FOR_CUTOVER` | Not directly — this is a pre-cutover gate-check state; Item 8 concerns what happens *after* an authority event, not the gate before one. | `LOCAL_DERIVATION` (by elimination) |
| `TARGET_AUTHORITY` | Indirectly, via §M12.4 row 7 "Cutover" (full-context fencing) — the point after which the general §M36 rollback-decision-window concept becomes literally applicable at full scope. | `LOCAL_DERIVATION` |
| `STABILIZING` | **The M8 state whose own row (§M12.4 row 8, "Stabilize") explicitly carries the "traffic fallback only" rollback mechanism** — the most direct M8-level analog of the general §M36 model. | `LOCAL_DERIVED_COMPLETE` |
| `LEGACY_READ_ONLY` | Not directly — this state is reached only after `STABILIZING` "passes" (§M8's own transition diagram); Item 8 concerns the decision made *during* `STABILIZING`, not this later state. | `LOCAL_DERIVATION` (by elimination) |
| `LEGACY_RETIRED` | Not directly — same reasoning, further downstream. | `LOCAL_DERIVATION` (by elimination) |

**A structurally important finding, not previously stated in any prior
preparation document reviewed:** `MIGRATION_ROADMAP.md` §M12.4 defines an
**11-row (0–10), Account-Lifecycle-specific** stage progression ("Current,"
"Contract," "Provisioned," "Backfill," "Shadow," "Validation," "Canary,"
"Cutover," "Stabilize," "Legacy read-only," "Legacy removal") that is
**finer-grained than, and not explicitly 1:1-mapped to,** the general M8
enum (`LEGACY_AUTHORITY → TARGET_BOOTSTRAPPING → BACKFILLING → SHADOWING →
READY_FOR_CUTOVER → TARGET_AUTHORITY → STABILIZING → LEGACY_READ_ONLY →
LEGACY_RETIRED`). No single canonical sentence found this round states
"M12.4 row N = M8 state X." The most defensible reading (`LOCAL_DERIVED_COMPLETE`,
not asserted as an explicit canonical mapping):

- M12.4 rows 0–5 ("Current" through "Validation") correspond to M8's
  `LEGACY_AUTHORITY` through `SHADOWING`/`READY_FOR_CUTOVER` span — all
  non-authoritative for Account Lifecycle overall.
- **M12.4 row 6 ("Canary")** — the Stage-6 LOCAL PREP work this whole
  document series concerns — grants authority **only for a staff-only
  cohort's** suspend/reactivate commands, while `Account Lifecycle M8`
  remains, per this round's own accepted governance state,
  `LEGACY_AUTHORITY`. This is consistent with reading "Canary" as a
  **scoped, not full-context, authority state** that the general M8 enum
  does not separately name — a real Stage-6 canary going live would **not**,
  by this reading, itself constitute the M8 transition to `TARGET_AUTHORITY`
  for the whole context.
- M12.4 row 7 ("Cutover," full-context fencing) is the most natural
  candidate for the M8 `READY_FOR_CUTOVER → TARGET_AUTHORITY` transition.
- M12.4 row 8 ("Stabilize") is the most natural candidate for M8's
  `STABILIZING` state.

**This document does not assert this mapping as canonical** — it is
recorded as the most textually consistent reading found this round, to be
confirmed or corrected by a future authorized review, not by this document.

---

## 3. Item 1 vs. Item 8

**Freshly re-verified this round against both this document's own §1
finding and the already-accepted Item 1 preparation
(`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`).**

```
ITEM1_ITEM8_RELATION: SEPARATE_BUT_EVIDENCE_RELATED  (preserved — fresh
                       canonical re-reading this round confirms, does not
                       contradict, the prior certified classification)
```

| Dimension | Item 1 (clean-window duration) | Item 8 (rollback observation window) |
|---|---|---|
| Canonical trigger | §4.3's "canary clean" exit gate — evaluated continuously while a live Stage-6 canary admits real cohort traffic, to judge readiness to progress toward Stage 7. | §M36's rollback model — evaluated only *if and when* a problem is detected, per this round's fresh reading of the shared evidence-input phrase and §M36's own flowchart ("problem detected in STABILIZING"), extended by analogy to a live Stage-6 canary. |
| Timeline direction | Forward-looking / proactive: "has the canary run cleanly long enough." | Reactive / contingency: "given a detected problem, how long is traffic fallback still safe." |
| Shared evidence (canonical, not inferred) | Row 8's own text: "the same evidence that informs item 1." | Same. |
| Additional evidence unique to Item 8 | None beyond what informs Item 1. | "How fast a clean flag-off can happen before real divergence accumulates" (§15) — a speed/safety property of the *response* mechanism, which Item 1 does not need. |
| Do they share the same clock, start condition, end condition, or reset semantics? | Item 1's own already-accepted methodology (`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md` §3, §4, §6) is **not** mechanically reused here — Item 8's own start/end model (§4, §5 below) is independently derived. | Independently derived (§4, §5). |
| Do they share the same numeric value, once chosen? | Not assumed. | Not assumed. Canonical text gives no basis to assume Item 1's eventual duration value and Item 8's eventual duration value would be equal, proportional, or otherwise mechanically derived from one another. |

**This document does not copy Item 1's duration methodology mechanically
into Item 8** — every section below (§4–§11) is derived fresh from Item 8's
own canonical text and this round's own source inspection, cross-referenced
to Item 1 only where canonical text itself makes the connection (the shared
evidence-input phrase).

---

## 4. Rollback observation start model

**No start condition below is selected as final.**

| Candidate start condition | Classification | Basis |
|---|---|---|
| A problem is detected during `STABILIZING` (the general, full-context M36 model) | `CANONICAL_REQUIREMENT` for the **general** (non-Stage-6) case | §M36's flowchart, verbatim: "problem detected in STABILIZING" — this is the literal canonical trigger for the *general* rollback-decision-window question |
| An analogous problem is detected during a **live Stage-6 canary** (the scoped case this document series concerns) | `LOCAL_DERIVATION` — a reasonable extension per Item 8's own "the same open question applies to it" framing (§1), not a separately-written canonical sentence naming this exact moment | `DEFERRED_EXTERNAL_GATES.md` §5 row 8 |
| Authority transfer completion (i.e., the moment §M12.4 row 6 "Canary" begins granting real, staff-cohort-scoped authority) | `PROPOSED_SPECIFICATION` — a candidate reading of "after cutover" scaled down to Stage-6's own scoped transfer; not stated as the trigger instant by any canonical sentence | This document, informed by §1/§2's own mapping |
| Target writer activation (the moment `RoutingDecision.TARGET_TEST` admission for the approved cohort becomes live, real traffic — not the local test-only routing that exists today) | `PROPOSED_SPECIFICATION` | Same basis |
| Legacy writer fencing completion (per Policy Item 7, `POLICY7_MECHANISM_SELECTION: UNRESOLVED`) | `PROPOSED_SPECIFICATION`, and **explicitly dependent on an unresolved prerequisite** — a rollback-observation window cannot meaningfully begin from "fencing completion" if fencing itself has no chosen mechanism or verified completion criterion (§12) | This document, cross-referenced to `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` |
| Explicit stabilization entry (a human/governance act formally declaring "Stage-6 rollback-observation now applies") | `PROPOSED_SPECIFICATION` — no canonical text names such an act for the Stage-6-scoped case; §M8's own `TARGET_AUTHORITY → STABILIZING` transition is the closest full-context analog | Same |
| Cutover completion marker (a recorded event distinct from "authority transfer completion") | `PROPOSED_SPECIFICATION` — not evidenced as a distinct concept from authority transfer completion anywhere in source or canonical text | Same |
| First target-authority command (the first real, live, cohort-scoped `suspendAccount`/`reactivateAccount` call actually admitted and executed) | `PROPOSED_SPECIFICATION` | Same — the most literal reading of "once Stage 6 is live" (§1's own evidence-input phrase) |

**No start semantics are selected.** Multiple candidates remain open,
several of them explicitly dependent on other unresolved items (Item 6's
cohort, Item 7's fencing mechanism) — this dependency is analyzed further
in §12, §19.

---

## 5. Rollback observation end model

**No numeric duration is assigned.** Symbolically (§26):

```
T_end = T_start + T_rollback_observation   -- candidate shape only, not canonical
```

**Elapsed time alone must not prove successful stabilization** — this
mirrors, and is not weaker than, the already-accepted Item 1 principle
("do not equate mere elapsed time with successful clean-window
completion," `STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md`
§4) applied here to the rollback-safety question rather than the
canary-exit question. A future end condition, per this document's own
`PROPOSED_SPECIFICATION`, would plausibly require **both**:

1. **Temporal completion** — `T_elapsed >= T_rollback_observation`; and
2. **Health/divergence/rollback-readiness conditions** — e.g., no
   unresolved status divergence (§17), no unverified writer-fence state
   (§12), a confirmed absence of hidden legacy writes (§13) — conceptually
   analogous to, but not identical in content to, §4.3's own multi-bullet
   "clean window" structure.

**Neither element above is canonically mandated for Item 8 specifically —
canonical text states only the word "bounded" and does not enumerate a
bullet list the way §4.3 does for Item 1.** The two-part structure is this
document's own `PROPOSED_METHODOLOGY`, offered by analogy to Item 1's
already-accepted structure and to §M36's own "the default posture is
forward-fix after data has diverged" language (which implies more than
mere elapsed time governs whether reverting is still safe).

---

## 6. Window contiguity

**Freshly determined: canonical text does not use the words "contiguous,"
"continuous," "resettable," or "pauseable" anywhere in §M36 or Item 8's own
row.** §M36's flowchart is a **single decision point** ("within the
rollback decision window? yes/no") followed by a **binary branch** — it
does not describe an ongoing, monitored interval the way §4.3 describes
Item 1's "for the whole observation window."

```
CONTIGUITY_REQUIREMENT: not established either way by canonical text — PROPOSED_SPECIFICATION only
FIXED (a single bounded window, not resumable once passed): PROPOSED_SPECIFICATION
RESETTABLE: PROPOSED_SPECIFICATION
PAUSEABLE: PROPOSED_SPECIFICATION
DIVERGENCE_BOUNDED (ends early if divergence accumulates past some point): PROPOSED_SPECIFICATION,
    loosely suggested by §M36's own "forward-fix after data has diverged" default posture, but
    not stated as a formal end-condition mechanism anywhere
```

**This document does not assume any of the above.** Unlike Item 1, where
§4.3's "for the whole observation window" language gave a strong,
source-grounded basis for treating contiguity as `LOCAL_DERIVED_COMPLETE`,
Item 8's own canonical text gives materially weaker textual support for any
specific contiguity model — this is recorded as a genuine, honestly
under-specified area, not resolved by inference.

---

## 7. Fixed vs. divergence-bounded models

**Freshly checked against every prior non-canonical Stage-6 preparation
document in this series** — no prior document (Items 1–4, staff-identity,
writer-fencing) proposes or names any of the specific model labels below
for Item 8; they are introduced fresh in this round.

| Model | Provenance |
|---|---|
| `FIXED_WINDOW` | `NEW_PROPOSED_SPECIFICATION` this round — a single symbolic `T_rollback_observation`, elapsed-time-only. |
| `DIVERGENCE_BOUNDED` | `NEW_PROPOSED_SPECIFICATION` this round — the window ends (or the "safe to roll back" answer flips to "no") once some divergence indicator (§17) crosses an unspecified point, independent of elapsed time. |
| `FIXED_PLUS_HEALTH_CONDITIONS` | `NEW_PROPOSED_SPECIFICATION` this round — combines §5's two-part structure: a fixed elapsed bound **and** a set of health predicates (§27) that must also hold. |
| `EVENT_DRIVEN_ROLLBACK_READINESS` | `NEW_PROPOSED_SPECIFICATION` this round — no fixed window at all; "safe to roll back" is evaluated continuously against live signals (§17, §22) rather than against any elapsed-time bound. |
| `EQUIVALENT_INDEPENDENTLY_REVIEWABLE_MODEL` | `NEW_PROPOSED_SPECIFICATION` this round — an open extension slot, mirroring the same pattern already used for §M35 mechanism 9 (writer-fencing preparation) and for Item 1's/Item 4's own "equivalent model" options. |

**None of the five is `CANONICAL` or a `PRIOR_NONCANONICAL_PROPOSAL`** —
canonical text (§M36, Item 8's row) commits to none of these shapes by
name; it states only the two properties "bounded" and "traffic fallback."
**No option above is selected or ranked.**

---

## 8. Rollback trigger model

**Hard separation, per the task's explicit instruction: observation-window
*duration* is analyzed in §4–§7; trigger *conditions* (what causes the
window/decision to be evaluated at all) are analyzed here, separately.**

| Candidate trigger input | Canonical or proposed? | Basis |
|---|---|---|
| A generic "problem detected" | `CANONICAL_REQUIREMENT` in the general (non-Stage-6) case — §M36's own flowchart trigger node, verbatim | `MIGRATION_ROADMAP.md` §M36 |
| Failure threshold breach (Item 3) | `PROPOSED_SPECIFICATION` — a plausible concrete instantiation of "a problem," not separately named by §M36 or Item 8's row | This document, informed by §4.3's own bullet list (a sibling gate, not Item 8 itself) |
| Rejection threshold breach (Item 2) | `PROPOSED_SPECIFICATION` | Same reasoning |
| Status divergence (`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`'s own operational relevance) | `PROPOSED_SPECIFICATION`, but with **strong local precedent**: `Stage6StopConditionTest.aSimulatedStandingDivergenceTriggersALocalStopDecision` already treats a simulated divergence as a stop-worthy condition (§17) | Fresh test read this round |
| Writer-fence uncertainty | `PROPOSED_SPECIFICATION` — no canonical text names this as an Item 8 trigger, but it is a natural analog of §M35/§DP17's own "ambiguous fencing outcome is NOT treated as success" discipline, applied to the question "is it still true that only one writer is authoritative" | Cross-referenced to `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §13 |
| Authority ambiguity (cannot confirm who is currently the authoritative writer) | `PROPOSED_SPECIFICATION` | Same reasoning, a superset framing of the fencing-uncertainty case |
| Unexpected legacy writes (a write reaching the legacy path despite fencing) | `PROPOSED_SPECIFICATION` — directly analogous to §M38's own `migration.legacy.writes_rejected` signal concept for the general cutover case, not itself proven to exist for Stage-6 | `MIGRATION_ROADMAP.md` §M38, cross-referenced |
| Data integrity discrepancy (a mismatch beyond simple standing divergence — e.g., an inconsistency in the transition-history record) | `PROPOSED_SPECIFICATION` | This document |
| Telemetry loss (an inability to observe whether any of the above is or is not occurring) | `PROPOSED_SPECIFICATION`, directly informed by the fail-closed posture already established for Items 1–4 | Cross-referenced |
| Unknown state (a catch-all for any condition that cannot be classified) | `PROPOSED_SPECIFICATION` | This document |

**Structural finding, fresh this round:** `Stage6CanaryTelemetry.stopTriggered(...)`
is called **only from test code** (re-confirmed by the same repository-wide
search performed in the Item 2/3 preparations, re-run this round with the
same zero-hit result for `main/java`), and — newly confirmed this round by
reading `Stage6StopConditionTest.java` in full — **the linkage between a
stop-trigger signal and the actual disable action is itself entirely
manual in every existing test**: each of the four scenarios calls
`TELEMETRY.stopTriggered(...)` and `harness.routingPolicy().disable()` as
**two separate, explicit statements**, with no code anywhere that would
cause the first to automatically invoke the second. **There is no
automated rollback-trigger detection-and-execution pipeline anywhere in
this repository today.**

```
ROLLBACK_TRIGGER_SELECTED: NO
No numeric threshold is attached to any trigger input above.
```

---

## 9. Writer-fencing relationship

```
Policy Item 7: UNRESOLVED (preserved, unchanged)
EV_H_COLLECTION: NOT_AUTHORIZED (preserved, unchanged)
WRITER_SWITCH: NONE (preserved, unchanged)
```

**How future rollback observability depends on writer-fence knowledge,**
cross-referenced to `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`
without reinterpreting it:

- **Authoritative writer:** a rollback decision presupposes knowing which
  side (target or legacy) is currently authoritative for the affected
  scope — this is exactly the "one authoritative writer at a time" safety
  invariant that document's §13 already states is `PROPOSED_SPECIFICATION`
  for the legacy↔target transition (not yet implemented, since no cutover
  has occurred).
- **Legacy writer fenced state:** if the legacy path's fenced state cannot
  be confirmed (§M35/§DP17's "ambiguous fencing outcome is NOT treated as
  success," already canonical), a rollback decision made under that
  uncertainty cannot be trusted to actually route traffic back to a
  *safely inert* legacy path — it could reactivate a writer that was never
  cleanly fenced in the first place, risking exactly the split-brain
  outcome §M36 opens by warning against.
- **Target writer ownership:** symmetric to the above — confirming the
  target *was* authoritative (and for what scope) is itself part of
  establishing "what, precisely, would be rolled back."
- **Fencing uncertainty:** per §8's proposed trigger model, an
  unverifiable fence state is itself a plausible trigger candidate, not
  merely a precondition for evaluating one.

**No fencing mechanism is selected, evaluated for suitability, or advanced
by this document.**

---

## 10. Authority transfer relationship

**No transfer is performed or authorized.** Evidence a future decision
would need, without this document supplying any of it:

| Question | What would need to be evidenced |
|---|---|
| Did authority change? | A recorded, independently verifiable authority-transfer event — no such record exists in this repository for a real (non-local-test) transfer, since none has occurred (§2). |
| Did authority stay unchanged? | The absence of any transfer record for the period in question — today, trivially true (`LEGACY_AUTHORITY`, unchanged), but a future live-canary period would need its own positive confirmation, not an assumption of continuity. |
| Did authority roll back? | A recorded rollback-execution event distinct from the original transfer event — no such record type exists today. |
| Did writer ownership return to legacy? | Confirmation that the "flag off" mechanism (§15) was actually exercised and observed to take effect — `Stage6DisableRecoveryIT` proves this **for the local target-side routing decision only** (§15), not for any corresponding real legacy-side state. |
| Did the target remain writer? | The absence of a rollback-execution event for the period in question. |

**This section documents what evidence a future decision would need — it
does not perform, simulate, or authorize any authority change.**

---

## 11. Legacy read-only relationship

**Freshly determined: no canonical sentence states that Item 8's completion
automatically qualifies Account Lifecycle for `LEGACY_READ_ONLY`.**
§M12.4's own stage table places "Legacy read-only" (row 9) **after**
"Stabilize" (row 8, the M36-analog), with its own separate exit-gate
description ("dashboard suspension documented prohibited") — a distinct
governance act, not a mechanical consequence of a rollback-observation
window's elapsed time or health predicates alone.

```
Item 8 completion → LEGACY_READ_ONLY eligibility: NOT ESTABLISHED AS AUTOMATIC
Separate governance is required: LOCAL_DERIVED_COMPLETE (per §M12.4's own
                                   distinct row-9 exit gate, textually
                                   separate from row 8's)
```

**No methodology artifact — this one included — may itself authorize
`TARGET_AUTHORITY`, `STABILIZING`, `LEGACY_READ_ONLY`, or `LEGACY_RETIRED`.**
This document does not do so.

---

## 12. Rollback capability model

**Freshly inspected this round, from actual source and test code — nothing
below is asserted as implemented unless a specific file/test is cited.**

| Mechanism | Classification | Evidence |
|---|---|---|
| Canary disable ("flag off") | `LOCAL_EXISTING_VERIFIED` | `LocalCanaryRoutingPolicy.disable()` / `.setMode(...)`, exercised by `Stage6DisableRecoveryIT` (2/2 tests, read in full this round) and by all four `Stage6StopConditionTest` scenarios (read in full this round) |
| Target route disable (a request no longer resolves to `RoutingDecision.TARGET_TEST` once disabled) | `LOCAL_EXISTING_VERIFIED` | `Stage6DisableRecoveryIT.offBlocksAllTargetOperationsFromTheStart`, re-confirmed this round |
| Legacy route restoration (does disabling the target route actually and correctly restore a *working* legacy path?) | `LOCAL_ABSENT_VERIFIED` — this repository does not run, front, or test the legacy Supabase-dashboard path at all (re-confirmed, consistent with the already-accepted writer-fencing preparation's own finding) | No test or code touches the legacy path's own behavior |
| Target write disable (does disabling the canary route also prevent an already-in-flight target mutation from completing?) | `LOCAL_ABSENT_VERIFIED` as a distinct, tested guarantee — the existing tests demonstrate that *new* commands are refused after disable; none demonstrates behavior for a command already inside `Stage6AccountCommandService.execute()`'s call stack at the instant of disable (an admission-vs-execution-fence distinction, directly analogous to the same distinction already drawn in the writer-fencing preparation §14) | Re-read of `Stage6DisableRecoveryIT`/`Stage6StopConditionTest` this round; no concurrency/race test found |
| Target writer fencing (the general §M35 mechanism, applied to the *target* rather than the legacy side) | `LOCAL_EXISTING_VERIFIED`, but for a **different purpose** — this is the already-documented `EXECUTE`-privilege revocation on `apply_standing_transition` (§M35 preparation §6), which fences the *target's own runtime role*, not a legacy-vs-target authority question | Cross-referenced to `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` §6, not re-derived |
| Legacy writer re-enable | `EXTERNAL_FACT_REQUIRED` | The legacy path is a manual, human-operated dashboard process this repository does not observe or control (re-confirmed, consistent with prior findings) |
| Process recovery (does the system recover cleanly from a restart during or after a disable?) | `LOCAL_ABSENT_VERIFIED` — no test exercises a process restart in combination with the disable/re-enable cycle | Fresh search this round; no such test found |
| State reconciliation (durable standing vs. the disable/re-enable cycle) | `LOCAL_EXISTING_VERIFIED`, narrowly — `Stage6DisableRecoveryIT.aLocalReEnableAfterDisableDoesNotCorruptThePreviouslyMutatedStanding` proves the standing mutated *before* a disable is untouched by the disable itself (same `statusVersion`, same standing), and that a subsequent, explicitly re-enabled command resumes correctly with exactly the expected transition count (no loss, no duplication) | Re-read in full this round |

**Summary, precisely scoped:** this repository has a real, tested,
**target-side-only** "flag off" capability with the specific properties
§M36 itself requires of a rollback (prior writes preserved, not
discarded). It has **no** tested or implemented capability addressing the
legacy side of a rollback, process-restart interaction, or the
admission-vs-execution race window — each of these remains an open gap a
future Item 8 decision would need external or additional local evidence to
close.

---

## 13. Disable / recovery model

```
W2_D_CANARY_GAP_PREMATURE_RECOVERY: CLOSED (preserved, unchanged)
```

**This document does not reinterpret this closed finding as proof of
production rollback readiness** — it is closed specifically because two
local tests (`Stage6StopConditionTest.aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation`
and `.anUnexpectedCommandFailureTriggersALocalStopDecision`, both re-read
in full this round) prove that the **local** `OFF` mode persists even after
the underlying fault is externally repaired, and that re-enabling requires
an explicit `setMode(...)` call — "the stop decision itself must not
auto-recover just because the underlying fault cleared" (the second test's
own assertion comment, quoted verbatim). This is a **mechanism-level**
guarantee about the local routing-policy object's own behavior, proven
under synthetic, single-process, local-Testcontainers conditions — it is
**not** evidence about real deployed infrastructure's restart behavior,
operator-tooling behavior, or the legacy side (§12), none of which this
finding's closure depends on or speaks to.

**Exact local test guarantees, re-confirmed this round:**

1. `OFF` mode blocks all target operations from the start of a session.
2. A mutation made before a disable is preserved unchanged by the disable.
3. Re-enable is always an explicit, non-automatic operator action.
4. Re-enable resumes cleanly — no lost or duplicated transition facts.
5. A stop decision outlives the repair of its underlying cause (privilege
   drift) — no automatic recovery.
6. A stop decision outlives the repair of its underlying cause (a
   transient resolver failure) — no automatic recovery.

---

## 14. Status divergence model

**Freshly inspected this round, from `Stage6CanaryTelemetry.java` and
`Stage6StopConditionTest.java`:**

| Fact | Classification |
|---|---|
| Metric: `account_lifecycle.stage6_canary.status_divergence`, a `LongCounter` with a single `reason` attribute. | `LOCAL_EXISTING_VERIFIED` |
| The class's own doc comment and the class-level design discipline (re-confirmed, §O11) mean this counter carries **no subject identity** — the same bounded, low-cardinality-only discipline as every other Stage-6 counter. | `LOCAL_EXISTING_VERIFIED` |
| Emitting source: `Stage6CanaryTelemetry.statusDivergenceDetected(String kind)`, a public method on a class that is "never a Spring bean" (its own doc comment) and is "instantiated directly by local test harnesses only." | `LOCAL_EXISTING_VERIFIED` |
| Whether **production main source** emits this metric: **no** — a repository-wide search this round for call sites of `statusDivergenceDetected(...)` found exactly one, in `Stage6StopConditionTest.java`'s `aSimulatedStandingDivergenceTriggersALocalStopDecision` test. | `LOCAL_ABSENT_VERIFIED` (an absence in main source) |
| Whether test-only: **yes**, confirmed by the search above. | `LOCAL_EXISTING_VERIFIED` |
| Whether divergence can be correlated to a subject: **no** — the counter carries no subject identity (row 2 above), and the test itself only asserts a boolean `divergence` fact locally, never persisting or attributing it. | `LOCAL_ABSENT_VERIFIED` |
| Whether divergence state persists (durably, beyond the metric emission itself): **no** — no table, row, or durable record of a "divergence" fact exists anywhere in the schema (re-confirmed by cross-checking the `account_lifecycle` migration set, unchanged since prior rounds' inspection). | `LOCAL_ABSENT_VERIFIED` |
| **The test's own comment, quoted verbatim this round:** "simulate an external comparison (the Canary Projection Low's operational relevance, `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — **not remediated here**)." | `LOCAL_EXISTING_VERIFIED` — the test's own author-level acknowledgment that this Low finding remains open |

**No unsupported rollback automation is inferred.** There is no real
target/legacy comparison mechanism anywhere in this repository — the
"divergence" a test observes is a hand-constructed mismatch between the
local DB row and a hardcoded "expected" value in the test method itself,
not a live comparison against any second, independent data source (the
legacy dashboard has none this repository could read). A future Item 8
methodology that wants "status divergence" as a rollback trigger input
(§8) would need this gap closed first — this document does not close it.

```
W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING: OPEN — Low (preserved, unchanged)
```

---

## 15. Telemetry continuity

**Methodology only — no current code claims to implement this.** Directly
informed by the "how fast a clean flag-off can happen" evidence-input
phrase (§1): a rollback decision's safety depends on trusting that the
telemetry informing it is complete and current, not stale or gapped.

| Continuity concern | Proposed methodology |
|---|---|
| Missing telemetry | A gap in any of the five `Stage6CanaryTelemetry` counters (route/cohort/command-outcome/stop-trigger/status-divergence) during the interval in question should be treated as `UNKNOWN_OBSERVATION_INTERVAL` (§22), never as "no problem occurred." |
| Delayed telemetry | An event's *occurrence* instant (where a durable DB timestamp exists, §2/§16 of the Item 1 preparation) should be treated as more authoritative than its *export/collection* instant for reconstructing whether a condition held at a given point — cross-referenced from the Item 1 preparation's own clock-authority model, not re-derived. |
| Counter gaps | Same treatment as missing telemetry. |
| Process restart | See §12 — no local test exercises this; a real restart's effect on in-flight rollback-relevant state is `EXTERNAL_FACT_REQUIRED`. |
| Exporter outage | A real deployed observability backend's own availability is `EXTERNAL_FACT_REQUIRED` — this repository's local tests use an in-memory OTel SDK (`Stage6ObservabilityIT`, cross-referenced not re-read this round) that cannot evidence real exporter behavior. |
| Unknown authority state | See §9, §10 — treated as disqualifying, not benign, under the fail-closed posture (§22). |
| Unknown writer state | Same. |

**If observation continuity cannot be established for some interval, this
document's proposed posture is: do not claim rollback-observation success
(or safety) for that interval** — consistent with, and not weaker than,
the fail-closed postures already established for Items 1–4.

---

## 16. Item 2 relationship

```
Policy Item 2: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
No rejection threshold is selected anywhere in this document.
```

**How future rollback observation may consume rejection evidence without
merging Item 2 into Item 8:** a future rollback-trigger model (§8) could
treat "the rejection rate exceeded its own separately-approved Item 2
bound" as one **input signal** among several (alongside failure-rate,
divergence, and fence-state signals) — but the rejection-rate *bound
itself* remains entirely Item 2's own, separately governed, numeric
decision (`STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md`, not
modified or reinterpreted here). Item 8 would consume the **outcome** of
Item 2's evaluation (breached / not breached) as a boolean-shaped trigger
input, never redefine or recompute Item 2's own rate formula.

---

## 17. Item 3 relationship

```
Policy Item 3: NEEDS_EXTERNAL_EVIDENCE (preserved, unchanged)
No failure threshold is selected anywhere in this document.
```

**Known failure-telemetry limitations, preserved exactly as the already-
accepted Item 3 preparation established, not resolved here:**

- A single failure-reason token, `"mutation_failed"`, collapses every
  distinct `RuntimeException` cause (a stale-version CAS race, a revoked
  privilege, or any other `DataAccessException`) into one bucket.
- Coarse cause granularity: no telemetry attribute distinguishes which of
  these caused any given `FAILURE` event.
- A post-commit, pre-`SUCCESS`-telemetry undercount is structurally
  possible (§20).

**Relevance to Item 8:** a future rollback-trigger model that wants to use
"the failure rate exceeded its bound" as an input signal (§8, §16's same
reasoning applied to failures) inherits these same limitations — it cannot
distinguish, from telemetry alone, whether an elevated failure rate
reflects a genuine defect worth rolling back for, or a benign cluster of
concurrent-write CAS races (already noted as an open, unresolved
ambiguity in the Item 3 preparation's own §12).

---

## 18. Item 4 relationship

```
Policy Item 4: NOT_READY (preserved, unchanged)
No volume threshold is selected anywhere in this document.
```

**Does meaningful rollback/stabilization observation require meaningful
traffic volume?** By the same structural reasoning already established for
Item 1's own relationship to Item 4
(`STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md` §8): a rollback
*window* that elapses under near-zero traffic would trivially show "no
problems detected," not because the system is healthy, but because no
activity occurred that could have revealed a problem. This applies with at
least equal force to Item 8 — a "safe to consider stable" determination
based on an empty or near-empty observation period would carry the same
false-confidence risk `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` already names
for Item 1/4. **No minimum volume/denominator value is chosen here** — that
remains Item 4's own, separately unresolved, numeric decision.

---

## 19. Item 6 relationship

```
Policy Item 6: NEEDS_APPROVAL_AUTHORITY (preserved, unchanged)
REAL_STAFF_ROSTER: NOT_CREATED (preserved, unchanged)
```

**Is future rollback observation staff-canary scoped, post-cutover
general-traffic scoped, or context dependent?** `Context dependent`,
per this round's own §1/§2 finding: Item 8's canonical text explicitly
frames itself around **two** distinct scales —

1. The **Stage-6-scoped** case (§M12.4 row 6, "Canary" — staff-only cohort)
   — the case Item 8's own row is actually written about ("Stage-6 is a
   scoped authority transfer"), where the relevant population for any
   future trigger/observation model would be exactly whatever cohort Item
   6 eventually approves.
2. The **general, full-context** case (§M36 itself, §M12.4 row 8
   "Stabilize") — a later, much larger-scope event this repository is not
   remotely near today, where the relevant population would be all
   Account Lifecycle traffic, not a staff cohort.

**No cohort population, size, or identity is assumed for either case.**

---

## 20. Transaction / telemetry asymmetry

```
NON_LEDGER_AUDIT_OBSERVATION (preserved, unchanged — not promoted)
```

**Preserved exactly as supplied, re-confirmed against the already-accepted
Item 3 preparation's own fresh source finding:** `PostgresAccountStandingRepository.applyTransition`'s
underlying DB transaction commits **before** `Stage6AccountCommandService.execute()`'s
`telemetry.commandOutcome(command, Stage6CommandOutcome.SUCCESS, null)`
call executes (§18 of the Item 3 preparation, cross-referenced not
re-derived). Therefore:

```
POSTCOMMIT_METRIC_UNDERCOUNT_POSSIBLE: preserved (a narrow, structural possibility, not a measured occurrence)
```

**How a future rollback/stabilization observation methodology should treat
durable transition vs. telemetry disagreement, proposed:** if the durable
`account_standing_transition` record shows more successful mutations than
the `command_outcome{outcome=success}` counter does for the same interval,
a future methodology should treat the **durable record as authoritative**
for "did the mutation actually happen," and the **telemetry gap as a
`MISSING_TELEMETRY`/observability defect**, not as evidence of an actual
system failure — the inverse of naively trusting telemetry over the
database. **This document does not claim this asymmetry is fixed, does not
quantify how often it occurs, and does not promote it beyond its existing
non-ledger classification.**

---

## 21. Rollback false-confidence risks

Analyzed as methodology risks — **not** claimed as currently occurring,
detected, or mitigated by any code in this repository:

- **Idle observation window:** a rollback-observation period with
  near-zero activity trivially shows "no problems," proving nothing (§18).
- **Tiny traffic volume:** the same instability risk already identified
  for Items 1–3's own rate formulas applies to any rollback-trigger rate
  input (§8, §16, §17).
- **Telemetry outage:** a gap during the observation period could mask a
  real problem entirely (§15).
- **Post-commit success undercount:** §20 — could make the system look
  less healthy (fewer successes recorded) than it durably is, a
  false-negative-leaning risk distinct from most other risks in this list.
- **Failure-cause collapse:** §17 — an elevated failure rate cannot be
  attributed to a specific cause from telemetry alone, risking either an
  unwarranted rollback (over-reaction to benign CAS races) or a missed one
  (under-reaction to a genuine defect masked among benign noise).
- **Rejection blindness:** §16, and the already-open
  `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` finding's own reasoning, applied
  to a rollback-observation context rather than a canary-exit context.
- **Stale writer ownership:** a rollback decision made while the true
  current writer cannot be confirmed (§9) risks acting on outdated
  assumptions.
- **Unverified fencing:** §9, §12 — a "rollback" that flips routing back to
  a legacy path never proven fenced is not the safe fallback §M36 assumes;
  it could reintroduce a split-brain the original fencing was meant to
  prevent.
- **Hidden legacy writes:** if the legacy path can be written to despite
  believed fencing (§8), a rollback decision made without detecting this
  would be working from a false picture of "what state is the legacy side
  actually in."
- **Target/legacy authority ambiguity:** the general form of the above two
  risks.
- **Status-divergence blind spot:** §14 — no real target/legacy comparison
  exists; a real divergence could go entirely undetected, exactly the
  still-open `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` Low.
- **Restart/redeploy boundary:** §12, §15 — untested interaction between a
  process restart and the disable/re-enable cycle.
- **Delayed exporter evidence:** §15 — real infrastructure lag between an
  event's occurrence and its observability could make a rollback decision
  based on stale data without anyone realizing it is stale.
- **Cohort/population mismatch:** §19 — conflating the Stage-6-scoped case
  with the full-context case, or vice versa, could apply the wrong
  population's evidence to the wrong decision.
- **Premature legacy-read-only assumption:** §11 — treating Item 8's
  eventual resolution as automatically qualifying for `LEGACY_READ_ONLY`
  without the separate governance act that state actually requires.
- **Rollback path not actually exercised:** the entire "flag off"
  mechanism (§12) has been tested only under synthetic, single-process,
  local-Testcontainers conditions — a real rollback executed for the first
  time under real production conditions would be exercising a path whose
  *real-world* behavior remains, in its entirety, `EXTERNAL_FACT_REQUIRED`.

**No mitigation value (a specific bound, exclusion rule, or tolerance) is
selected for any risk above.**

---

## 22. Fail-closed observation model

**`PROPOSED_METHODOLOGY` — not a claim about current automated behavior,
since no automated Item 8 evaluator, or automated rollback-trigger pipeline
of any kind (§8), exists in this repository today.**

If future evidence presents any of the following, the process must **not**
claim Item 8 is satisfied (i.e., must not treat a rollback-observation
period as having demonstrated safety) for the affected interval:

| Condition | Required posture |
|---|---|
| `UNKNOWN_AUTHORITY_STATE` | Do not assume which side is currently authoritative (§9, §10). |
| `UNKNOWN_WRITER_STATE` | Do not assume the target or legacy writer's current activity/inactivity. |
| `UNVERIFIED_FENCE_STATE` | Do not treat a rollback as a safe fallback if the legacy fence's own state cannot be confirmed (§9, §12). |
| `MISSING_TELEMETRY` | Do not treat a telemetry gap as "nothing happened" (§15, §20). |
| `UNKNOWN_OBSERVATION_INTERVAL` | Do not compute or report elapsed observation time without a verifiable start/end boundary (§4, §5). |
| `CONFLICTING_TRANSITION_EVIDENCE` | Do not resolve a durable-record-vs-telemetry disagreement (§20) by picking whichever reading is more favorable; disclose it, and prefer the durable record for "did it happen." |
| `UNVERIFIED_ROLLBACK_CAPABILITY` | Do not assume the "flag off" mechanism's local-test guarantees (§12, §13) transfer unchanged to a real deployed environment without separate verification. |
| `UNKNOWN_ROUTING_STATE` | Do not assume `RoutingDecision` for the relevant population is known if it cannot be confirmed. |
| `UNKNOWN_POPULATION` | Do not evaluate a rollback decision against an assumed cohort/traffic population if it cannot be confirmed (§19). |
| `UNKNOWN_VOLUME_SUFFICIENCY` | Do not treat an idle or near-idle observation period as evidence of safety (§18, §21). |
| `UNRESOLVED_REJECTION_THRESHOLD` | Do not treat rejection-rate evidence as conclusive while Item 2 itself remains unresolved (§16). |
| `UNRESOLVED_FAILURE_THRESHOLD` | Do not treat failure-rate evidence as conclusive while Item 3 itself remains unresolved (§17). |

This mirrors the same "ambiguous ≠ success" discipline already canonical
for §M35/§DP17 and the accepted `EV-H` STOP condition, and the equivalent
postures already prepared for Items 1, 2, 3, and 4 — applied here to
rollback-observation evidence specifically.

---

## 23. Symbolic temporal model

**Symbolic variables only — no numeric value anywhere below.**

```
T_start                       the instant a future rollback-observation period begins (§4)
T_end                         the instant it ends (§5)
T_elapsed = T_end - T_start
T_observed <= T_elapsed       -- PROPOSED_METHODOLOGY: T_observed excludes
                                  any interval for which continuity (§15)
                                  cannot be established, analogous to the
                                  T_clean <= T_elapsed treatment already
                                  proposed (not claimed canonical) for
                                  Item 1
T_stable <= T_observed        -- PROPOSED_METHODOLOGY: T_stable further
                                  excludes any sub-interval during which a
                                  §8-class trigger condition was active or
                                  unresolved
T_rollback_observation         a future, unassigned duration value — Item
                                8's own eventual decision, NOT assigned here
```

**No formula above is claimed canonical.** §M36 itself states only "a
bounded period" — it supplies no decomposition into `T_observed`/`T_stable`
sub-quantities; this decomposition is offered as a `PROPOSED_METHODOLOGY`
scaffold, by structural analogy to Item 1's own already-accepted symbolic
model, not because canonical text requires it.

---

## 24. Symbolic health model

**Entirely `PROPOSED_METHODOLOGY` — no canonical document defines an
equivalent structure for Item 8 by name.**

```
H_window =
    H_failure                 -- Item 3's bound not breached (§17)
    AND H_rejection            -- Item 2's bound not breached (§16)
    AND H_divergence            -- no unresolved status divergence (§14)
    AND H_writer                -- writer/authority state confirmed, not ambiguous (§9, §10)
    AND H_telemetry              -- observation continuity established (§15)
```

**This is illustrative only.** No canonical document (§M36, Item 8's own
row, or §4.3 by direct extension) defines this exact five-predicate
conjunction for Item 8. It is modeled here by structural analogy to §4.3's
own multi-bullet "clean window" structure (Item 1's domain), offered as one
possible shape a future decision could adopt, adapt, or reject entirely.
**No numeric threshold underlies any predicate above** — each is a boolean
placeholder for a separately-governed policy decision (Items 2, 3, 4, 6,
7) or a separately-established observability capability (§14, §15), none
of which this document resolves.

---

## 25. Future external evidence

**All values below are `NOT_COLLECTED`. External evidence collection
remains `NOT_AUTHORIZED`.**

```
observation_start:              NOT_COLLECTED
observation_end:                NOT_COLLECTED
authority_state_history:        NOT_COLLECTED
writer_state_history:           NOT_COLLECTED
routing_state_history:          NOT_COLLECTED
fencing_evidence_reference:     NOT_COLLECTED
failure_evidence_reference:     NOT_COLLECTED
rejection_evidence_reference:   NOT_COLLECTED
volume_evidence_reference:      NOT_COLLECTED
status_divergence_reference:    NOT_COLLECTED
telemetry_continuity:           NOT_COLLECTED
rollback_capability_reference:  NOT_COLLECTED
rollback_trigger_history:       NOT_COLLECTED
legacy_write_evidence:          NOT_COLLECTED
target_write_evidence:          NOT_COLLECTED
reviewer:                       NOT_COLLECTED
evidence_timestamp:             NOT_COLLECTED

EXTERNAL EVIDENCE COLLECTION: NOT_AUTHORIZED
```

---

## 26. Observation-window options

**Conceptual models only. No option is selected, ranked, or given a
numeric/duration value.**

| Option | Conceptual shape |
|---|---|
| A. Fixed observation interval | A single symbolic `T_rollback_observation`, elapsed-time-only, mirroring §M36's literal "bounded period" language most directly. |
| B. Fixed interval plus health predicates | Option A combined with the §24 `H_window`-style conjunction — temporal completion is necessary but not sufficient. |
| C. Divergence-bounded interval | The window's effective end (or the "still safe to roll back" answer) is governed by a divergence/health signal (§14, §17) rather than, or in addition to, elapsed time — the `DIVERGENCE_BOUNDED` shape from §7. |
| D. Event-driven rollback-readiness model | No fixed window at all — "is it still safe to roll back" is evaluated continuously against live signals, closer to §M36's own single-decision-point flowchart than to a duration-based model. |
| E. Equivalent independently-reviewable model | Open by definition — any model whose "is rollback still safe" determination an independent reviewer can reproduce from the same raw evidence. |

**No option above is marked selected.** A future decision could combine
elements of more than one (e.g., B as the base with C's divergence
sensitivity layered on top), which this document does not foreclose or
presuppose. **No duration, hours, minutes, or days value is attached to any
option.**

---

## 27. Rollback decision template

**Blank template. All fields `NOT YET AVAILABLE`. No decision is made by
populating this section.**

```
policy_item:                     8 — Rollback decision / observation window
observation_model:               NOT YET AVAILABLE
duration_value:                  NOT YET AVAILABLE
duration_unit:                   NOT YET AVAILABLE
start_condition:                 NOT YET AVAILABLE
end_condition:                   NOT YET AVAILABLE
rollback_trigger_model:          NOT YET AVAILABLE
authority_state_reference:       NOT YET AVAILABLE
writer_state_reference:          NOT YET AVAILABLE
fencing_reference:               NOT YET AVAILABLE
rejection_policy_reference:      NOT YET AVAILABLE
failure_policy_reference:        NOT YET AVAILABLE
volume_policy_reference:         NOT YET AVAILABLE
divergence_reference:            NOT YET AVAILABLE
telemetry_continuity_reference:  NOT YET AVAILABLE
rollback_capability_reference:   NOT YET AVAILABLE
authority_identity:              NOT YET AVAILABLE
authority_basis:                 NOT YET AVAILABLE
independent_reviewer:            NOT YET AVAILABLE
decision_result:                 NOT MADE
decision_timestamp:              NOT YET AVAILABLE
rationale:                       NOT YET AVAILABLE
revalidation_triggers:           NOT YET AVAILABLE
```

---

## 28. Readiness reassessment criteria

**Readiness is NOT changed by this document.** Prepared only as conditions
that would later justify reevaluating Item 8 (currently
`NEEDS_EXTERNAL_EVIDENCE`):

- Canonical Item 8 semantics are reproduced and independently verifiable
  (this document's §1–§3 claim to satisfy this, subject to independent
  audit — this document does not certify itself).
- An observation model is prepared and, ideally, narrowed by an authorized
  decision among the §26 options.
- A rollback-trigger methodology is prepared and narrowed (§8).
- Policy Item 7's writer-fencing mechanism is eventually resolved, to the
  extent a chosen Item 8 model depends on knowing the fence's own
  verification method (§9, §12).
- An authority model is established — at minimum, the M8-positioning
  ambiguity this document identifies (§2) is confirmed or corrected by a
  future authorized review.
- Sibling policy decisions (Items 1, 2, 3, 4, 6) are available where a
  chosen Item 8 model depends on them (§16–§19), or Item 8 is explicitly
  sequenced independently of one or more of them.
- Rollback capability is externally evidenced — the local-test-only
  guarantees in §12/§13 are confirmed (or corrected) against a real
  deployed environment.
- Actual external/live evidence is available (§25's field shape exists;
  its population remains external and unauthorized).
- Approval authority is established for this decision class (currently
  `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, §33).
- No unresolved local methodology blocker remains.

**None of the above is claimed satisfied by this document.**

---

## 29. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`,
lineage head `64fb0daae4c2cb1f22cdcf5d714bf14770c166b7`):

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

## 30. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

Unchanged by this document. Rollback-window-methodology preparation is a
technical specification exercise; it does not mutate approval-authority
governance in any way. **No rollback-window decision, and no rollback
trigger, is authorized merely because methodology exists** — the
methodology in this document narrows the *shape* of a future decision; it
does not make that decision.

---

## 31. Staff identity boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
REAL_STAFF_ROSTER: NOT_CREATED
```

Unchanged by this document. §19's discussion of cohort scoping references
the existing M12.4 "Canary" (staff-only) framing as a **structural** fact
about what Item 8's Stage-6-scoped case would apply to — it does not
select, propose, or bias toward any staff-identity mechanism
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` remains the sole document
addressing that separate open item).

---

## 32. Policy 7 / EV-H boundary

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
WRITER_SWITCH: NONE
```

Unchanged by this document. §9's discussion of writer-fencing dependency
references the existing `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`
content as a **structural** input to Item 8's own methodology — it does not
select, evaluate for suitability, or advance any specific §M35 mechanism.

---

## 33. Low ledger

Preserved exactly, unchanged by this document:

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low (directly
  relevant to §14/§21, re-confirmed still open this round by the test's
  own comment)
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low

**CLOSED (unchanged, remain closed):**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY` — re-confirmed, not reinterpreted
  beyond its own scope (§13)
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

---

## 34. Non-ledger observations

Preserved, none promoted to the canonical Low ledger:

1. `Stage6AccountCommandService` malformed-input validation may throw
   before Stage-6 telemetry emission. — `NON_LEDGER_AUDIT_OBSERVATION`
   (unchanged).
2. No Stage-6 service/integration test currently drives a real
   stale-version CAS conflict through `Stage6AccountCommandService` and
   verifies `FAILURE`/`mutation_failed` telemetry. — `NON_LEDGER_AUDIT_OBSERVATION`
   (unchanged).
3. `PostgresAccountStandingRepository` commits before `SUCCESS` telemetry
   dispatch, creating a possible post-commit/pre-telemetry
   success-undercount window (§20). — `NON_LEDGER_AUDIT_OBSERVATION`
   (unchanged).

**New local observations discovered this round**, recorded at the same
non-canonical level, per the task's explicit instruction:

4. No admission-vs-execution-fence guarantee is tested for the local
   canary-disable mechanism — existing tests prove new commands are
   refused after disable, but none proves the behavior of a command
   already mid-execution at the instant of disable (§12). — `LOCAL_AUDIT_OBSERVATION`.
5. No process-restart interaction test exists for the disable/re-enable
   cycle (§12). — `LOCAL_AUDIT_OBSERVATION`.
6. The linkage between any `stop_triggered` telemetry signal and the
   actual `disable()` action is, in every existing test, two separate,
   manually-sequenced statements — no automated trigger-to-action pipeline
   exists anywhere in this repository (§8). — `LOCAL_AUDIT_OBSERVATION`.

**No canonical finding is created by this document.**

---

## 35. Safe local actions (what this document does)

- Canonical Item 8 definition extraction, including the M12.4 stage-table
  distinction between Stage-6's own "flag off" and Stage-8's "traffic
  fallback only" (§1).
- M8/M12.4 positioning analysis, without asserting an unproven 1:1 mapping
  (§2).
- Item 1 vs. Item 8 relationship re-verification (§3).
- Rollback observation start/end/contiguity modeling, no durations (§4–§6).
- Fixed vs. divergence-bounded model comparison, none selected (§7).
- Rollback-trigger model, hard-separated from duration (§8).
- Writer-fencing, authority-transfer, and legacy-read-only relationship
  analysis, no authorizations (§9–§11).
- Local rollback-capability inventory, precisely scoped (§12).
- Disable/recovery model re-confirmation, not reinterpreted (§13).
- Status-divergence model inspection, gap preserved open (§14).
- Telemetry-continuity methodology (§15).
- Items 2, 3, 4, 6 relationship analysis, no thresholds or cohorts (§16–§19).
- Transaction/telemetry asymmetry treatment, non-ledger preserved (§20).
- False-confidence risk analysis (§21).
- Fail-closed observation posture (§22).
- Symbolic temporal and health models, both marked proposed (§23, §24).
- Future-evidence field specification, nothing collected (§25).
- Observation-window option enumeration, none selected (§26).
- Blank decision-record template (§27).
- Readiness-reassessment criteria preparation, not applied (§28).

---

## 36. Prohibited actions (explicitly NOT done by this document)

- No numeric rollback duration.
- No observation-window duration.
- No rollback trigger selected.
- No failure/rejection threshold selected.
- No minimum volume.
- No policy approval.
- No policy resolution.
- No readiness mutation.
- No writer-fencing selection.
- No authority transfer.
- No writer switch.
- No rollback execution.
- No production cutover.
- No stabilization entry.
- No legacy read-only transition.
- No legacy retirement.
- No external evidence collection.
- No real canary.
- No `EXTERNAL_CERTIFIED`.
- No `TARGET_AUTHORITY`.
- No M8 advancement.
- No merge.
- No push.
- No promotion of any non-ledger observation to the canonical Low ledger.
- No Policy Item 9 or 10 creation.

---

## 37. Validation performed this round

- Fresh, full read of `MIGRATION_ROADMAP.md` §M8 (state machine and
  transition table), §M12.4 (the complete 11-row, rows 0–10, Authority
  transfer stage table), §M34 (cutover checklist), §M35 (cross-referenced,
  not re-read in full — already fresh from the prior accepted preparation),
  §M36 (Rollback Strategy, in full), §M37/§M38 (test/observability
  headers, for context).
- Fresh read of `DEFERRED_EXTERNAL_GATES.md` §4 (the three-moment ledger
  structure), §4.3, and §5 row 8 (verbatim).
- Fresh, full read of `Stage6DisableRecoveryIT.java` (both tests) and
  `Stage6StopConditionTest.java` (all four tests) — not merely cited from
  a prior document.
- Repository-wide search this round for every call site of
  `Stage6CanaryTelemetry.statusDivergenceDetected(...)` — found exactly
  one, in test code, none in `main/java`.
- Repository-wide search this round confirming, again, zero
  `stopTriggered(...)` call sites in `main/java`.
- Cross-checked this document's own findings against all six prior
  accepted Stage-6 preparation documents for consistency — no drift found
  on any shared fact (outcome enums, reason tokens, telemetry counters,
  the writer-fencing target-side model).
- No test suite was executed in this round (documentation-only
  preparation).
- No lint/typecheck/build applicable — no source, config, migration, or
  test file was modified.

---

## 38. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_POLICY_ITEM8_ROLLBACK_OBSERVATION_WINDOW_PREPARATION.md`).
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
Accepted lineage head:          64fb0daae4c2cb1f22cdcf5d714bf14770c166b7
Accepted dossier head:          85a98e6759f38779daa80fb5ba8123b4a906358c
POLICY8_READINESS:              NEEDS_EXTERNAL_EVIDENCE
POLICY8_DECISION:               NOT MADE
POLICY8_APPROVED:               NO
POLICY8_RESOLVED:               NO
NUMERIC_ROLLBACK_OBSERVATION_DURATION_SELECTED: NO
ROLLBACK_TRIGGER_SELECTED:      NO
POLICY1_READINESS:              NEEDS_EXTERNAL_EVIDENCE
POLICY2_READINESS:              NEEDS_EXTERNAL_EVIDENCE
POLICY3_READINESS:              NEEDS_EXTERNAL_EVIDENCE
POLICY4_READINESS:              NOT_READY
POLICY6_READINESS:               NEEDS_APPROVAL_AUTHORITY
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
EV_H_COLLECTION:                NOT_AUTHORIZED
STAFF_IDENTITY_SELECTION:       UNRESOLVED
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER:                  APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
Policies approved:               0 / 8
Policies resolved:               0 / 8
External evidence collection:    NOT_AUTHORIZED
Real Stage-6 production staff canary: NOT_AUTHORIZED
Production Cutover:              NOT_AUTHORIZED
Writer Switch:                   NONE
Account Lifecycle M8:            LEGACY_AUTHORITY
targetProvisioned:               false
EXTERNAL_CERTIFIED:              NO / DEFERRED
TARGET_AUTHORITY:                NOT_AUTHORIZED
Legacy Read-Only:                NOT_AUTHORIZED
Legacy Retirement:                NOT_AUTHORIZED
Merge:                           NOT_AUTHORIZED
Push:                            NOT_AUTHORIZED
```

---

## 41. Next step (not performed here)

If this methodology package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task — would be: (a)
confirming or correcting the §2 M8/M12.4 positioning mapping through a
dedicated, focused canonical review; (b) a decision narrowing the
observation-window model (§7, §26) and the rollback-trigger model (§8),
likely deferred until Policy Item 7's fencing mechanism is resolved (§9,
since several trigger candidates depend on it); (c) closing the local
capability gaps identified in §12/§34 (admission-vs-execution race,
process-restart interaction) as engineering tasks separate from this
policy-preparation round; (d) only after Items 1, 2, 3, 4, 6, and 7 are
separately resolved (or explicitly sequenced independently of Item 8) and
`APPROVAL_AUTHORITY_ESTABLISHED` becomes true, populating the
decision-record template (§27) for the first time — itself still far
upstream of any real cutover, stabilization, or rollback event.

---

## 42. Verdict

```
READY_FOR_STAGE6_ITEM8_ROLLBACK_WINDOW_PREP_AUDIT
```
