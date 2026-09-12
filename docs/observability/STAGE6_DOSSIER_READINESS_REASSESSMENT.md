# Wave 2 — Stage 6 Dossier Readiness Reassessment (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / READINESS REASSESSMENT PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **DOSSIER READINESS CHANGES APPLIED** | **NONE** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT AUTHORIZED** |
| **SOURCE DOSSIERS** | `42db64a0a702674b996cf3c9b17d06f1eb3da190` (`docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md`) |
| **SOURCE LOCAL EVIDENCE** | `e1b2ba49e18fca3b23c527a8c1718eb5fe31eded` (`docs/observability/STAGE6_LOCAL_DECISION_EVIDENCE.md`) |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`, or any canonical architecture document.
It answers exactly one question, defined in §1 below, and nothing else.

**Test-count correction carried into this round (informational only, no
dossier is touched):** `STAGE6_LOCAL_DECISION_EVIDENCE.md` §10/§13 states "45
tests across 9 classes." This round's certified local test reproduction
(`LOCAL_TEST_REPRODUCTION: PASS_WITH_COUNT_DIFFERENCE`) instead records
**10 unique test classes, 46 tests, 0 failures, 0 errors, 0 skipped**. Per
this round's certification, the former 45/9 figure was an informational
reporting error in that document's narrative text, not a real
failure/regression — this document does not re-derive or explain the
mechanism of that earlier miscount, since doing so would require re-running
the suite itself, which is out of this documentation-only round's scope.
Both counts agree on the outcome that matters for every dossier below:
**0 failures, 0 errors** either way. This correction changes no PASS/FAIL
outcome and is **not** used below to argue for a stronger readiness upgrade
than the qualitative evidence already supports — a corrected count is not
additional evidentiary strength.

---

## 1. Purpose

Answer only: *"Given the now-certified local evidence in
`STAGE6_LOCAL_DECISION_EVIDENCE.md`, should any CURRENT dossier readiness
classification in `STAGE6_POLICY_APPROVAL_DOSSIERS.md` be proposed for change
in a future dedicated dossier update?"*

This document does not make that change. It recommends whether a future,
separately audited **DEDICATED DOSSIER READINESS UPDATE** task should be
commissioned, and for which items.

---

## 2. Document authority

`STAGE6_POLICY_APPROVAL_DOSSIERS.md` (`42db64a0`) remains the sole readiness
authority for the 8 Policy Items. This document is subordinate to it, to
`STAGE6_POLICY_DECISION_PROPOSALS.md`, to `STAGE6_LOCAL_DECISION_EVIDENCE.md`,
and to the full canonical precedence chain
(`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md`, per `docs/architecture/README.md`). Nothing
below overrides any of them. Where this document's candidate readiness
differs from the accepted baseline, the accepted baseline remains in force
until a dedicated, separately audited update changes it.

---

## 3. Accepted readiness baseline (verified fresh against `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §12)

| Item | Accepted baseline (verified) |
|---|---|
| 1 | `NEEDS_EXTERNAL_EVIDENCE` |
| 2 | `NEEDS_EXTERNAL_EVIDENCE` |
| 3 | `NEEDS_EXTERNAL_EVIDENCE` |
| 4 | `NOT_READY` (blocked upstream on Item 6) |
| 5 | `NOT_READY` (Path A needs a local formal write-up; Path B has no design to evaluate) |
| 6 | `NEEDS_APPROVAL_AUTHORITY` |
| 7 | `NEEDS_EXTERNAL_EVIDENCE` |
| 8 | `NEEDS_EXTERNAL_EVIDENCE` |

This matches the prompt's expected baseline exactly; the repository, not the
prompt, is treated as authoritative, and the two agree.

---

## 4. Readiness semantics (as defined by the accepted dossier — not reinvented here)

