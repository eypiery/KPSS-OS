# Wave 2 — Stage 6 Consolidated Policy Dossier & Readiness Synthesis (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL CONSOLIDATED POLICY DOSSIER & READINESS SYNTHESIS / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **SOURCE LINEAGE HEAD** | `3953090df4d7dd03015e7ec539ba6474a18809ce` |
| **ACCEPTED DOSSIER HEAD** | `85a98e6759f38779daa80fb5ba8123b4a906358c` |
| **APPROVAL_AUTHORITY_ESTABLISHED** | **NO** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **READINESS_MUTATION_AUTHORIZED** | **NO** |
| **EXTERNAL_EVIDENCE_COLLECTION** | **NOT_AUTHORIZED** |
| **REAL_STAGE6_PRODUCTION_STAFF_CANARY** | **NOT_AUTHORIZED** |
| **PRODUCTION_CUTOVER** | **NOT_AUTHORIZED** |
| **ACCOUNT_LIFECYCLE_M8** | **LEGACY_AUTHORITY** |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).
It does not modify, supersede, or replace `STAGE6_POLICY_APPROVAL_DOSSIERS.md`,
`STAGE6_DOSSIER_READINESS_REASSESSMENT.md`, or any of the eight prior
accepted Stage-6 preparation documents. No source code, migration, config,
or test is modified by this document. **No numeric value of any kind, no
policy decision, and no readiness state is changed anywhere below.**

---

## 1. Consolidation purpose

This artifact:

- **Consolidates** the accepted local Stage-6 policy-preparation lineage
  (Items 1–8, the staff-identity preparation, and the writer-fencing
  preparation) into one indexed, cross-referenced synthesis.
- **Does not replace** any canonical architecture document — where this
  document and a canonical document conflict, the canonical document is
  correct and this document is wrong.
- **Does not replace** `STAGE6_POLICY_APPROVAL_DOSSIERS.md` (the accepted
  per-item dossier register) or `STAGE6_DOSSIER_READINESS_REASSESSMENT.md`
  — it reads and cites them, never edits them.
- **Does not approve, resolve, or select** any policy value, mechanism, or
  duration.
- **Does not alter** any readiness state, approval-authority state, or
  governance boundary.
- **Packages** the current, independently re-verified state of all eight
  Policy Decision Register items for a future authorized governance
  reviewer, so that reviewer does not need to re-derive the lineage from
  thirteen separate documents and a git history.

---

## 2. Accepted lineage reconstruction

**Independently reconstructed this round from `git log`/`git rev-parse` —
not merely copied from the prompt.** Every SHA below was resolved to its
full 40-character form and every consecutive parent-child pair was verified
with `git rev-parse <child>^` this round; all matched exactly.

| # | Full SHA | Parent | Artifact | Preparation category | Certification status | Contributes to this synthesis? |
|---|---|---|---|---|---|---|
| 1 | `e97fad9556d89670e809239037813c325714fc22` | (prior Stage-6 LOCAL PREP chain) | `STAGE6_POLICY_DECISION_PROPOSALS.md` | Policy proposal pack (draft alternatives, 8 items) | Accepted (supporting, non-canonical) | Yes — cited for decision-alternative provenance (Items 1, 8) |
| 2 | `42db64a0a702674b996cf3c9b17d06f1eb3da190` | `e97fad9` | `STAGE6_POLICY_APPROVAL_DOSSIERS.md` | Per-item dossier register (8 items) | Accepted, and **subsequently amended in place** by commit `85a98e6` (below) | Yes — the current dossier register is this document's primary readiness cross-check |
| 3 | `e1b2ba49e18fca3b23c527a8c1718eb5fe31eded` | `42db64a` | `STAGE6_LOCAL_DECISION_EVIDENCE.md` | Fresh local evidence derivation (8 items) | Accepted | Yes — cited extensively for Items 1–7's pre-existing local evidence |
| 4 | `4e6b56e9df5aa1861e93b067f5702ccb92b4239a` | `e1b2ba4` | `STAGE6_DOSSIER_READINESS_REASSESSMENT.md` | Readiness reassessment (proposed Item 5: `NOT_READY → NEEDS_LOCAL_ANALYSIS`) | Accepted as a **recommendation**; the recommendation itself was not self-applied | Yes — historical explanation for Item 5's readiness lineage (§9) |
| 5 | `85a98e6759f38779daa80fb5ba8123b4a906358c` | `4e6b56e` | `STAGE6_POLICY_APPROVAL_DOSSIERS.md` (amended) | Dedicated dossier-readiness update, applying §4's recommendation | Accepted — **this is the current accepted dossier head** | Yes — the authoritative current readiness table for Item 5 (and, unchanged, Items 1–4/6–8) |
| 6 | `e87f05b0095e6421e95535003ac4d46561dd3aad` | `85a98e6` | `STAGE6_APPROVAL_AUTHORITY_PREPARATION.md` | Approval-authority model preparation | Accepted | Yes — governance authority matrix source (§17) |
| 7 | `6bc2fd032707a8accd5ba05e05e2462c3beb2e23` | `e87f05b` | `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` | Staff-identity mechanism preparation (Item 6, technical layer) | Accepted | Yes — Item 6 synthesis (§12) |
| 8 | `abeb3de701b45bff25b9798a3b5ded8706cc83b0` | `6bc2fd0` | `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` | Writer-fencing mechanism preparation (Item 7) | Accepted | Yes — Item 7 synthesis (§13) |
| 9 | `00af55c02a07b534cfa4e9e99d3ccd2f4f6870bf` | `abeb3de` | `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` | Item 4 methodology preparation | Accepted | Yes — Item 4 synthesis (§10) |
| 10 | `de87e737fffbf36fbc8077a95dcd1f62ba4b64a5` | `00af55c` | `STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md` | Item 1 methodology preparation | Accepted | Yes — Item 1 synthesis (§7) |
| 11 | `4f73e6be7daae862325c8879b33e6841e815cf87` | `de87e73` | `STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md` | Item 2 methodology preparation | Accepted | Yes — Item 2 synthesis (§8) |
| 12 | `64fb0daae4c2cb1f22cdcf5d714bf14770c166b7` | `4f73e6b` | `STAGE6_POLICY_ITEM3_MAX_FAILURE_THRESHOLD_PREPARATION.md` | Item 3 methodology preparation | Accepted | Yes — Item 3 synthesis (§9) |
| 13 | `3953090df4d7dd03015e7ec539ba6474a18809ce` | `64fb0da` | `STAGE6_POLICY_ITEM8_ROLLBACK_OBSERVATION_WINDOW_PREPARATION.md` | Item 8 methodology preparation | Accepted — **this document's source lineage head** | Yes — Item 8 synthesis (§14) |

