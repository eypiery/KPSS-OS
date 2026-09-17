# Stage-6 Policy Item 6 — Actual Operational Approver — Project Owner Decision Packet

```
ARTIFACT_AUTHORITY:              SAFE_NON_CANONICAL
PURPOSE:                         OWNER_DECISION_PREPARATION_ONLY
DECISION_AUTHORITY:              PROJECT_OWNER
AI_DECISION_AUTHORITY:           NONE
ACTUAL_APPROVER_SELECTION:       NOT_PERFORMED_BY_THIS_PACKET
ITEM6_APPROVAL:                  NOT_PERFORMED_BY_THIS_PACKET
ITEM6_RESOLUTION:                NOT_PERFORMED_BY_THIS_PACKET
EXTERNAL_EVIDENCE_COLLECTION:    NOT_AUTHORIZED
```

This document does not select, recommend, rank, or imply any actual person.
It packages the certified state of Policy Item 6's "who" sub-question into
the artifact a `PROJECT_OWNER` needs to make, or defer, that specific
decision. It mirrors the structure of
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_DECISION_PACKET.md` (`aeb2791a...`, the
governance-*model* packet) only where this narrower question's shape
actually matches that packet's shape; where it does not — this packet asks
about a real, unnamed organizational fact rather than a choice among
source-defined structural alternatives — it does not borrow that packet's
semantics.

Prepared against accepted lineage head
`f2ff99dbe24bdb64147a9a54af0cc7f1b42e9009` (which itself already carries the
`aeb2791` governance-model packet, the
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`
model decision, and the `EV-J` resolution-cycle remediation).

---

## 1. Canonical policy identity

| Field | Value |
|---|---|
| Policy item | 6 |
| Canonical label | Approved staff cohort selection / approval authority (`DEFERRED_EXTERNAL_GATES.md` §5 row 6, verbatim) |
| Canonical decision question (compound) | Who may approve staff-cohort membership, and by what governance model? |
| Governance-model half | **Answered** — `SELECTED_GOVERNANCE_MODEL: SINGLE_NAMED_APPROVER`, `PROJECT_OWNER`, 2026-09-16T15:41:48+03:00 (`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`) |
| "Who" half | **Not answered** — `ACTUAL_ITEM6_APPROVER_IDENTITY: NOT_SELECTED` |
| Canonical approval owner | `PROJECT_OWNER` (role-based, exclusive, sole; `EXCLUSIVE_ROLE_BASED_AUTHORITY`; established `b76c58e2437d0b378df477d3924f5b1cf96572a8`) |

---

## 2. Three levels — kept distinct, not collapsed

This packet exists precisely because these three are different facts, and
conflating any two of them is the error this round must avoid.

| Level | Field | Status |
|---|---|---|
| **A. Already decided** | `SELECTED_GOVERNANCE_MODEL` | `SINGLE_NAMED_APPROVER` — closed, not reopened by this packet |
| **B. Current decision subject** | `ACTUAL_ITEM6_APPROVER_IDENTITY` | `NOT_SELECTED` — this packet's subject matter |
| **C. Future separate approval act** | `FULL_ITEM6_APPROVAL_REQUIRES_NEW_OWNER_ACT` | `YES` — a distinct, later, explicitly recorded act; not performed by naming a candidate, and not performed by this packet |

Level A is **closed**. This packet does not reopen, re-evaluate, or ask the
Project Owner to reconsider the governance model (single named approver vs.
two-person rule vs. committee) — that choice was made and is not revisited
here. This packet's entire scope is Level B. Level C is named for context
only — a future, separate, explicit Project Owner approval act, with its own
recording, is required after Level B, and this packet does not perform it,
precommit it, or presume its outcome.

---

## 3. The narrow decision subject

> **Who is the one actual operational approver under the already-selected
> `SINGLE_NAMED_APPROVER` governance model?**

This is the only question this packet asks. It does **not** ask the Project
Owner to:

- reconsider the governance model (Level A, closed);
- name a staff-identity mechanism (`STAFF_IDENTITY_SELECTION`, a separate
  track — `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §7);
- create a real staff roster;
- select or approve any cohort member;
- perform the full, separate Item 6 approval act (Level C).

---

## 4. External organizational input — what the repository does not contain

**The repository contains no actual candidate person.** These facts do not
exist locally and cannot be derived from any source in this repository. No
value below is invented, guessed, or defaulted.

```
ACTUAL_CANDIDATE_PERSON:                UNSET
ACTUAL_CANDIDATE_ORGANIZATIONAL_ROLE:   UNSET
ORGANIZATIONAL_SOURCE_OF_TRUTH:         UNSET / REQUIRED_EXTERNAL_INPUT
CANDIDATE_AUTHORITY_OR_STANDING:        UNVERIFIED
CANDIDATE_CONFLICT_WITH_SELF_APPROVAL_RULE:  UNVERIFIED

CANONICAL_UUID:                         NOT_REQUIRED_TO_MAKE_POLICY_SELECTION
                                         (DO NOT populate without a real,
                                         source-backed value — see §8 below)

REAL_ROSTER:                            NOT_CREATED
STAFF_IDENTITY_MECHANISM:               UNRESOLVED
```

No `CANDIDATE_AVAILABILITY` / `OPERATIONAL_ACCEPTANCE` field is included:
no accepted source discusses an availability or operational-acceptance
requirement for this role, so no such field is invented here.

**Precise, non-circular framing (carried forward from the accepted `EV-J`
resolution-cycle remediation, `f2ff99d`):** the real staff roster and the
staff-identity mechanism are genuine, unresolved gaps, but they are
**downstream** operational/evidence gaps (they feed `EV-B`/`EV-J` and real
cohort execution) — they are **not** prerequisites to Item 6's own policy
resolution, and this packet does not ask the Project Owner to supply them.

---

## 5. Neutral candidate decision surface — blank

**No candidate is populated below.** No name, role title, email, UUID, or
organizational fact is pre-filled anywhere in this section.

```
CANDIDATE_PERSON:                       ________________
CANDIDATE_ORGANIZATIONAL_ROLE:          ________________
SOURCE_OF_CANDIDATE_FACT:               ________________

IS_THIS_A_REAL_ORGANIZATIONAL_FACT:     <YES / NO / UNVERIFIED>
SELF_APPROVAL_CONFLICT_CHECK:           <PASS / FAIL / UNVERIFIED>
SOURCE_SUPPORT_FOR_SELECTION:           ________________

PROJECT_OWNER_DECISION:                 <BLANK — RESERVED FOR PROJECT OWNER>
PROJECT_OWNER_RATIONALE:                <BLANK — OPTIONAL / RESERVED FOR PROJECT OWNER>
```

`SELF_APPROVAL_CONFLICT_CHECK` exists so that, whenever a real candidate is
eventually considered, the Project Owner (or whoever completes this
surface) explicitly checks that candidate against §7's guardrail before
recording a decision — it does not itself resolve that check; see §7.

---

## 6. Project Owner candidacy boundary

```
PROJECT_OWNER_AS_OPERATIONAL_APPROVER:  SOURCE_SILENT
```

Meaning, precisely:

- **not required** — no source states the operational approver must be
  `PROJECT_OWNER`;
- **not automatically selected** — choosing the governance *model* did not
  select the operational approver (`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`
  §5: *"this does not automatically make `PROJECT_OWNER` the eventual
  operational single named approver — no source anywhere equates the two
  roles"*);
- **not explicitly forbidden** — no source bars `PROJECT_OWNER` from also
  being the operational approver;
- **not explicitly permitted with conditions** — no source states
  conditions under which `PROJECT_OWNER` specifically may hold this role,
  beyond the same self-approval guardrail (§7) that would apply to any
  candidate.

This packet does **not** list `PROJECT_OWNER` as a default candidate, does
not bias the blank decision surface (§5) toward or away from `PROJECT_OWNER`,
and treats `PROJECT_OWNER` as one unpopulated possibility among an unstated
set — never as a suggested answer.

---

## 7. Self-approval guardrail — mandatory, unchanged, not solved here

```
SELF_ENROLLMENT:   PROHIBITED
SELF_APPROVAL:     PROHIBITED
```

Preserved exactly as certified. The eventual operational approver is **not**
categorically barred from ever being considered for cohort membership. The
constraint is narrower and specific: **if** the operational approver is ever
themselves considered for cohort membership, **they must not approve their
own case.**

```
SELF_APPROVAL_EXCEPTION_PATH:   UNDEFINED
```

No backup approver, `PROJECT_OWNER` override, second approver, temporary
approver, delegation mechanism, or recusal authority exists in any accepted
source, and none is invented here. No automatic cohort-exclusion rule for
the approver exists either.

**Explicit warning:** naming an actual approver in a future act does **not**
resolve this gap. If the named approver is later considered for cohort
membership, the question of who approves that specific case remains
genuinely open until a separate, future, explicit governance act addresses
it. This packet does not attempt to solve it.

---

## 8. Revocation / replacement — open governance questions, not invented processes

```
APPROVER_REPLACEMENT_RULE:                      UNDEFINED
APPROVER_ASSIGNMENT_REVOCATION_RULE:            UNDEFINED
APPROVER_REPLACEMENT_REQUIRES_ITEM6_RERESOLUTION:  UNDEFINED
APPROVER_REPLACEMENT_REQUIRES_NEW_EVJ:          UNDEFINED
```

No accepted source defines who may revoke or replace the Item 6 operational
approver, whether replacement requires re-resolving Item 6, or whether
replacement requires a new `EV-J` package. (This is distinct from — and must
not be confused with — the separately-established `PROJECT_OWNER` **policy
authority** succession model in `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`
§6–§9, which governs transfer of the role that *decides* Item 6 on an
explicit ownership transfer, not replacement of the operational approver
Item 6 *names*. A prior read-only reconstruction round noted, as a `DERIVED`
inference, that `PROJECT_OWNER` would *plausibly* also hold approver-
replacement authority by extension of its general Item 6 approval scope —
that inference is **not** promoted to canonical fact here.) These are left
as open governance questions for a future, separate act; none is answered
by this packet.

---

## 9. Single-approver cardinality

```
SELECTED_MODEL:              SINGLE_NAMED_APPROVER
CARDINALITY_INTERPRETATION:  EXACTLY_ONE_ACTIVE  (DERIVED_FROM_ACCEPTED_OPTION_A_DESCRIPTION)
```

Source basis (`STAGE6_POLICY_ITEM6_PROJECT_OWNER_DECISION_PACKET.md` §3,
Option A, verbatim in substance): *"One specific individual holds sole
approval authority for cohort membership"*; *"AUTHORITY SHAPE: Single
point"*; *"SINGLE-POINT-OF-FAILURE RISK: highest — approver unavailability
blocks every membership change."* No accepted source describes a
primary-plus-alternates or multiple-concurrent-approver shape for the
selected model — that shape belongs to the rejected Options B/C. No
alternate approver is invented here.

---

## 10. Policy decision effect — careful, not precommitted

If the Project Owner later selects the actual approver (Level B, §3), the
substantive canonical "who" half of the compound question becomes answered
for the first time. **This packet itself performs no such selection.**
Consequently, this packet does not — and must not be read to — change:

```
ITEM6_POLICY_DECISION:  NOT MADE
```

No future status is precommitted anywhere in this document. Whether naming
the approver alone (absent a further explicit act) would move
`ITEM6_POLICY_DECISION` to `MADE` is not decided here — that determination,
like the approval act itself, belongs to a future, separate, explicit
Project Owner act, not to this preparation packet.

---

## 11. Full Item 6 approval — a separate future act

```
FULL_ITEM6_APPROVAL_REQUIRES_NEW_OWNER_ACT:  YES
```

Selecting or identifying the actual approver does **not**, by itself, equal
approving Item 6. A full Item 6 approval requires a new, explicit,
separately recorded Project Owner approval act, with its own timestamp.

```
GOVERNANCE_MODEL_DECISION_TIMESTAMP:  2026-09-16T15:41:48+03:00  (model-selection only — NOT reusable)
FUTURE_FULL_APPROVAL_TIMESTAMP:       <NOT YET RECORDED — not invented here>
```

`2026-09-16T15:41:48+03:00` belongs exclusively to the governance-model
selection recorded in
`STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md`. It
is not reused as, and must not be read as, a future full-Item-6-approval
timestamp. No future timestamp is fabricated by this packet.

---

## 12. Item 6 resolution — current blockers, no cycle reintroduced

```
ITEM6_RESOLVED:  NO
```

Current Item 6 policy-resolution blockers (per the accepted `EV-J`
resolution-cycle remediation, `f2ff99d`):

1. `ACTUAL_ITEM6_APPROVER_IDENTITY: NOT_SELECTED`
2. No full, separate Project Owner approval act for the completed Item 6
   decision has been recorded.

**Not** listed as Item 6 resolution blockers, and not reintroduced here:
`EV-B`, `EV-J`, the real staff roster, the staff-identity mechanism, cohort
size, actual cohort membership, or an independent `EV-J` reviewer. Those
remain real, downstream execution/evidence concerns — never a precondition
of Item 6's own policy resolution.

---

## 13. EV-B / EV-J relationship — preserved, not reintroduced

```
EV-B Prerequisite:  EV-A PASS
EV-J Prerequisite:  EV-B PASS; Policy Decision item 6 (§4) resolved
```

Therefore:

```
EV_B_REQUIRED_FOR_ITEM6_RESOLUTION:  NO
EV_J_REQUIRED_FOR_ITEM6_RESOLUTION:  NO
ITEM6_EVJ_RESOLUTION_CYCLE:          NONE
```

This packet does not touch, weaken, or reintroduce any variant of the fixed
circular dependency. `EV-J` remains strictly downstream of Item 6's
resolution, never a precondition of it.

---

## 14. Item 4 — unaffected

```
ITEM4_STATUS:                          NOT_READY
ITEM4_EFFECT_OF_APPROVER_SELECTION:    NONE
```

Item 4's formula (`DEFERRED_EXTERNAL_GATES.md` §5 row 4, verbatim) is
*"the approved cohort size (item 6) × expected command frequency for that
cohort."* Preparing this decision surface — or even a future act naming the
actual approver — supplies neither factor: it does not provide an approved
cohort size, an expected command frequency, or a minimum-volume threshold.
This packet does not advance, reassess, or otherwise touch Item 4.

---

## 15. Policy counts — unaffected

```
POLICIES_APPROVED:      1 / 8   (Item 5 only — unchanged)
POLICIES_RESOLVED:      1 / 8   (Item 5 only — unchanged)
POLICY_COUNT_EFFECT:    NONE
```

Preparing this packet is a documentation act, not a decision act — it does
not, by itself or by implication, move either roster-level counter. No
future count change is precomputed or implied here.

---

## 16. Project Owner decision template — blank

```
DECISION_ACTOR:                          PROJECT_OWNER

ACTUAL_APPROVER_SELECTED:                <BLANK>
ACTUAL_APPROVER_PERSON:                  <BLANK>
ORGANIZATIONAL_ROLE:                     <BLANK>
SOURCE_OF_ORGANIZATIONAL_FACT:           <BLANK>
SELF_APPROVAL_GUARDRAIL_ACKNOWLEDGED:    <BLANK>

OWNER_DECISION_STATEMENT:                <BLANK>
OWNER_DECISION_TIMESTAMP:                <BLANK>

FULL_ITEM6_APPROVAL_IN_THIS_ACT:         <BLANK>
```

No field above is pre-filled, defaulted, or inferred by this packet. Fields
that represent current certified state (e.g. `ACTUAL_ITEM6_APPROVER_IDENTITY:
NOT_SELECTED`, `ITEM6_APPROVED: NO`) are stated elsewhere in this document
(§§1–2, 10–12) as facts, not as pre-filled answers in this owner-facing
template — this template itself contains no YES/NO prefill for any future
owner choice.

---

## 17. Milestone model — descriptive, non-canonical, planning only

**This section is planning-convenience only. It introduces no new canonical
state token and pre-authorizes nothing.**

```
GOVERNANCE_MODEL_SELECTED:                 YES
ACTUAL_APPROVER_EXTERNAL_FACT_AVAILABLE:   NO
ACTUAL_APPROVER_SELECTED:                  NO
FULL_ITEM6_OWNER_APPROVAL_ACT_RECORDED:    NO

ITEM6_POLICY_DECISION:                     NOT MADE
ITEM6_APPROVED:                            NO
ITEM6_RESOLVED:                            NO

EV_B:                                      NOT_COLLECTED
EV_J:                                      NOT_COLLECTED
```

No intermediate canonical state (e.g. a "partially approved" or "model
approved" token) is invented — this mirrors the same discipline the accepted
governance-model decision record already applied
(`ITEM6_INTERMEDIATE_STATE_MODEL_UNDEFINED: does not apply`).

---

## 18. What this packet does not authorize

This packet does **not**:

- select an actual person;
- select `PROJECT_OWNER` as the operational approver;
- create a real staff roster;
- select a staff-identity mechanism;
- approve Item 6;
- resolve Item 6;
- collect `EV-B`;
- collect `EV-J`;
- authorize external evidence collection;
- authorize a real Stage-6 staff canary;
- authorize a production cutover;
- authorize a writer-fencing mechanism or writer switch;
- advance Account Lifecycle M8 beyond `LEGACY_AUTHORITY`;
- change any policy count.

---

## 19. External / production boundaries — preserved exactly

```
EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
EV_B:                                  NOT_COLLECTED
EV_J:                                  NOT_COLLECTED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:   NOT_AUTHORIZED
PRODUCTION_CUTOVER:                    NOT_AUTHORIZED
WRITER_SWITCH:                         NONE
ACCOUNT_LIFECYCLE_M8:                  LEGACY_AUTHORITY
targetProvisioned:                     false
EXTERNAL_CERTIFIED:                    NO / DEFERRED
TARGET_AUTHORITY:                      NOT_AUTHORIZED
LEGACY_READ_ONLY:                      NOT_AUTHORIZED
LEGACY_RETIRED:                        NOT_AUTHORIZED

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

---

## 20. Current policy roster state (reference only — not mutated by this packet)

```
POLICIES_APPROVED:   1 / 8   (Item 5 only)
POLICIES_RESOLVED:   1 / 8   (Item 5 only)

Item 1: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 2: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 3: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 4: NOT_READY / APPROVED NO / RESOLVED NO
Item 5: FORMAL_NOT_APPLICABLE / APPROVED YES / RESOLVED YES
Item 6: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO   (unchanged by this packet)
Item 7: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
Item 8: NEEDS_EXTERNAL_EVIDENCE / APPROVED NO / RESOLVED NO
```

`STAGE6_POLICY_APPROVAL_DOSSIERS.md` is **not** modified by this packet —
this section is a reference snapshot, not a mutation.

### Low ledger (reference, unchanged)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

### Non-ledger observations (reference, unchanged, 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

---

## 21. Non-authorization boundaries

```
AI_PREPARES_PACKET:                    YES
AI_MAKES_DECISION:                     NO
AI_DECISION_AUTHORITY:                 NONE
PROJECT_OWNER_DECISION_REQUIRED:       YES
PROJECT_OWNER_DECISION_RECORDED:       NO

ACTUAL_APPROVER_SELECTION:             NOT_PERFORMED_BY_THIS_PACKET
ITEM6_APPROVAL:                        NOT_PERFORMED_BY_THIS_PACKET
ITEM6_RESOLUTION:                      NOT_PERFORMED_BY_THIS_PACKET
REAL_STAFF_ROSTER:                     NOT_CREATED
STAFF_IDENTITY_SELECTION:              UNRESOLVED
EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:   NOT_AUTHORIZED
PRODUCTION_CUTOVER:                    NOT_AUTHORIZED
WRITER_SWITCH:                         NONE
ACCOUNT_LIFECYCLE_M8:                  LEGACY_AUTHORITY
targetProvisioned:                     false
EXTERNAL_CERTIFIED:                    NO / DEFERRED
TARGET_AUTHORITY:                      NOT_AUTHORIZED
LEGACY_READ_ONLY:                      NOT_AUTHORIZED
LEGACY_RETIRED:                        NOT_AUTHORIZED

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

---

## 22. Source provenance

| Artifact | Role |
|---|---|
| `docs/architecture/DEFERRED_EXTERNAL_GATES.md` §4.1 categories B/J, §5 row 6 | Canonical requirement text (no self-enrollment, named approval authority, defined revocation, smallest practical cohort) |
| `docs/observability/STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` `EV-B`, `EV-J` entries | `EV-B`/`EV-J` prerequisite text, verbatim |
| `docs/observability/STAGE6_POLICY_ITEM6_PROJECT_OWNER_DECISION_PACKET.md` (`aeb2791`) | Governance-model decision surface — source of Option A's cardinality description (§9 above) |
| `docs/observability/STAGE6_POLICY_ITEM6_PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORD.md` | Governance-model decision record; source of the "does not automatically make `PROJECT_OWNER` the operational approver" statement (§6 above) and the corrected resolution semantics (§§12–13 above) |
| `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` | `PROJECT_OWNER` policy-authority model — distinguished from, not conflated with, operational-approver replacement (§8 above) |
| `docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6, §7 | Current Item 6 dossier state; staff-identity-mechanism track separation |
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §2, §8 | Canonical identity key (`JWT_SUB_UUID`) applies to cohort-member resolution, not to making this policy selection (§4 above) |
| `docs/observability/STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md` §5.2, §19 | Item 4's cohort-size × frequency formula (§14 above) |

`docs/architecture/DEFERRED_EXTERNAL_GATES.md` is **not** modified by this
packet, for the same reason established in the Item 5 and Item 6
governance-model lineage: its §5 register has no per-row mutable
decision-result cell, and no source this round required persisting anything
there.