`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §0 defines an evidence-classification
scheme (`LOCAL_EXISTING` / `LOCAL_DERIVABLE` / `EXTERNAL_PREEXECUTION_REQUIRED`
/ `LIVE_STAGE6_REQUIRED` / `POLICY_JUDGMENT_REQUIRED` /
`APPROVAL_AUTHORITY_REQUIRED`) and answers *"what evidence must be ready
before a future approver can decide"* — not *"what is the decided value."*
The five allowed readiness labels describe **dossier evidence-readiness
state**, not **policy approval state**:

- `NOT_READY` — a hard local or structural blocker exists; the dossier
  cannot yet be meaningfully evaluated even for evidence-completeness.
- `NEEDS_LOCAL_ANALYSIS` — the remaining gap is local/derivable work (no
  external contact, no organizational input required).
- `NEEDS_EXTERNAL_EVIDENCE` — local/derivable work is as complete as it can
  be; the remaining gap requires `EXTERNAL_PREEXECUTION_REQUIRED` and/or
  `LIVE_STAGE6_REQUIRED` evidence.
- `NEEDS_APPROVAL_AUTHORITY` — the remaining gap is `APPROVAL_AUTHORITY_REQUIRED`
  (organizational roster, governance-model selection, or `APPROVAL_AUTHORITY_ESTABLISHED`
  itself) rather than any further evidence.
- `LOCAL_DRAFT_READY` — not currently used by any of the 8 items; would mean
  local+derivable evidence is complete AND no external/approval-authority gap
  remains for the dossier's own evidence-readiness purpose (this is still not
  the same as "policy approvable").

**Explicit distinction preserved throughout this document:** "dossier
evidence is locally complete" (a §0 evidence-readiness fact) is never
treated as "the Policy Decision is approvable" (`STAGE6_POLICY_APPROVAL_DOSSIERS.md`
§11/§12's "Can be approved today?" question, which additionally requires
`APPROVAL_AUTHORITY_ESTABLISHED` — §10 — to exist at all, independent of how
complete the evidence is). A dossier can legitimately reach a "local analysis
complete" candidate state while its item remains **NO** on approvability,
because `APPROVAL_AUTHORITY_ESTABLISHED` does not exist for any of the 8
items and this document does not, and cannot, establish it.

---

## 5. Policy Item 1 reassessment — Clean-window duration

1. **Current accepted readiness:** `NEEDS_EXTERNAL_EVIDENCE`.
2. **Certified new local evidence:** every §4.3 exit-gate mechanism has a
   green local test this round (isolation, illegal transitions, privilege
   drift, status divergence); the five `Stage6CanaryTelemetry` signals are
   confirmed as the correct future aggregation inputs; the Item 1 ↔ Item 4
   pairing is confirmed as canonical text, not inference.
3. **Local gap remaining:** none identified beyond what is already recorded
   — the local evidence document's own conclusion (§1,
   `ITEM1_LOCAL_EVIDENCE_STATUS`) is that no further local-only step exists.
4. **External pre-execution gap remaining:** real target-environment traffic
   volume; comparable Wave-0/Wave-1 shadow-comparison windows once produced.
5. **Live Stage-6 gap remaining:** window validation under real traffic
   (`LIVE_STAGE6_REQUIRED_UNTOUCHED`).
6. **Approval-authority gap remaining:** yes — `APPROVAL_AUTHORITY_ESTABLISHED`
   does not exist, and the duration/volume value itself is
   `POLICY_JUDGMENT_REQUIRED`.
7. **Upstream policy dependencies:** Item 4 (explicit canonical pairing —
   "must pair with item 4"); shares an evidence base with Item 8.
8. **Does new local evidence remove the current readiness blocker? NO.** The
   blocker named by `NEEDS_EXTERNAL_EVIDENCE` was never "no local mechanism
   exists" — it was "no real target-environment traffic exists." The new
   evidence strengthens confidence that the *mechanisms* the exit gate needs
   are present and green; it supplies zero traffic data. `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`
   remains open and is untouched by mechanism-level green tests, per the
   local evidence document's own explicit caveat.
9. **Candidate readiness:** `NEEDS_EXTERNAL_EVIDENCE` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** the certified evidence closes local/derivable gaps
    only (per §0's own scheme) and never touches `EXTERNAL_PREEXECUTION_REQUIRED`
    or `LIVE_STAGE6_REQUIRED` evidence. Counters existing and passing tests
    is not traffic data — this is the exact reasoning `STAGE6_LOCAL_DECISION_EVIDENCE.md`
    §1 itself uses to avoid overclaiming.
12. **What this change would not mean:** nothing — no change is proposed.
    Had a change been proposed, it would not mean a duration, volume, or
    threshold value exists; only that the evidence-readiness classification
    changed.

---

## 6. Policy Item 2 reassessment — Maximum rejection threshold

1. **Current accepted readiness:** `NEEDS_EXTERNAL_EVIDENCE`.
2. **Certified new local evidence:** a complete, closed, ten-token
   rejection/stop-reason taxonomy (six `command_outcome` reasons + four
   `stop_triggered` reasons), each mapped to source, observability, and (where
   applicable) `EV-C` scenario correspondence; confirmed a category-scoped
   model could be *defined* today against these ten tokens without new code.
3. **Local gap remaining:** none for taxonomy enumeration; the "is
   category-scoping worth the bookkeeping" judgment is explicitly
   `LOCAL_DERIVED_PARTIAL`, not complete, and is inherently a
   frequency-dependent judgment, not a local-derivation gap.
4. **External pre-execution gap remaining:** real rejection-rate-at-volume
   data against the real provider/target (needed to know which categories
   fire and how often).
5. **Live Stage-6 gap remaining:** live-canary rate validation of whatever
   threshold is eventually chosen.
6. **Approval-authority gap remaining:** yes — the actual threshold value and
   the flat-vs-category choice are `POLICY_JUDGMENT_REQUIRED`;
   `APPROVAL_AUTHORITY_ESTABLISHED` does not exist.
7. **Upstream policy dependencies:** none canonical; only an indirect
   relationship to Item 6 (cohort size shapes expected volume), per the
   accepted dossier's own framing ("not a hard canonical dependency the way
   Item 4 → Item 6 is").
8. **Does new local evidence remove the current readiness blocker? NO.**
   Taxonomy completeness answers "what are the possible reasons," not "what
   rate is acceptable at real volume" — the blocker `NEEDS_EXTERNAL_EVIDENCE`
   names is squarely the latter. Confusing taxonomy completeness with
   threshold evidence is explicitly the error this reassessment task warns
   against (Item 2 instructions) and it is not made here.
9. **Candidate readiness:** `NEEDS_EXTERNAL_EVIDENCE` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** every new finding is `LOCAL_EXISTING_VERIFIED` or
    `LOCAL_DERIVED_PARTIAL` per the local evidence document's own tagging;
    none reaches `EXTERNAL_REQUIRED_UNTOUCHED`, which is where the actual
    blocker lives.
12. **What this change would not mean:** nothing — no change proposed. It
    would specifically not mean any rejection rate, flat/category choice, or
    numeric threshold has been decided or even narrowed.

---

## 7. Policy Item 3 reassessment — Maximum failure threshold

1. **Current accepted readiness:** `NEEDS_EXTERNAL_EVIDENCE`.
2. **Certified new local evidence:** re-confirmed (fresh grep/read this
   round) that `PLATFORM_ARCHITECTURE.md` §O36 rows 1–12 name no Account
   Lifecycle / Stage-6 tier; re-confirmed §O39's multi-window, multi-burn-rate
   **method** is platform-wide locked (numbers open); confirmed the existing
   `command_outcome{outcome}` three-value counter already shapes the data a
   failure-rate calculation would need, with only one local `FAILURE`
   scenario existing in code today (privilege/DB-level failure at the
   mutation boundary).
3. **Local gap remaining:** none identified — methodology-adoption analysis
   is `LOCAL_DERIVED_COMPLETE` per the local evidence document.
4. **External pre-execution gap remaining:** real failure-rate-at-volume
   data; confirmation of other real-world failure modes (network partition,
   pool exhaustion) a hosted deployment could hit that the local suite has
   no analogue for.
5. **Live Stage-6 gap remaining:** live-canary rate validation.
6. **Approval-authority gap remaining:** yes — the burn multipliers, window
   sizes, and/or flat-rate value are `POLICY_JUDGMENT_REQUIRED` even once
   real data exists; `APPROVAL_AUTHORITY_ESTABLISHED` does not exist.
7. **Upstream policy dependencies:** none canonical beyond sharing an
   evidence class with Item 2.
8. **Does new local evidence remove the current readiness blocker? NO.**
   The blocker is the absence of real failure-rate data and of the numeric
   threshold itself — a locked *method* (already true before this round, per
   the accepted dossier) does not supply either. No numeric SLO, burn
   multiplier, or failure percentage is proposed anywhere in this document,
   matching the instruction not to invent a threshold.
9. **Candidate readiness:** `NEEDS_EXTERNAL_EVIDENCE` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** the certified evidence reconfirms (does not newly
    establish) a fact the accepted dossier already cited; it adds
    instrumentation-shape detail, not real-volume data.
12. **What this change would not mean:** nothing — no change proposed. It
    would not mean the §O39 method is formally adopted for Account
    Lifecycle by policy decision, nor that any burn-rate number exists.

---

## 8. Policy Item 4 reassessment — Minimum meaningful command/event volume

1. **Current accepted readiness:** `NOT_READY` (blocked upstream on Item 6).
2. **Certified new local evidence:** a purely symbolic volume-model formula
   (`expected_window_commands`, `is_window_meaningful`) with every variable
   classified by dependency (`cohort_size` → Item 6; `active_member_fraction`
   and `expected_commands_per_active_member` → live/external; `minimum_floor`
   shape → local-derivable, value → policy judgment); a structural proof that
   near-zero volume trivially (and vacuously) satisfies every §4.3
   zero-tolerance bullet, grounded in inspection of that bullet list itself.
3. **Local gap remaining:** none for the model's *shape* — it is
   `LOCAL_DERIVED_COMPLETE`. The model's *values* are not a local gap at all;
   they are downstream of Item 6 and of live/external data, per the
   dependency table itself.
4. **External pre-execution gap remaining:** none directly stated as
   pre-execution-only for this item; the "real observed volume" gap is
   folded into the live-Stage-6 row below (the accepted dossier's own §12
   row 4 lists it under both "hosted evidence" and marks it circular with
   live observation).
5. **Live Stage-6 gap remaining:** real observed command/event volume — and
   this is explicitly circular with the floor decision itself (the floor
   must be set before the window that would produce this data), per both
   the accepted dossier and the local evidence document.
6. **Approval-authority gap remaining:** yes, and it is the dominant one —
   `cohort_size(cohort)` is an organizational fact this repository cannot
   supply; it requires Item 6's resolution first, which itself requires
   `APPROVAL_AUTHORITY_ESTABLISHED`.
7. **Upstream policy dependencies:** **Item 6** (explicit, canonical, and now
   further concretized: the symbolic model's very first variable is
   `cohort_size(cohort)`, undefined without Item 6).
8. **Does new local evidence remove the current readiness blocker? NO** —
   but it materially sharpens *why* the blocker is `NOT_READY`. Before this
   round, the accepted dossier already named Item 6 as the blocker; the new
   symbolic model formalizes that exactly one variable in the entire model
   (`cohort_size`) is the point of total dependency, and that no other
   variable in the model could be resolved even if `cohort_size` were known
   today (the other three are live/external/policy-judgment regardless).
   This does not remove the blocker — Item 6 is still fully unresolved — so
   the item is not "more locally analyzed and therefore closer to ready" in
   a way that changes its label; it is exactly as blocked as before, now
   with a more precise account of the block.
9. **Candidate readiness:** `NOT_READY` (unchanged). `NEEDS_LOCAL_ANALYSIS`
   was considered and rejected: it would misrepresent the blocker as
   "further local work would help," but the local evidence document itself
   concludes the symbolic model is `LOCAL_DERIVED_COMPLETE` — no further
   local-only step exists. `NEEDS_APPROVAL_AUTHORITY` was also considered
   and rejected: Item 4's own approval authority is entirely inherited
   through Item 6, and the accepted dossier deliberately keeps this
   distinction (Item 4 ≠ Item 6) — collapsing Item 4 into
   `NEEDS_APPROVAL_AUTHORITY` would blur that Item 4 additionally needs
   live/circular volume data Item 6 alone would not supply.
10. **Change proposed? NO.**
11. **Justification:** the new evidence is a complete local model, not new
    evidence *closing* any part of the blocker. `NOT_READY` remains the most
    accurate label because the item cannot yet be meaningfully evaluated for
    even its own evidence-completeness independent of Item 6.
12. **What this change would not mean:** nothing — no change proposed; in
    particular this does not mean a cohort size, fraction, or floor
    coefficient has been chosen or implied.

---

## 9. Policy Item 5 reassessment — Backlog/lag threshold (HIGHEST PRIORITY)

1. **Current accepted readiness:** `NOT_READY` (Path A needs a local formal
   write-up; Path B has no design to evaluate).
2. **Certified new local evidence:** direct, this-round inspection of
   `Stage6AccountCommandService.execute()` (fully synchronous, in-process,
   single-transaction call chain — no `@Async`, `CompletableFuture`, event
   publish, or queue enqueue); a repository-wide grep for
   `@Async`/`@EnableAsync`/`@Scheduled`/`CompletableFuture`/`ExecutorService`/
   `BlockingQueue`/`@JmsListener`/`@KafkaListener`/`@RabbitListener` under
   `platform-account/src/main/java` returning **zero** matches;
   `platform-account/pom.xml`'s dependency list containing no messaging
   client; `AccountStandingRepository.applyTransition` confirmed as a single
   local CAS transaction with no backlog/lag concept; confirmation that the
   generic, reusable `platform_work_queue` primitive exists elsewhere in the
   repository (`platform-foundation`) but has **zero** references from any
   Stage-6 class. This yields `CURRENT_STAGE6_COMMAND_EXECUTION_MODEL:
   SYNCHRONOUS_ONLY`, source-grounded rather than inferred from
   documentation.
3. **Local gap remaining:** for **Path A** (synchronous retained): the
   evidence document itself states the local gap that remains is narrowly a
   **formal write-up** of the `NOT_APPLICABLE` rationale — the reasoning
   already exists and is now grounded in fresh source inspection rather than
   architectural description alone, but the formally recorded proposal
   itself has still not been produced (`STAGE6_LOCAL_DECISION_EVIDENCE.md`
   §5 explicitly declines to mark it: "Draft local rationale ... NOT marked
   here"). For **Path B** (async introduced): no design exists to evaluate;
   this is not a local-evidence gap at all, it is the absence of a design.
4. **External pre-execution gap remaining:** none for Path A. Not applicable
   unless Path B is ever adopted, in which case an entirely new evidence
   chain (of the same class as Items 1–4) would be required for whatever
   design emerges.
5. **Live Stage-6 gap remaining:** none for Path A. Not applicable unless
   Path B is adopted.
6. **Approval-authority gap remaining:** yes — even a Path A `NOT_APPLICABLE`
   classification is a **policy decision**, per the canonical Policy
   Decision Register (`DEFERRED_EXTERNAL_GATES.md` §5 row 5) and the
   proposal pack's explicit instruction that `NOT_APPLICABLE` "requires a
   future, separate, formally recorded decision" — `APPROVAL_AUTHORITY_ESTABLISHED`
   does not exist for this or any item.
7. **Upstream policy dependencies:** none canonical. Item 5 depends entirely
   on a future, separate architectural decision (whether an async element is
   ever introduced) that no dossier or this reassessment has a basis to
   anticipate.
8. **Does new local evidence remove the current readiness blocker?
   PARTIALLY.** The blocker recorded by the accepted dossier has two
   independent halves: (i) "Path A needs a local formal write-up" and (ii)
   "Path B has no design to evaluate." This round's evidence does not
   produce the formal write-up itself (it is explicitly withheld — "NOT
   marked here"), so half (i) is not fully closed, only strengthened from
   "the reasoning already exists" to "the reasoning is now grounded in
   direct, fresh, multi-file source/dependency/schema inspection with an
   explicit invalidation-condition list." Half (ii) is entirely untouched —
   no design exists, and this document has no basis to anticipate one. The
   blocker named "Path A needs formal local analysis" is therefore **not
   fully removed** — the analysis is now materially more complete and
   better-evidenced, but the formal write-up/proposal artifact itself still
   does not exist, and that is precisely what the accepted dossier's blocker
   names.
9. **Candidate readiness:** `NEEDS_LOCAL_ANALYSIS`. This is the most
   accurate existing label for the residual gap: what remains for Path A is
   now narrowly a **local, zero-cost, non-organizational writing task** (
   producing the formal `NOT_APPLICABLE` proposal document itself, for a
   future approver to review) — not external evidence, not live-Stage-6
   evidence, and not itself gated on an approval authority existing yet (the
   write-up can be produced before an approver exists; only its *approval*
   needs one). `NOT_READY` was considered and rejected as the candidate: it
   was accurate before this round because the local reasoning had not been
   re-grounded in fresh source evidence and Path A's status was
   correspondingly less settled; this round's direct inspection (execution
   model, dependency graph, schema, plus explicit invalidation conditions)
   is now complete enough that the item is better described as "one local
   write-up away," which `NOT_READY`'s own dossier-side meaning (a hard
   local or structural blocker, evaluation not yet meaningfully possible)
   no longer fits as precisely as `NEEDS_LOCAL_ANALYSIS` does.
10. **Change proposed? YES** — `NOT_READY` → `NEEDS_LOCAL_ANALYSIS`, for
    consideration in a future dedicated dossier update. This is a **dossier
    evidence-readiness** reclassification only.
11. **Justification:** the residual gap for Path A is now precisely
    "produce the formal write-up," which is exactly what `NEEDS_LOCAL_ANALYSIS`
    denotes per §4 above (remaining gap is local/derivable, no external
    contact or organizational input required to produce the writing itself).
    Path B remains inapplicable to evaluate and does not change this
    candidate, since Path A is the currently-accepted design's path and the
    dossier's Path B clause was already conditional ("has no design to
    evaluate," unchanged).
12. **What this change would NOT mean:** it would **not** mean Item 5 is
    `NOT_APPLICABLE`; it would **not** mean Item 5 is `APPROVED` or
    `RESOLVED`; it would **not** mean a future formal decision is no longer
    required; it would **not** mean `APPROVAL_AUTHORITY_ESTABLISHED` exists;
    it would **not** authorize skipping the independent review this policy
    item still requires before any `NOT_APPLICABLE` record is accepted; and
    it would **not** mean the current synchronous design is locked in or
    that Path B is foreclosed — a future design change reopens Item 5
    exactly as the accepted dossier already specifies.

---

## 10. Policy Item 6 reassessment — Approved staff cohort selection / approval authority

1. **Current accepted readiness:** `NEEDS_APPROVAL_AUTHORITY`.
2. **Certified new local evidence:** `StaffCohortPort` confirmed as a
   single-method, provider-neutral functional interface whose own doc
   comment forbids a real adapter this round; `userId` confirmed as an
   already server-verified identity (via `JwksUserVerifier` producing
   `UserPrincipal.userId()` from a signature-checked JWT `sub`, upstream of
   the port); fail-closed-on-exception confirmed at two independent layers
   (port-contract test + service call-site test, both green this round); no
   mutating method exists anywhere in the `stage6` package that could
   self-enroll a member; `InMemoryStaffCohortPort` confirmed as the *only*
   implementation in the repository, with **no persistent cohort table**
   anywhere in the `account_lifecycle` schema (V003–V007).
3. **Local gap remaining:** none identified on the **technical membership**
   side — this is `LOCAL_EXISTING_VERIFIED` and complete per the local
   evidence document's own §6 status line.
4. **External pre-execution gap remaining:** none to *choose* a governance
   model (per the accepted dossier's own row: "None strictly required to
   choose the governance model itself").
5. **Live Stage-6 gap remaining:** none directly for Item 6 itself; `EV-J`
   (real record set) is out of scope until after Item 6 resolves.
6. **Approval-authority gap remaining: yes — this is the dominant and
   sole remaining gap, unchanged.** The organizational staff roster, the
   smallest-practical-cohort sizing, and the choice among single-approver /
   two-person / committee governance are, per both the accepted dossier and
   this round's evidence, organizational facts no repository inspection can
   supply. `APPROVAL_AUTHORITY_ESTABLISHED` (§10 of the accepted dossier)
   does not exist.
7. **Upstream policy dependencies:** none — Item 6 is itself the upstream
   dependency for Items 4 and (for mechanism implementation) the
   staff-identity dossier (§7 of the accepted dossier).
8. **Does new local evidence remove the current readiness blocker? NO.**
   The blocker `NEEDS_APPROVAL_AUTHORITY` names is squarely organizational
   (roster, governance-model choice, approver identity) — the new evidence
   is entirely on the *technical* membership-contract side, which the
   accepted dossier already separated from the organizational-approval side
   (§6 vs. the organizational evidence column) precisely so technical
   completeness would never be mistaken for organizational-authority
   readiness. That separation is preserved here.
9. **Candidate readiness:** `NEEDS_APPROVAL_AUTHORITY` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** every new finding strengthens confidence in the
    technical contract (fail-closed, no self-enrollment, no persistent
    storage) but supplies zero organizational input. No approver, roster, or
    governance model is invented here, per the task's explicit constraint.
12. **What this change would not mean:** nothing — no change proposed. It
    would specifically not mean a governance model (single-approver /
    two-person / committee) has been selected, nor that any roster or
    approver identity exists.

---

## 11. Policy Item 7 reassessment — Legacy staff-account writer-fencing mechanism

1. **Current accepted readiness:** `NEEDS_EXTERNAL_EVIDENCE`.
2. **Certified new local evidence:** confirmed the *only* application-code
   write path to `account_lifecycle.account_standing` is
   `AccountStandingRepository.applyTransition(...)` via the
   `apply_standing_transition` SQL function; confirmed (via
   `V004__account_lifecycle_mutation_boundary.sql`) the runtime role
   `kpss_account_lifecycle_app` holds only `SELECT` plus `EXECUTE` on two
   SECURITY DEFINER functions, no direct `INSERT`/`UPDATE`/`DELETE`; **live
   re-ran** the revocation drill this round (`Stage6FailClosedIT`,
   `Stage6StopConditionTest`'s privilege-drift case) confirming that
   revoking `EXECUTE` immediately and completely removes runtime write
   capability; classified all nine §M35 mechanisms' **local applicability
   for the target side only** (DB role/write-privilege revocation:
   `LOCALLY_SUPPORTED` for target / `EXTERNAL_FACT_REQUIRED` for legacy;
   five mechanisms `LOCALLY_UNSUPPORTED`; two `INCONCLUSIVE`); confirmed via
   repository-wide search that **no code anywhere in this repository**
   implements, calls, or configures the legacy Supabase suspension path.
3. **Local gap remaining:** none on the target side — fully
   `LOCAL_EXISTING_VERIFIED`, including one live-tested revocation drill
   (strictly stronger than the prior citation of the mechanism description
   alone). The 9-mechanism local-applicability table is complete.
4. **External pre-execution gap remaining: yes — the dominant gap,
   unchanged and in fact sharpened.** How the real Supabase dashboard's
   suspension path is internally implemented (application-level switch vs.
   specific DB role vs. only operator credentials) is
   `EXTERNAL_FACT_REQUIRED` for **every one of the nine §M35 mechanisms
   without exception** — including the one row (DB role/privilege
   revocation) with the strongest local precedent. This is a fact about a
   third-party system this repository cannot observe, confirmed, not
   newly discovered, by this round's repository-wide search.
5. **Live Stage-6 gap remaining:** the `EV-H` controlled dry run itself,
   plus its independent re-verification by a second operator — both remain
   downstream validation, not executed, simulated, or approximated here.
6. **Approval-authority gap remaining:** yes — no mechanism is chosen,
   `POLICY7_MECHANISM_SELECTION` remains `UNRESOLVED`,
   `EV_H_ENVIRONMENT_MODEL` remains `DEPENDS_ON_FENCING_MECHANISM`, and
   `APPROVAL_AUTHORITY_ESTABLISHED` does not exist.
7. **Upstream policy dependencies:** `EV-H`'s environment requirement
   depends on this decision; this item itself has no upstream Policy Item
   dependency.
8. **Does new local evidence remove the current readiness blocker? NO.**
   The blocker was never "no local precedent exists for a fencing
   technique" — the accepted dossier already cited the local privilege-test
   precedent. The blocker is squarely the unknown legacy-side
   implementation fact, which this round confirms (via a fresh,
   repository-wide search) is unknowable from this repository for **any**
   mechanism, not just the ones without local precedent. This is
   confirmation of the existing blocker's scope, not its removal.
9. **Candidate readiness:** `NEEDS_EXTERNAL_EVIDENCE` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** the strengthened target-side evidence (a live-tested
    drill, not just a description) makes this dossier's *local* half more
    thoroughly evidenced, but the readiness label is driven by the
    *external* half, which is untouched and, per §8 above, now more
    precisely known to be a blocker for all nine mechanisms rather than
    only some. No mechanism is selected here, matching the task's explicit
    constraint.
12. **What this change would not mean:** nothing — no change proposed. It
    would specifically not mean a §M35 mechanism has been chosen or ranked,
    and would not mean `EV_H_ENVIRONMENT_MODEL` has been resolved.

---

## 12. Policy Item 8 reassessment — Rollback decision / observation window

1. **Current accepted readiness:** `NEEDS_EXTERNAL_EVIDENCE`.
2. **Certified new local evidence:** **live-reran this round** (not merely
   cited) `Stage6DisableRecoveryIT.offBlocksAllTargetOperationsFromTheStart`
   (fallback routing) and
   `...aLocalReEnableAfterDisableDoesNotCorruptThePreviouslyMutatedStanding`
   (write preservation across disable/re-enable, exact transition count, no
   loss/duplication); **live-reran**
   `Stage6StopConditionTest.aPrivilegeDriftFailureTriggersALocalStopDecisionThatOutlivesReconciliation`,
   confirming the stop/disable decision persists after the underlying fault
   is repaired, until an explicit `setMode(...)` call — never automatic.
3. **Local gap remaining:** none identified — the full §M36 structural model
   (reversible window / forward-fix point / preservation / no-auto-re-enable)
   is now `LOCAL_EXISTING_VERIFIED` via live-tested mechanisms, which the
   local evidence document itself characterizes as "strictly stronger
   evidence than the source dossier's citation of the mechanism description
   alone."
4. **External pre-execution gap remaining:** none distinctly separate from
   the live-Stage-6 gap below for this item (the accepted dossier folds both
   into "real cutover-speed/divergence data").
5. **Live Stage-6 gap remaining: yes — the dominant gap, unchanged.** How
   fast a real operator can execute a flag-off in a real deployed
   environment, and how quickly real staff-cohort divergence accumulates
   once Stage 6 is genuinely live, are both `LIVE_STAGE6_REQUIRED_UNTOUCHED`
   and inherently circular with the decision itself (the same class as Item
   1's target-traffic evidence).
6. **Approval-authority gap remaining:** yes — the window's actual duration
   is `POLICY_JUDGMENT_REQUIRED`; `APPROVAL_AUTHORITY_ESTABLISHED` does not
   exist.
7. **Upstream policy dependencies:** shares an evidence base with Item 1 per
   the canonical register (`DEFERRED_EXTERNAL_GATES.md` §5 row 8) — should
   be considered alongside Item 1, not necessarily resolved to the same
   value; no hard blocking dependency in either direction.
8. **Does new local evidence remove the current readiness blocker? NO.**
   The blocker is real-world timing/divergence data from a live deployment,
   which by construction cannot be produced locally. Proving the
   *mechanism* works (fallback routes correctly, writes survive, re-enable
   is never automatic) — now with live-tested rather than merely-cited
   evidence — is a meaningfully stronger local record but answers "does the
   safety mechanism function," not "how fast does it function under real
   conditions," which is exactly what the window value needs.
9. **Candidate readiness:** `NEEDS_EXTERNAL_EVIDENCE` (unchanged).
10. **Change proposed? NO.**
11. **Justification:** the evidence tag distribution is unchanged —
    everything new is `LOCAL_EXISTING_VERIFIED`; nothing crosses into
    `EXTERNAL_PREEXECUTION_REQUIRED` or `LIVE_STAGE6_REQUIRED_UNTOUCHED`
    territory, which is where this item's actual blocker lives. No rollback
    window value is chosen anywhere in this document.
12. **What this change would not mean:** nothing — no change proposed. It
    would not mean a rollback window duration, or a fixed-vs-divergence-triggered
    model choice, has been made.

---

## 13. Dependency consistency

Readiness-dependency graph (evidence-readiness dependencies, not policy
approval order):

```
Item 1 ──pairs-with──> Item 4 ──depends-on──> Item 6 (organizational)
Item 8 ──shares-evidence-with──> Item 1
Item 7 ──gates──> EV-H (downstream, not a Policy Item)
Item 6 ──gates──> Item 4 (cohort_size input)
                ──gates──> staff-identity mechanism dossier (§7, not a Policy Item)