**All 13 commits form one unbroken linear chain** (`git rev-parse <child>^`
matched the claimed parent for every consecutive pair, verified this
round) rooted further back in the same repository history (through
`7b321f0`, Stage-6 LOCAL PREP `DEV_READY PASS`, and further back to the
Wave-2 Account Lifecycle foundation commits). **No unaccepted or
failed candidate is included above** — every commit in this chain is
present at the current lineage head `3953090`'s own tree and was
independently confirmed to exist via `git cat-file -t` and
`git ls-tree` this round; no alternate/abandoned branch history was found
to exclude.

**Historical note on commit 5 vs. commit 4:** commit 4
(`STAGE6_DOSSIER_READINESS_REASSESSMENT.md`) *recommended* Item 5's
readiness move to `NEEDS_LOCAL_ANALYSIS` but explicitly declined to apply
it directly. Commit 5's own message confirms it applies a *different*,
more advanced target label — `LOCAL_DRAFT_READY`, not
`NEEDS_LOCAL_ANALYSIS` — as "the one certified readiness change." This
document reproduces both steps as they actually happened in git history,
not as the prompt's own high-level summary implied.

---

## 3. Policy Register coverage matrix

**No state is mutated anywhere in this matrix.** Reproduced and
cross-verified fresh this round against `DEFERRED_EXTERNAL_GATES.md` §5,
the current `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §12 table, and all eight
Item-specific preparation documents.

| Item | Canonical label | Readiness | Decision | Approved | Resolved | Accepted prep artifact(s) | Accepted prep commit(s) | Local prep coverage | Remaining decision inputs | External evidence required | Governance authority required | Blocking dependencies | Current safe next step |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Clean-window duration | `NEEDS_EXTERNAL_EVIDENCE` | NOT MADE | NO | NO | `STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md` | `de87e73` | COMPLETE (methodology) | Duration value, start/end/contiguity model choice | Yes (real target-environment traffic; comparable Wave-0/1 windows) | Yes | Item 4 (soft, complementary); Item 6 (indirect, cohort scope) | None further local — awaits external evidence + authority |
| 2 | Maximum rejection threshold | `NEEDS_EXTERNAL_EVIDENCE` | NOT MADE | NO | NO | `STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md` | `4f73e6b` | COMPLETE (methodology) | Numerator/denominator choice, threshold value | Yes (real observed rejection rate at volume) | Yes | Item 4 (denominator volume sensitivity) | None further local — awaits external evidence + authority |
| 3 | Maximum failure threshold | `NEEDS_EXTERNAL_EVIDENCE` | NOT MADE | NO | NO | `STAGE6_POLICY_ITEM3_MAX_FAILURE_THRESHOLD_PREPARATION.md` | `64fb0da` | COMPLETE (methodology) | Numerator/denominator choice, threshold value; exception-family granularity decision | Yes (real observed failure rate at volume) | Yes | Item 4 (denominator volume sensitivity) | None further local — awaits external evidence + authority |
| 4 | Minimum meaningful volume | `NOT_READY` | NOT MADE | NO | NO | `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` | `00af55c` | COMPLETE (methodology; formula shape) | `cohort_size(cohort)` value (from Item 6); counting-unit and floor-model choice | Yes, and circular with Item 6's own organizational resolution | Yes — **hard-blocked on Item 6** | **Item 6 (`HARD_DEPENDENCY`)** | None further local — hard-blocked pending Item 6 |
| 5 | Backlog/lag threshold | `LOCAL_DRAFT_READY` | NOT MADE | NO | NO | `STAGE6_LOCAL_DECISION_EVIDENCE.md` §5; `STAGE6_POLICY_APPROVAL_DOSSIERS.md` (amended, `85a98e6`) | `e1b2ba4`, `4e6b56e`, `85a98e6` | COMPLETE (Path A: synchronous-only finding, draft-supportable rationale; Path B: N/A, no design exists) | A formal governance determination (possible `NOT_APPLICABLE` for Path A) | No for Path A; contingent/hypothetical for Path B | Yes — the formal determination act itself | None (Path A); Path B not applicable while synchronous | Awaits `APPROVAL_AUTHORITY_ESTABLISHED`, then a future formal determination act |
| 6 | Approved staff cohort selection / approval authority | `NEEDS_APPROVAL_AUTHORITY` | NOT MADE | NO | NO | `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`; `STAGE6_APPROVAL_AUTHORITY_PREPARATION.md` | `6bc2fd0`, `e87f05b` | COMPLETE (technical-contract layer only) | Governance-model choice (allow-list vs. provider-backed vs. IdP-backed vs. equivalent), real roster | No, to choose a model; roster/organizational input needed to apply one | Yes — **the dominant gap** | None upstream — Item 6 is itself the blocker for Items 1/4/8 | Awaits organizational governance-model decision + roster; no further local technical work identified |
| 7 | Legacy staff-account fencing mechanism | `NEEDS_EXTERNAL_EVIDENCE` | UNRESOLVED | NO | NO | `STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md` | `abeb3de` | COMPLETE (target-side technical model; canonical §M35 9-mechanism menu reproduced, none selected) | Legacy-side fact-finding (how the Supabase dashboard path actually operates); mechanism selection | Yes — **dominant gap**, all nine mechanisms need a legacy-side fact | Yes | None upstream | None further local — legacy-side facts are `EXTERNAL_FACT_REQUIRED` for every mechanism |
| 8 | Rollback decision / observation window | `NEEDS_EXTERNAL_EVIDENCE` | NOT MADE | NO | NO | `STAGE6_POLICY_ITEM8_ROLLBACK_OBSERVATION_WINDOW_PREPARATION.md` | `3953090` | COMPLETE (methodology; local "flag off" capability inventoried) | Observation-window model, rollback-trigger model, duration value | Yes — dominant (real cutover-speed/divergence data) | Yes | Item 1 (evidence-shared, not identical); Item 7 (fence-state precondition) | None further local — awaits external evidence + Item 7 progress |

---

## 4. Local preparation coverage

**Classification concerns documentation/methodology preparation only — it
does not mean "policy ready," "policy approved," "policy resolved," or
"external evidence complete."** Freshly determined this round from actual
repository content, not assumed uniform:

| Item | Local preparation coverage | Basis |
|---|---|---|
| 1 | `COMPLETE` | A dedicated methodology document exists covering canonical definition, window start/end/contiguity models, interruption taxonomy, symbolic formulas, evidence continuity, clock-source model, false-confidence risks, fail-closed posture, decision template. No unaddressed structural question was identified this round beyond items explicitly marked `PROPOSED_SPECIFICATION` within that document itself (by design — those are for a *future decision*, not a local prep gap). |
| 2 | `COMPLETE` | A dedicated methodology document exists, grounded in a full fresh re-read of `Stage6AccountCommandService.execute()`, correcting two specific inaccuracies present in an earlier informal source list (stale-version is `FAILURE` not `REJECTED`; `INDETERMINATE_STAFF` is not a `command_outcome` reason token). Numerator/denominator alternatives, symbolic formulas, telemetry limitations, retry model, and false-confidence risks are all covered. |
| 3 | `COMPLETE` | A dedicated methodology document exists, with the exact exception-collapse mechanism traced across three source files (`PostgresAccountStandingRepository`, `StaleAccountStandingVersionException`, `PlatformException`), transaction/rollback semantics verified, and a genuine test-coverage gap (no Stage-6-level test exercises the stale-version path specifically) documented as a non-ledger observation rather than glossed over. |
| 4 | `COMPLETE` | A dedicated methodology document exists reproducing the canonical cohort-scaled formula, five counting-unit candidates, retry/duplicate normalization, composition methodology, coverage dimensions, and the concentration model — all without assuming a value for the one variable (`cohort_size`) genuinely gated by Item 6. |
| 5 | `COMPLETE` | The technical finding (`SYNCHRONOUS_ONLY`) is independently re-verified across three separate accepted documents (`STAGE6_LOCAL_DECISION_EVIDENCE.md`, `STAGE6_DOSSIER_READINESS_REASSESSMENT.md`, and the amended `STAGE6_POLICY_APPROVAL_DOSSIERS.md` itself) with consistent source citations (no `@Async`/queue construct, no messaging dependency, single local transaction). What remains is explicitly governance work, not local analysis — this document does not treat that governance gap as a local-preparation shortfall. |
| 6 | `COMPLETE` at the **technical-contract layer only** | `StaffCohortPort`, `StaffMembershipDecision`, fail-closed resolution, and the absence of any self-enrollment path are all verified from source. **This classification explicitly excludes** the organizational governance-model choice and real roster, which are not local-preparation matters at all (they require an organizational decision this repository cannot supply) — their absence does not make the *local* preparation `INCOMPLETE`, since no further engineering analysis of the existing port contract remains to be done. |
| 7 | `COMPLETE` at the **target-side technical layer only** | The V004 SECURITY DEFINER mutation boundary, privilege grants, and all nine canonical §M35 mechanisms are analyzed against local repository capability. **This classification explicitly excludes** the legacy-side technical facts, which are `EXTERNAL_FACT_REQUIRED` for every one of the nine mechanisms without exception — a genuine, permanent local-preparation ceiling, not a gap this repository could close by further local work. |
| 8 | `COMPLETE` | A dedicated methodology document exists distinguishing Stage-6's own "flag off" mechanism (§M12.4 row 6) from the general §M36 "traffic fallback" mechanism (row 8), with the local rollback-capability inventory precisely scoped (target-side-only, no legacy-side test, no process-restart test, no automated trigger pipeline) rather than overclaimed. |

**No item is forced to `COMPLETE` merely because a prior document asserted
the set was complete** — each row above is independently justified against
a specific artifact and, for Items 2/3/8, a specific fresh source
re-verification performed in this round's own preceding preparation work.

---

## 5. Policy Item 1 synthesis

**Summary of accepted methodology only — no new analysis performed here.**

Clean-window duration governs how long the Stage-6 "canary clean" exit gate
(§4.3) must hold all nine of its bullets simultaneously before Stage 6 may
be considered for progression toward Stage 7. The accepted methodology
(`de87e73`) establishes: a symbolic temporal model
(`T_start`/`T_end`/`T_elapsed`/`T_window`); a two-step end condition
(temporal completion is necessary but not sufficient — every §4.3 bullet
must also independently hold); an interruption/reset taxonomy
(`INVALIDATE_WINDOW`/`PAUSE_WINDOW`/`REQUIRE_REVIEW`/`NOT_AFFECT_WINDOW`,
all `PROPOSED_SPECIFICATION`); a clock-authority model favoring the DB
server's own `now()` over the JVM/OTel clock; and five duration-selection
options (fixed / volume-paired / coverage-paired / continuous-with-reset /
equivalent-reviewable), none selected.

```
READINESS: NEEDS_EXTERNAL_EVIDENCE  (preserved)
DECISION: NOT MADE  (preserved)
APPROVED: NO  (preserved)
RESOLVED: NO  (preserved)
NUMERIC DURATION: NOT SELECTED  (preserved)
W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS: OPEN Low  (preserved, not closed)
```

---

## 6. Policy Item 2 synthesis

**Preserved accepted source truth, re-verified this round against the
Item 2 preparation document's own fresh source citations, not merely
copied:**

```
Stage6CommandOutcome (source-defined, exactly three values):
    SUCCESS
    REJECTED
    FAILURE

REJECTED reason tokens (source-defined, exactly five):
    unsupported_command
    not_routed_to_target
    not_staff
    no_standing
    illegal_transition

STALE_VERSION: NOT a REJECTED reason — classified FAILURE / mutation_failed
    (a correction the accepted Item 2/3 preparation made to an earlier,
    inaccurate informal source list; the correction is itself now the
    accepted source truth)
```

The accepted methodology also establishes: `INDETERMINATE_STAFF` is not a
`command_outcome` reason token (both `NON_STAFF` and `INDETERMINATE`
collapse into `"not_staff"`); a malformed-input validation guard throws
before any telemetry emission (§25, non-ledger); no denominator is
selected among five candidates (all/attempted/target-routed/admitted-staff/
equivalent); subject-outcome joinability is `NO_SINGLE_SOURCE_AND_NO_SAFE_JOIN`.

```
READINESS: NEEDS_EXTERNAL_EVIDENCE  (preserved)
NUMERIC THRESHOLD: NOT SELECTED  (preserved)
```

---

## 7. Policy Item 3 synthesis

**Preserved accepted source truth:**

```
FAILURE reason set (source-defined, exactly one token):
    mutation_failed

Failure granularity: COARSE
    (every distinct RuntimeException cause — a stale-version CAS conflict
    via SQLSTATE AS001, or any other DataAccessException such as a
    revoked EXECUTE privilege — collapses into this one telemetry reason,
    at two nested catch layers)

DB commit: occurs BEFORE SUCCESS telemetry dispatch
Possible: POSTCOMMIT_METRIC_UNDERCOUNT (a structural possibility, not a
          measured occurrence — narrow, distinct from the
          rejection/failure subject-attribution asymmetry)