Item 5 ── conditional Path A (NEEDS_LOCAL_ANALYSIS, this round) / Path B (no design; not evaluated)
Item 2, Item 3 ── no hard canonical dependency on any other item (indirect volume relationship to Item 6 only)
```

Checked explicitly:

- **Item 1 ↔ Item 4:** pairing is canonical (rejection condition text),
  one-directional in practice (Item 4 additionally hard-depends on Item 6;
  Item 1 does not depend on Item 4 to be independently evidenced). No cycle.
- **Item 4 ← Item 6:** one-directional. Item 6 does not depend on Item 4.
  No cycle.
- **Item 7 → EV-H:** one-directional (EV-H is downstream evidence
  collection, not a Policy Item, so it cannot feed back into Item 7's
  readiness label). No cycle.
- **Item 8 ↔ Item 1:** a shared-evidence relationship, not a blocking
  dependency in either direction — both are independently
  `NEEDS_EXTERNAL_EVIDENCE` today and neither's candidate label in this
  round depends on the other's value. No cycle.
- **Item 5 conditional Path A / Path B:** Path A's candidate change
  (`NOT_READY` → `NEEDS_LOCAL_ANALYSIS`) depends only on this round's fresh
  source evidence, not on any other Policy Item. It does not feed into, and
  is not fed by, Items 1–4 or 6–8. No cycle.

**`READINESS_DEPENDENCY_CIRCULARITY`:**

```
NONE
```

---

## 14. Readiness change summary

| Policy Item | Current Readiness | Candidate Readiness | Change Proposed? | Primary Reason | External Gap Remains? | Approval Gap Remains? | Can Policy Be Approved Today? |
|---|---|---|---|---|---|---|---|
| 1 — Clean-window duration | `NEEDS_EXTERNAL_EVIDENCE` | `NEEDS_EXTERNAL_EVIDENCE` | NO | Mechanisms green; zero real-traffic data | YES | YES | **NO** |
| 2 — Max rejection threshold | `NEEDS_EXTERNAL_EVIDENCE` | `NEEDS_EXTERNAL_EVIDENCE` | NO | Taxonomy complete; zero real-rate data | YES | YES | **NO** |
| 3 — Max failure threshold | `NEEDS_EXTERNAL_EVIDENCE` | `NEEDS_EXTERNAL_EVIDENCE` | NO | Method confirmed locked; zero real-rate data | YES | YES | **NO** |
| 4 — Minimum meaningful volume | `NOT_READY` | `NOT_READY` | NO | Model complete; `cohort_size` still undefined (Item 6) | YES (circular) | YES (via Item 6) | **NO** |
| 5 — Backlog/lag threshold | `NOT_READY` | `NEEDS_LOCAL_ANALYSIS` | **YES** | `SYNCHRONOUS_ONLY` source-verified; only a formal write-up remains for Path A | NO (Path A) | YES (a decision, even N/A, needs authority) | **NO** |
| 6 — Cohort approval authority | `NEEDS_APPROVAL_AUTHORITY` | `NEEDS_APPROVAL_AUTHORITY` | NO | Technical contract complete; roster/governance still organizational | NO | YES — dominant | **NO** |
| 7 — Legacy writer-fencing mechanism | `NEEDS_EXTERNAL_EVIDENCE` | `NEEDS_EXTERNAL_EVIDENCE` | NO | Target side live-tested; legacy-side fact unknowable locally for all 9 mechanisms | YES — dominant | YES | **NO** |
| 8 — Rollback window | `NEEDS_EXTERNAL_EVIDENCE` | `NEEDS_EXTERNAL_EVIDENCE` | NO | Mechanism live-tested; zero real timing/divergence data | YES — dominant | YES | **NO** |

**All 8 "Can Policy Be Approved Today?" = NO.**

---

## 15. Item 5 isolated conclusion

**ITEM5_READINESS_REASSESSMENT:**

```
CURRENT:
NOT_READY

CANDIDATE:
NEEDS_LOCAL_ANALYSIS

CHANGE_PROPOSED:
YES
```

**WHY:**

This round performed direct, multi-file repository inspection (command
service method body, module dependency manifest, mutation-boundary
transaction shape, a repository-wide construct search, and a reusable
work-queue-primitive reference search) rather than relying on architectural
description alone. Every check converged on the same conclusion:
`Stage6AccountCommandService` is synchronous, in-process, single-transaction,
with zero async/queue/broker surface anywhere in its dependency graph, and
zero references from Stage-6 code to the one reusable async primitive
(`platform_work_queue`) that does exist elsewhere in the repository. This
is qualitatively stronger and more falsifiable evidence than "the
architecture is currently synchronous" — it names exactly what would have
to change (four enumerated invalidation conditions) to flip the
classification. What remains for Path A is now a narrowly-scoped, purely
local, zero-cost writing task: producing the formal `NOT_APPLICABLE`
proposal document itself, for a future approver to review — not further
investigation, not external contact, not organizational input.
`NEEDS_LOCAL_ANALYSIS` is the label that most accurately names a
remaining-gap-is-local-writing-work state; `NOT_READY` no longer fits as
precisely, since that label is reserved (per §4 above) for a hard local or
structural blocker that prevents even evaluating the dossier's
evidence-completeness, and that is no longer this item's condition for Path
A.

**WHAT IT DOES NOT MEAN:**

- It does **not** mean Item 5 is `NOT_APPLICABLE` — no such determination is
  made, proposed as final, or self-applied anywhere in this document.
- It does **not** mean Item 5 is `APPROVED` or `RESOLVED` — both remain
  0/8 and untouched.
- It does **not** mean a future, separate, formally recorded decision is no
  longer required — `DEFERRED_EXTERNAL_GATES.md` §5 row 5 and the proposal
  pack's explicit instruction that `NOT_APPLICABLE` needs its own formal
  record both stand unchanged.
- It does **not** mean `APPROVAL_AUTHORITY_ESTABLISHED` now exists for Item
  5 or any other item.
- It does **not** waive the independent-review requirement that any future
  `NOT_APPLICABLE` record would still need.
- It does **not** foreclose Path B, and does not lock in the synchronous
  design as permanent — the four invalidation conditions this round
  documented (an `@Async`/executor/queue-consumer construct; a messaging
  dependency in `platform-account/pom.xml`; `platform_work_queue` wired into
  any Stage-6 class; or `applyTransition` becoming multi-step/eventually
  consistent) remain the standing triggers that would reopen Item 5
  regardless of this reassessment.
- It does **not** change `STAGE6_POLICY_APPROVAL_DOSSIERS.md` itself — that
  requires a separate, dedicated, independently audited update, which this
  document recommends but does not perform.

---

## 16. External / approval boundary

This document does **not** authorize, perform, or imply:

- `EV-A` through `EV-J` collection or execution of any kind.
- Contacting Supabase, any provider, any hosted database, or production.
- Use of any credential.
- Any spend or infrastructure provisioning.
- Selection of real staff, a governance model's named approver, or a
  roster.
- Selection of a §M35 fencing mechanism, or resolution of
  `POLICY7_MECHANISM_SELECTION`.
- A determination that Item 5 is `NOT_APPLICABLE`.
- Any change to Account Lifecycle M8 (`LEGACY_AUTHORITY`, unchanged).
- `EXTERNAL_CERTIFIED`, `TARGET_AUTHORITY`, production cutover, writer
  switch, or legacy retirement.
- Approval or resolution of any of the 8 Policy Items (0/8 both, unchanged).

The one candidate change proposed (§9/§15) is a **dossier evidence-readiness
label recommendation only**, addressed to a future, separate, dedicated,
independently audited dossier-update task — not applied here, not
self-certified, and not treated as a decision.

---

## 17. Validation

1. **Exactly 8 items reassessed** — §5–§12 above, one per Policy Item 1–8. ✅
2. **Only existing readiness labels used** — `NOT_READY`,
   `NEEDS_LOCAL_ANALYSIS`, `NEEDS_EXTERNAL_EVIDENCE`,
   `NEEDS_APPROVAL_AUTHORITY` (no `LOCAL_DRAFT_READY` candidate was
   warranted by any item this round; no new label invented). ✅
3. **Accepted dossier file unchanged** — `STAGE6_POLICY_APPROVAL_DOSSIERS.md`
   not opened for writing this round; git diff confirms no modification
   (§19 below). ✅
4. **Accepted local-evidence file unchanged** — `STAGE6_LOCAL_DECISION_EVIDENCE.md`
   not opened for writing this round. ✅
5. **No policy approved** — 0/8 stated throughout, never incremented. ✅
6. **No policy resolved** — 0/8 stated throughout, never incremented. ✅
7. **Item 5 not marked `NOT_APPLICABLE`** — candidate is
   `NEEDS_LOCAL_ANALYSIS`; §15 explicitly states what the change does not
   mean, including this. ✅
8. **Policy 7 mechanism remains `UNRESOLVED`** — §11 explicitly preserves
   `POLICY7_MECHANISM_SELECTION: UNRESOLVED` and
   `EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM`. ✅
9. **No numeric policy value invented** — no duration, rate, volume,
   cohort size, or window value appears anywhere above. ✅
10. **No provider contacted** — confirmed via §16; all evidence traces to
    repository files and local test runs already recorded in the accepted
    local evidence document. ✅
11. **No approval owner invented** — every item's approval-authority gap is
    stated as remaining/unresolved; no name, title, or role is proposed as
    an approver anywhere above. ✅
12. **All 8 "Can Policy Be Approved Today?" = NO** — §14 table, final
    column, all rows. ✅
13. **Open Low ledger unchanged** — this document does not restate, close,
    reopen, or rename `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
    `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
    `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` (all referenced as still-open,
    unchanged, in §5/§8/§9 above), or the two CLOSED findings. ✅
14. **No circular readiness dependency introduced** — §13,
    `READINESS_DEPENDENCY_CIRCULARITY: NONE`. ✅
15. **Exactly intended new documentation file changed** — only
    `docs/observability/STAGE6_DOSSIER_READINESS_REASSESSMENT.md` is added;
    confirmed via `git status`/`git diff --stat` before commit (§19). ✅

---

## 18. Next step (not performed here)

If this reassessment's one proposed change (Item 5:
`NOT_READY` → `NEEDS_LOCAL_ANALYSIS`) is accepted on audit, the next step is
a **DEDICATED DOSSIER READINESS UPDATE** — a separate, independently
audited task that edits `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §5 and its §12
readiness matrix, and only that. This document does not perform that update
and does not assume its outcome.