```

The accepted methodology additionally documents a genuine test-coverage
gap: no Stage-6-level test drives a real stale-version CAS race through
`Stage6AccountCommandService` and observes the resulting telemetry — only
the privilege-revocation branch is exercised at that layer
(`Stage6FailClosedIT.missingRuntimeDbCapabilityFailsClosedAtTheMutationBoundary`);
the stale-version exception itself is tested only at the repository layer
directly (`AccountStandingRepositoryIT.aStaleWriterCannotOverwriteANewerStanding`).

```
READINESS: NEEDS_EXTERNAL_EVIDENCE  (preserved)
NUMERIC THRESHOLD: NOT SELECTED  (preserved)
```

---

## 8. Policy Item 4 synthesis

```
READINESS: NOT_READY  (preserved)
```

Canonical evidence input, reproduced verbatim from `DEFERRED_EXTERNAL_GATES.md`
§5 row 4: **"the approved cohort size (item 6) × expected command
frequency for that cohort."** The accepted methodology (`00af55c`)
decomposes this into a symbolic formula
(`expected_window_commands = cohort_size × active_member_fraction ×
expected_commands_per_active_member × observation_window_factor`), five
candidate counting units (`COMMAND_ATTEMPT`/`COMMAND_OUTCOME`/
`STATE_TRANSITION`/`DOMAIN_EVENT`/`RECEIPT`), and a concentration model
(`N_unique_subjects`, `MAX_subject_share`) — with the explicit finding that
`N_unique_subjects` is derivable only for the *successful*-transition
subset, not for rejections/failures. **No numeric minimum volume is
proposed anywhere in the accepted methodology.**

```
ITEM4_ITEM6_DEPENDENCY: PRESERVED (HARD_DEPENDENCY — cohort_size is a
                          named formula input Item 4 cannot evaluate
                          without Item 6's resolution)
```

---

## 9. Policy Item 5 synthesis

```
READINESS: LOCAL_DRAFT_READY  (preserved)
```

**Lineage, reconstructed fresh this round (§2):** `STAGE6_LOCAL_DECISION_EVIDENCE.md`
(`e1b2ba4`) established `CURRENT_STAGE6_COMMAND_EXECUTION_MODEL: SYNCHRONOUS_ONLY`
from direct source/dependency/schema inspection.
`STAGE6_DOSSIER_READINESS_REASSESSMENT.md` (`4e6b56e`) certified this
finding as sufficient to *recommend* a readiness change, without applying
it. A dedicated follow-up commit (`85a98e6`, the current accepted dossier
head) then applied the certified change directly to
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, moving Item 5 from `NOT_READY` to
`LOCAL_DRAFT_READY` and adding an explicit `ITEM5_DOSSIER_STATUS` block.

**This document does not convert `LOCAL_DRAFT_READY` into `APPROVED`,
`RESOLVED`, or a formal `NOT_APPLICABLE`** — no canonical evidence found
this round shows any later approved governance act doing so. The dossier's
own words, quoted verbatim: *"`LOCAL_DRAFT_READY` means only that the
local/derivable technical investigation is complete and the dossier's
local evidence package ... is ready for governance consideration. It does
**not** mean Item 5 is `NOT_APPLICABLE`, `APPROVED`, or `RESOLVED`."*

```
DECISION: NOT MADE
APPROVED: NO
RESOLVED: NO
```

---

## 10. Policy Item 6 synthesis

```
READINESS: NEEDS_APPROVAL_AUTHORITY  (preserved)
APPROVAL_AUTHORITY_ESTABLISHED: NO  (preserved)
APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED  (preserved)
STAFF_IDENTITY_SELECTION: UNRESOLVED  (preserved)
REAL_STAFF_ROSTER: NOT_CREATED  (preserved)
```

**Two distinct concerns kept explicitly separate, per the accepted staff-
identity preparation (`6bc2fd0`):**

1. **Staff identity mechanism** (technical layer) — how a real membership
   lookup would eventually be implemented behind the existing
   `StaffCohortPort` interface (server-side allow-list / provider-backed /
   external-IdP-backed / equivalent). This is `STAFF_IDENTITY_SELECTION:
   UNRESOLVED` — no mechanism is chosen.
2. **Staff cohort policy decision** (governance layer) — who is on the
   cohort, who approves membership, and under what governance model
   (`DEFERRED_EXTERNAL_GATES.md` §5 row 6). This is `NEEDS_APPROVAL_AUTHORITY`
   — a distinct, organizational gap, not resolved by choosing a technical
   mechanism.

Both are `UNRESOLVED`/`NEEDS_APPROVAL_AUTHORITY` today; neither this
document nor any prior preparation document collapses them into one
question.

---

## 11. Policy Item 7 synthesis

```
READINESS: NEEDS_EXTERNAL_EVIDENCE  (preserved)
POLICY7_MECHANISM_SELECTION: UNRESOLVED  (preserved)
EV_H_COLLECTION: NOT_AUTHORIZED  (preserved)
```

Canonical §M35 menu, reproduced exactly, unchanged, and unselected:

```
1. Routing removal
2. Feature / ownership switch
3. DB role / write-privilege revocation
4. Deployment-generation fencing
5. Epoch fencing
6. Command-owner generation
7. Credential revocation
8. Process drain + ownership lease
9. Equivalent independently-verifiable mechanism
```

The accepted preparation (`abeb3de`) establishes: the **target**-side
mechanism (mechanism 3, DB role/privilege revocation) is
`LOCAL_EXISTING_VERIFIED` and is the strongest local precedent of the nine
— `EXECUTE` on `apply_standing_transition` is already revoked from direct
`INSERT`/`UPDATE`/`DELETE` and cleanly re-grantable. **Every one of the
nine mechanisms remains `EXTERNAL_FACT_REQUIRED` on the legacy side**,
because the legacy authoritative path is a manual, human-operated Supabase
dashboard process this repository does not run, front, or observe — no
amount of further local repository work can close this gap. **No
mechanism is selected.**

---

## 12. Policy Item 8 synthesis

```
READINESS: NEEDS_EXTERNAL_EVIDENCE  (preserved)
NUMERIC_ROLLBACK_OBSERVATION_DURATION_SELECTED: NO  (preserved)
ROLLBACK_TRIGGER_SELECTED: NO  (preserved)
```

**Stage-6 flag-off vs. §M36: `DISTINCT_MECHANISMS`.** The accepted
preparation (`3953090`) independently re-derived this from `MIGRATION_ROADMAP.md`
§M12.4's own 11-row stage table: row 6 ("Canary")'s own rollback column
reads **"flag off"** — the already-implemented, already-tested
`LocalCanaryRoutingPolicy.disable()`/`.setMode(...)` mechanism — while row
8 ("Stabilize")'s rollback column reads **"traffic fallback only"** — the
literal §M36 mechanism, applicable only after a full-context cutover
(§M12.4 row 7) this repository is nowhere near.

```
ITEM1_ITEM8_RELATION: SEPARATE_BUT_EVIDENCE_RELATED  (preserved — the
    canonical evidence-input column for Item 8 explicitly states "the
    same evidence that informs item 1, plus how fast a clean flag-off
    can happen before real divergence accumulates")

Local flag-off: TARGET_SIDE_ONLY
    (LOCAL_EXISTING_VERIFIED via Stage6DisableRecoveryIT, 2/2 tests —
    proves prior mutations are preserved across a disable and that
    re-enable is always explicit, never automatic; proves NOTHING about
    the legacy side, a process restart, or the admission-vs-execution
    race window)

Automated rollback trigger: ABSENT
    (a repository-wide search found the linkage between any
    stop_triggered telemetry signal and the actual disable() action is,
    in every existing test, two separate, manually-sequenced statements
    — no automated trigger-to-action pipeline exists anywhere)

Admission/execution race: NON_LEDGER_AUDIT_OBSERVATION (preserved,
    not promoted — §25 below)
```

---

## 13. Cross-policy dependency graph

**Source-grounded, none invented beyond what the canonical text or the
accepted preparation documents themselves state.**

| Edge | Classification | Basis |
|---|---|---|
| Item 1 ↔ Item 4 | `SEPARATE_EXIT_CONDITION`, sharing an evidence base | Both are required §4.3 bullets for the same window; canonical text: `CLEAN_WINDOW_VOLUME_RELATION: COMPLEMENTARY` — volume and duration are distinct dimensions, neither substitutes for the other. |
| Item 2 ↔ Item 4 | `SHARED_HEALTH_INPUT` | Both are required §4.3 bullets sharing the same underlying `command_outcome` telemetry substrate; Item 2's own denominator-instability risk under tiny `N_denominator` is the same structural concern Item 4 exists to bound — neither is derived from the other. |
| Item 3 ↔ Item 4 | `SHARED_HEALTH_INPUT` | Same reasoning as Item 2 ↔ Item 4, applied to the failure-rate formula; the Item 3 preparation additionally notes failure's *denominator* is structurally narrower (mutation-attempt-only) than Item 2's, making it at least as volume-sensitive. |
| Item 4 ↔ Item 6 | `HARD_DEPENDENCY` | Item 4's own canonical evidence-input column names `cohort_size(cohort)`, an Item-6 quantity, directly. |
| Item 7 → rollback/writer-state evidence (Item 8) | `HARD_DEPENDENCY` (Item 8 depends on Item 7, not the reverse) | The Item 8 preparation's own trigger-model analysis treats "writer-fence uncertainty" as a `PROPOSED_SPECIFICATION` trigger candidate, and its M8-positioning section notes a rollback decision presupposes knowing which side is authoritative — a question Item 7's own mechanism selection would answer. |
| Item 8 uses health inputs from Items 2/3/4 | `SOFT_INPUT` | The Item 8 preparation's own §16/§17/§18 explicitly state a future rollback-trigger model "could treat" a Item-2/3 threshold breach or Item-4 volume sufficiency as **one input among several** — never redefining or requiring those items' own thresholds to be fixed first. |
| Item 6 population affects canary-scoped interpretation (Items 1, 4, 8) | `SCOPING_DEPENDENCY` | Item 4's denominator, Item 1's "whole observation window" population, and Item 8's "Stage-6-scoped" case (per its own M12.4-row-6 framing) are all implicitly scoped to whatever cohort Item 6 eventually approves — none of the three can name a concrete population without it. |
| Item 1 ↔ Item 8 | `SEPARATE_BUT_EVIDENCE_RELATED` (preserved, §12) | Distinct timelines (proactive exit-qualification vs. reactive contingency) sharing an evidence base per canonical text's own words. |
| Item 5 ↔ any other item | `INDEPENDENT` | No canonical or accepted-preparation text couples Item 5's synchronous-execution-model finding to any other item's own methodology; its only dependency is the general async-design-adoption trigger named in its own revalidation-trigger list. |
| Item 2 ↔ Item 3 | `INDEPENDENT` as policy decisions, sharing a telemetry substrate | Both accepted preparations independently and explicitly state neither redefines, references as a component of, or combines with the other's rate formula. |

**No edge above is asserted stronger than its cited source supports.**

---

## 14. External evidence dependency matrix

**No evidence collection is executed, authorized, or simulated by this
document.**

| Item | External evidence required | Evidence currently collected | Collection authorized | Mapped Stage-6 A–J package (where source supports a mapping) |
|---|---|---|---|---|
| 1 | YES | NO | NO | `EV-A` (pre-execution readiness) precedes; the live observation itself is future-only, kept explicitly outside the pre-execution package per `DEFERRED_EXTERNAL_GATES.md` §4.2/§4.3's own three-moment separation. |
| 2 | YES | NO | NO | Same as Item 1 — real rejection-rate-at-volume data is §4.2/§4.3 live evidence, not an `EV-A`–`EV-J` pre-execution package item by itself. |
| 3 | YES | NO | NO | Same structure as Item 2. |
| 4 | CONDITIONAL (circular with Item 6) | NO | NO | Real observed volume is §4.2/§4.3 live evidence; contingent on Item 6's `cohort_size` first. |
| 5 | NO for Path A; CONDITIONAL for Path B | NO | NO | Not mapped to any A–J package — Path A needs a governance act, not evidence; Path B has no design to evidence. |
| 6 | YES | NO | NO | `EV-B` (staff-identity source) and `EV-J` (staff-cohort governance), per the runbook's own explicit citation in `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §12 row 6. |
| 7 | YES | NO | NO | `EV-H` (legacy staff-account writer fencing) — the runbook's own §3 entry, explicitly the "highest-risk evidence package in this runbook." |
| 8 | YES | NO | NO | Not separately lettered in the A–J scheme; its own evidence ("real cutover-speed/divergence data") is §4.2/§4.3 live evidence, sharing Item 1's own basis per canonical text. |

```
For every item: EVIDENCE_CURRENTLY_COLLECTED: NO
For every item: EVIDENCE_COLLECTION_AUTHORIZED: NO
No package is fabricated as complete anywhere in this matrix — every
EV-A through EV-J entry in the source runbook itself remains
NOT_COLLECTED (re-verified fresh this round by reading the runbook's own
§3 "Current status" fields, all still NOT_COLLECTED).
```

---

## 15. Governance authority matrix

**Reproduced and cross-checked against `STAGE6_APPROVAL_AUTHORITY_PREPARATION.md`'s
own §15 table (`e87f05b`), itself independently re-verified this round to
still be internally consistent with the more detailed Item 1–4/8
methodology work completed since.**

| Item | Approval authority required? | Technical evidence still needed? | Policy owner defined? | Independent review required? | External certification required? |
|---|---|---|---|---|---|
| 1 | Yes | Yes (real traffic) | No | Yes | No directly (feeds `EXTERNAL_CERTIFIED` only via the broader §4.1 gate) |
| 2 | Yes | Yes (real rate-at-volume) | No | Yes | No directly |
| 3 | Yes | Yes (real rate-at-volume) | No | Yes | No directly |
| 4 | Yes | Yes (real volume; circular with Item 6) | No | Yes | No directly |
| 5 | Yes (for the formal determination act itself) | No (Path A); N/A (Path B) | No | Yes | No |
| 6 | Yes | No (to choose a model); Yes (roster/org input to apply one) | No | Yes | No directly, but feeds `EV-B`/`EV-J` |
| 7 | Yes | Yes (legacy-side facts, dominant gap) | No | Yes | Yes (`EV-H`, "highest-risk... human approval required, YES") |
| 8 | Yes | Yes (cutover-speed/divergence data, dominant gap) | No | Yes | No directly |

```
APPROVAL_AUTHORITY_ESTABLISHED: NO  (preserved for all 8 rows)
```

**No approval owner, actor, or name is invented anywhere in this matrix**
— every "Policy owner defined?" cell is `No`, consistent with
`APPROVAL_OWNER: APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` across every
source document reviewed.

---

## 16. Readiness reassessment

**Default is `NO_CHANGE_SUPPORTED` unless canonical accepted evidence
already made a change true and the currently stored readiness is
demonstrably stale.** This round performed the following fresh checks
before concluding:

- Re-read `STAGE6_POLICY_APPROVAL_DOSSIERS.md`'s current §12 table
  (post-`85a98e6` amendment) — matches the governance state supplied for
  this round exactly, item for item.
- Re-verified no commit after `85a98e6` (the accepted dossier head) touches
  that file — `git log --follow` on the file's history was not needed
  since `git ls-tree`/`git show` on the lineage head already confirmed the
  file's current content matches the `85a98e6` diff's own post-image, and
  no subsequent commit in the chain (`e87f05b` through `3953090`) modifies
  it (independently confirmed: none of the eight subsequent preparation
  documents is that file, and each was validated at its own creation time
  to touch exactly one new file).
- Cross-checked each of the eight Item-specific preparation documents'
  own "Governance (unchanged by this document)" blocks — every one
  states the same eight readiness values, with no drift found across any
  of them.
- Checked whether any accepted document's own findings, if taken at face
  value, would already satisfy a *stored* readiness label that the
  register has not yet caught up to (the specific failure mode this
  section exists to catch) — none found. Every item whose local
  preparation is `COMPLETE` (§4) is *methodology* complete, not
  *evidence* or *approval* complete, and no accepted document claims
  otherwise for any item.

```
READINESS_REASSESSMENT: NO_CHANGE_SUPPORTED
```

No mismatch between stored readiness and accepted evidence was found. No
document is mutated as a result of this section, consistent with a
`NO_CHANGE_SUPPORTED` finding.

---

## 17. Local preparation completeness

```
LOCAL_POLICY_PREPARATION_COVERAGE: COMPLETE
```

This classification concerns **documentation/methodology preparation
only** — every one of the eight Policy Decision Register items now has a
dedicated, source-grounded preparation artifact (§3, §4) that reproduces
canonical text, inventories local technical capability, and prepares
symbolic/conceptual decision models without selecting a value.

```
LOCAL_PREPARATION_COMPLETE != GOVERNANCE_READY
LOCAL_PREPARATION_COMPLETE != EXTERNAL_CERTIFIED
LOCAL_PREPARATION_COMPLETE != CANARY_AUTHORIZED
```

Local preparation being complete means the *shape* of every future
decision has been narrowed as far as local repository analysis can narrow
it — it does not mean any decision has been made, any evidence has been
collected, any authority has been established, or any execution has been
authorized.

---

## 18. Remaining blocker classification

| Blocker | Primary category | Affected item(s) |
|---|---|---|
| Real observed clean-window/rejection-rate/failure-rate/volume data at live traffic | `EXTERNAL_EVIDENCE` | 1, 2, 3, 4, 8 |
| Legacy-side facts about the Supabase dashboard's own internals (routing, privilege model, credentials) | `EXTERNAL_EVIDENCE` | 7 |
| A real, certified staff-identity source and a real approved cohort | `EXTERNAL_EVIDENCE` + `GOVERNANCE_AUTHORITY` (both apply) | 6, and indirectly 1, 4, 8 |
| A named approval owner / established approval-authority model | `GOVERNANCE_AUTHORITY` | 1, 2, 3, 4, 5, 6, 7, 8 (all eight) |
| Numeric threshold/duration/mechanism selection itself, once evidence and authority exist | `POLICY_DECISION` | 1, 2, 3, 4, 6, 7, 8 |
| A formal `NOT_APPLICABLE` determination for Item 5 (Path A) | `POLICY_DECISION` (gated by `GOVERNANCE_AUTHORITY`) | 5 |
| The `EV-H` controlled dry run, independently reviewed | `EXTERNAL_CERTIFICATION` | 7 |
| No Stage-6-level test exercises the stale-version CAS path (§25 non-ledger) | `LOCAL_TECHNICAL_GAP` | 3 (does not block the methodology itself, §17) |
| No process-restart + disable/recovery test; no admission-vs-execution race test (§25 non-ledger) | `LOCAL_TECHNICAL_GAP` | 8 (does not block the methodology itself) |
| No automated stop-trigger → disable pipeline exists (§25 non-ledger) | `LOCAL_TECHNICAL_GAP` | 8 (a design gap for a *future* real canary, not a preparation-round blocker) |
| Real Stage-6 staff canary execution itself | `PRODUCTION_AUTHORIZATION` | All eight, downstream of every other blocker |
| Real cutover / `TARGET_AUTHORITY` | `PRODUCTION_AUTHORIZATION` | All eight, further downstream |

**No `LOCAL_DOCUMENTATION_GAP` blocker was identified this round** — every
item has a dedicated preparation artifact (§4).

**A genuine local/free preparation blocker does remain**, but it is
narrowly technical, not documentation-shaped: the three `LOCAL_TECHNICAL_GAP`
rows above (stale-version test coverage, restart/recovery test coverage,
automated trigger pipeline) are real, source-confirmed gaps in the
*engineering* — not the *methodology* — and could, in principle, be closed
by local, free, non-external engineering work in a future round, separate
from the eight policy-methodology preparations this synthesis consolidates.

---

## 19. Local vs. non-local next action

```
LOCAL_PREPARATION_GAP_REMAINS: NO
```

For the eight Policy Decision Register items' own **methodology**
preparation — the subject of this consolidation — no further local/free
documentation work is identified as outstanding (§17). Subsequent
**material progress** on any of the eight items depends on one or more of:
external evidence collection (§14, `NOT_AUTHORIZED`), governance authority
establishment (§15, `APPROVAL_AUTHORITY_ESTABLISHED: NO`), or an explicit
future authorization this document does not initiate, request, or imply.

**Separately, and not conflated with the above:** the three engineering-
level `LOCAL_TECHNICAL_GAP` items named in §18 (stale-version test, restart
test, automated-trigger pipeline) are technically closeable by future
local work — but closing them is an *engineering* task, distinct from and
not required to complete the *policy-methodology preparation* this
consolidation addresses, and is not initiated here.

---

## 20. Master Checklist position

**Freshly compared this round against `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`
§5's own four-condition checklist, re-read in full:**

| §5 condition | Currently satisfied? |
|---|---|
| `EV-A` through `EV-J` each show a PASS artifact, independently reviewed | **NO** — every evidence package's `Current status` field, re-checked this round, remains `NOT_COLLECTED`. |
| All 8 Policy Decision items are resolved | **NO** — `Policies resolved: 0/8`, confirmed throughout this synthesis. |
| Independent review has separately signed off on every item above | **NO** — no review has occurred, since no evidence or decision exists to review. |
| No STOP condition was triggered and left unresolved during collection | N/A — no collection has been attempted. |

```
MASTER_CHECKLIST_POSTURE: NOT_READY_FOR_EXTERNAL_AUDIT
```

**Explicit blockers:** zero of ten evidence packages (`EV-A`–`EV-J`)
collected; zero of eight policy decisions resolved; zero independent
reviews performed. This posture is unchanged by, and not improved by, the
completeness of local methodology preparation (§17) — the runbook's own
checklist measures evidence and decisions, not preparation quality.
`READY_FOR_EXTERNAL_AUDIT` is not claimed, and — per the runbook's own
explicit text, re-quoted here — even a fully-checked list "produces
`READY_FOR_EXTERNAL_AUDIT` at most. It cannot self-produce
`EXTERNAL_CERTIFIED`."

---

## 21. Approval authority boundary

```
APPROVAL_AUTHORITY_ESTABLISHED: NO
```

Preserved, unchanged, throughout this document. No authority model is
selected. No owner is appointed. No item is approved.

---

## 22. Staff identity / cohort boundary

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
REAL_STAFF_ROSTER: NOT_CREATED
Policy Item 6: NEEDS_APPROVAL_AUTHORITY
```

Preserved, unchanged, throughout this document, including the explicit
separation maintained in §10 between the technical mechanism question and
the governance/roster question.

---

## 23. Policy 7 / writer-fence boundary

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_COLLECTION: NOT_AUTHORIZED
WRITER_SWITCH: NONE
```

Preserved, unchanged, throughout this document. The canonical nine-item
§M35 menu is reproduced exactly in §11 with no selection.

---

## 24. Canonical Low ledger

**Preserved exactly, re-verified fresh this round against
`DEFERRED_EXTERNAL_GATES.md` §2's own open-findings table — no
modification.**

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low

**CLOSED:**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

No finding is closed, reopened, renamed, reclassified, or added by this
document.

---

## 25. Non-ledger observation register

**Consolidated, none promoted to the canonical Low ledger.**

| # | Observation | Source status | Affected item(s) | Local/external | Already addressed? | Blocks current local-preparation completeness (§17)? |
|---|---|---|---|---|---|---|
| 1 | Pre-telemetry malformed-input validation guard (`Stage6AccountCommandService.execute()`'s first statement throws before any telemetry call) | Source-confirmed, fresh re-read in the Item 2/3 preparations | 2, 3, 4 (denominator definitions) | Local | Documented as a methodology caveat in Items 2/3/4's own preparation; not engineered around | No — a documented, disclosed limitation, not an unaddressed gap in the methodology itself |
| 2 | No Stage-6 service/integration test executes a real stale-version CAS race through `Stage6AccountCommandService` and verifies `FAILURE`/`mutation_failed` telemetry | Source-confirmed, fresh repository-wide search in the Item 3 preparation | 3 | Local (a test-coverage gap) | Documented, not closed | No — the methodology accounts for this gap explicitly; closing it is future engineering work (§18) |
| 3 | DB commit occurs before `SUCCESS` telemetry dispatch, creating a possible post-commit/pre-telemetry success-undercount window | Source-confirmed, fresh trace in the Item 3 preparation | 1, 3, 4, 8 (any volume/rate computation) | Local (structural, narrow) | Documented as a proposed treatment (trust the durable record over telemetry) in Items 3/8 | No |
| 4 | Admission/execution race: routing is checked before mutation and not re-checked/locked before `applyTransition`; a concurrent disable may occur after admission | Source-confirmed, fresh re-read of `Stage6DisableRecoveryIT`/`Stage6AccountCommandService` in the Item 8 preparation | 8 (rollback capability precision) | Local (a test-coverage gap) | Documented as a precisely-scoped capability limitation, not overclaimed | No — the Item 8 methodology explicitly scopes its "flag off" claim to exclude this case |
| 5 | No process-restart + disable/recovery test exists | Source-confirmed, fresh search in the Item 8 preparation | 8 | Local (a test-coverage gap) | Documented | No |
| 6 | No automated production stop-trigger → disable pipeline exists anywhere in the repository (every existing test manually sequences the two actions) | Source-confirmed, fresh re-read of all four `Stage6StopConditionTest` scenarios in the Item 8 preparation | 8 | Local (a design gap for a *future* real canary) | Documented | No — the Item 8 methodology's own rollback-trigger model explicitly treats this absence as the current state, not as something the methodology needed to build |

**No observation above is promoted to `W2_D_*` canonical status by this
document.**

---

## 26. Production / M8 boundary

```
Account Lifecycle M8: LEGACY_AUTHORITY
targetProvisioned: false
EXTERNAL_CERTIFIED: NO / DEFERRED
TARGET_AUTHORITY: NOT_AUTHORIZED
Production Cutover: NOT_AUTHORIZED
Writer Switch: NONE
Legacy Read-Only: NOT_AUTHORIZED
Legacy Retirement: NOT_AUTHORIZED
Real Stage-6 production staff canary: NOT_AUTHORIZED
```

All preserved, unchanged, throughout this document.

---

## 27. What consolidation does not mean

This consolidated synthesis explicitly does **NOT** mean:

- 8/8 policies approved.
- 8/8 policies resolved.
- External evidence collected.
- Approval authority established.
- Policy 7 (writer-fencing mechanism) selected.
- A real staff roster created.
- A real Stage-6 canary authorized.
- Production cutover authorized.
- Rollback authorized or executed.
- `EXTERNAL_CERTIFIED`.
- `TARGET_AUTHORITY` granted.
- Account Lifecycle M8 advanced beyond `LEGACY_AUTHORITY`.

`LOCAL_POLICY_PREPARATION_COVERAGE: COMPLETE` (§17) is a statement about
the *methodology* layer only, and carries none of the above.

---

## 28. Future governance review package (blank index)

**No unavailable evidence is populated below.** This is an index shape for
a future authorized reviewer, not a completed package.

```
GOVERNANCE_REVIEW_PACKAGE_INDEX:

  canonical_policy_register:
    reference: DEFERRED_EXTERNAL_GATES.md §5
    status: CANONICAL, UNCHANGED

  accepted_preparation_artifacts:
    - STAGE6_POLICY_ITEM1_CLEAN_WINDOW_DURATION_PREPARATION.md (de87e73)
    - STAGE6_POLICY_ITEM2_MAX_REJECTION_THRESHOLD_PREPARATION.md (4f73e6b)
    - STAGE6_POLICY_ITEM3_MAX_FAILURE_THRESHOLD_PREPARATION.md (64fb0da)
    - STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md (00af55c)
    - STAGE6_LOCAL_DECISION_EVIDENCE.md §5 / STAGE6_POLICY_APPROVAL_DOSSIERS.md (Item 5, 85a98e6)
    - STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md (6bc2fd0)
    - STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md (abeb3de)
    - STAGE6_POLICY_ITEM8_ROLLBACK_OBSERVATION_WINDOW_PREPARATION.md (3953090)
    - STAGE6_APPROVAL_AUTHORITY_PREPARATION.md (e87f05b)
    - this document (STAGE6_CONSOLIDATED_POLICY_DOSSIER_READINESS_SYNTHESIS.md)

  current_readiness:
    reference: §3 of this document / STAGE6_POLICY_APPROVAL_DOSSIERS.md §12
    status: 1/2/3/7/8 NEEDS_EXTERNAL_EVIDENCE; 4 NOT_READY;
            5 LOCAL_DRAFT_READY; 6 NEEDS_APPROVAL_AUTHORITY

  external_evidence_package_placeholders:
    EV-A through EV-J: NOT_COLLECTED  (placeholder only, no data)

  approval_authority_placeholder:
    owner: NOT YET AVAILABLE
    model: NOT YET AVAILABLE
    basis: NOT YET AVAILABLE

  independent_review_placeholder:
    reviewer: NOT YET AVAILABLE
    result: NOT YET AVAILABLE
    timestamp: NOT YET AVAILABLE

  final_decision_placeholder (per policy item, ×8):
    decision_result: NOT MADE
    decision_timestamp: NOT YET AVAILABLE
    rationale: NOT YET AVAILABLE
```

---

## 29. Final synthesis

- **Local preparation coverage:** `COMPLETE` across all eight Policy
  Decision Register items, at the methodology/documentation layer (§4,
  §17) — three items (6, 7, and Path B of 5) have an explicit, permanent
  local-preparation ceiling (organizational roster, legacy-side facts, and
  a nonexistent design, respectively) that no further local work can
  close.
- **Current readiness:** unchanged — 1/2/3/7/8 `NEEDS_EXTERNAL_EVIDENCE`;
  4 `NOT_READY`; 5 `LOCAL_DRAFT_READY`; 6 `NEEDS_APPROVAL_AUTHORITY` (§3,
  §16, `NO_CHANGE_SUPPORTED`).
- **Unresolved policy decisions:** all eight — 0/8 approved, 0/8 resolved
  (§3, throughout).
- **External evidence dependencies:** all eight items ultimately require
  external or live evidence (Item 5/Path A is the narrow exception,
  needing only a governance act); none is collected or authorized (§14).
- **Governance authority dependencies:** all eight items require
  established approval authority, which does not exist
  (`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`, §15).
- **Local technical/documentation gaps:** none at the documentation layer
  (§17); three narrow, disclosed engineering-test gaps remain at the
  non-ledger level (§18, §25), none of which blocks the methodology
  preparation itself.
- **Master Checklist posture:** `NOT_READY_FOR_EXTERNAL_AUDIT` — zero of
  ten evidence packages collected, zero of eight decisions resolved (§20).
- **Real Stage-6 execution:** remains entirely unauthorized, at every
  layer — technical (no target provisioned), organizational (no cohort,
  no approval authority), and governance (`EXTERNAL_CERTIFIED: NO/DEFERRED`,
  `TARGET_AUTHORITY: NOT_AUTHORIZED`) (§26, §27).

---

## 30. Validation performed this round

1. Exactly one new file changed — confirmed via `git status`/`git diff --stat`
   before commit (§32).
2. No canonical doc changed — `PLATFORM_ARCHITECTURE.md`,
   `MIGRATION_ROADMAP.md`, `README.md`, `DEFERRED_EXTERNAL_GATES.md` only
   read, never opened for writing.
3. No existing dossier changed — `STAGE6_POLICY_APPROVAL_DOSSIERS.md`,
   `STAGE6_DOSSIER_READINESS_REASSESSMENT.md` only read.
4. No accepted preparation artifact changed — all eight Item-specific and
   two mechanism-preparation documents only read.
5–8. No source, test, migration, or config file changed — this is a
   documentation-only synthesis round.
9. All 8 readiness states unchanged — verified item by item in §3, §5–§12.
10–11. Policies approved/resolved remain 0/8 throughout.
12. Approval authority remains `NO` throughout (§15, §21).
13. Staff identity remains `UNRESOLVED` throughout (§22).
14. Real staff roster remains `NOT_CREATED` throughout (§22).
15. Policy 7 remains `UNRESOLVED` throughout (§23).
16. EV-H remains `NOT_AUTHORIZED` throughout (§23).
17–20. No numeric policy value, duration, threshold, or rollback trigger
   selected anywhere in this document — confirmed by construction (every
   §5–§12 synthesis section states "NOT SELECTED"/"NOT MADE").
21. No canonical Low finding altered — §24 reproduces the ledger verbatim,
   unchanged.
22. No non-ledger observation promoted — §25 explicitly states none is
   promoted.
23–26. External evidence, real canary, production cutover, and
   `TARGET_AUTHORITY` all remain `NOT_AUTHORIZED` throughout (§14, §26).
27. M8 remains `LEGACY_AUTHORITY` throughout (§26).
28. `targetProvisioned` remains `false` throughout (§26).
29. No Policy Item 9 created — this document addresses exactly the
   existing eight-item register, adding no new item.

---

## 31. Files changed

Exactly one new file: this document
(`docs/observability/STAGE6_CONSOLIDATED_POLICY_DOSSIER_READINESS_SYNTHESIS.md`).
No other file in the repository is modified by this round.

---

## 32. Graphify

Per this round's explicit instruction ("Documentation mutation round... No
Graphify query. No Graphify orientation. No Graphify before final
validation."), no `graphify query`/orientation call was made before or
during drafting. `graphify update .` is run exactly once, after this
document and all validation above are complete.

---

## 33. Commit

Recorded in the final report (§35 of the response format), not duplicated
here.

---

## 34. Governance (unchanged by this document)

```
Source lineage head:            3953090df4d7dd03015e7ec539ba6474a18809ce
Accepted dossier head:          85a98e6759f38779daa80fb5ba8123b4a906358c
Policy readiness:
    1 NEEDS_EXTERNAL_EVIDENCE
    2 NEEDS_EXTERNAL_EVIDENCE
    3 NEEDS_EXTERNAL_EVIDENCE
    4 NOT_READY
    5 LOCAL_DRAFT_READY
    6 NEEDS_APPROVAL_AUTHORITY
    7 NEEDS_EXTERNAL_EVIDENCE
    8 NEEDS_EXTERNAL_EVIDENCE
Policies approved:              0 / 8
Policies resolved:              0 / 8
APPROVAL_AUTHORITY_ESTABLISHED: NO
APPROVAL_OWNER:                 APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
STAFF_IDENTITY_SELECTION:       UNRESOLVED
REAL_STAFF_ROSTER:              NOT_CREATED
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
EV_H_COLLECTION:                NOT_AUTHORIZED
EXTERNAL_EVIDENCE_COLLECTION:   NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY: NOT_AUTHORIZED
PRODUCTION_CUTOVER:              NOT_AUTHORIZED
WRITER_SWITCH:                   NONE
ACCOUNT_LIFECYCLE_M8:            LEGACY_AUTHORITY
targetProvisioned:               false
EXTERNAL_CERTIFIED:              NO / DEFERRED
TARGET_AUTHORITY:                NOT_AUTHORIZED
LEGACY_READ_ONLY:                NOT_AUTHORIZED
LEGACY_RETIRED:                  NOT_AUTHORIZED
MERGE:                           NOT_AUTHORIZED
PUSH:                            NOT_AUTHORIZED
```

---

## 35. Verdict

```
READY_FOR_STAGE6_CONSOLIDATED_POLICY_SYNTHESIS_AUDIT
```
