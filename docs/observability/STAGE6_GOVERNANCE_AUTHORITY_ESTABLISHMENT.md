# Stage 6 Governance Approval Authority — Establishment Record (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **ESTABLISHED / GOVERNANCE AUTHORITY RECORD — AUTHORITATIVE FOR AUTHORITY-IDENTITY ONLY** |
| **DECISION_TYPE** | **GOVERNANCE_AUTHORITY_ESTABLISHMENT** |
| **DECISION AUTHORITY FOR THIS RECORD** | The project owner, given directly and explicitly as an owner-level governance instruction, not inferred, proposed, or self-selected by any implementer |
| **SOURCE LINEAGE HEAD (parent)** | `8b84d29e68905de9e2e7810c6139072ba3b09a60` |
| **ACCEPTED DOSSIER HEAD** | `85a98e6759f38779daa80fb5ba8123b4a906358c` |
| **EFFECTIVE FROM** | The commit that introduces this record (see §14 GOVERNANCE / §22 COMMIT of the accompanying report) |

**What this record IS authoritative for:** exactly one fact — **who holds
approval authority over Stage-6 policy decisions and associated governance
approvals**, and the model governing how that authority is held and
transferred.

**What this record is NOT authoritative for, and does not do:**

- It does not approve, resolve, or certify any of the 8 Policy Decision
  Register items.
- It does not select any numeric threshold, duration, mechanism, staff
  cohort, or identity source.
- It does not authorize external evidence collection, a real Stage-6
  staff canary, production cutover, rollback, or any writer-authority
  transfer.
- It does not amend, reinterpret, or bypass `PLATFORM_ARCHITECTURE.md`
  (the sole canonical architecture document, per `docs/architecture/README.md`)
  or any of its closed architectural decisions.
- It does not amend `MIGRATION_ROADMAP.md`'s migration-runbook framework
  (§M34–§M38) — the decisions those sections reserve as open remain open;
  this record only identifies who would make them.
- It does not advance Account Lifecycle M8 beyond `LEGACY_AUTHORITY`.
- It does not itself change the readiness state of any of the 8 Policy
  Decision Register items (§13 below).

---

## 1. Explicit owner decision (reproduced, not interpreted)

The project owner has explicitly decided the following governance model for
Stage-6 policy-decision approval authority. This section reproduces that
decision; it does not add to, narrow, or broaden it.

```
AUTHORITY_MODEL:                                   EXCLUSIVE_ROLE_BASED_AUTHORITY
SOLE_APPROVAL_ROLE:                                PROJECT_OWNER
CURRENT_ROLE_HOLDER:                               CURRENT_PROJECT_OWNER
CO_APPROVAL:                                       NONE
DEFAULT_DELEGATION:                                NOT_ALLOWED
TRANSFERABLE_ON_OWNERSHIP_TRANSFER:                YES
OLD_OWNER_AUTHORITY_AFTER_TRANSFER:                NONE
```

**Stated intent, reproduced verbatim in substance:** exactly one Project
Owner holds final approval authority; no other person or role can
independently approve Stage-6 policy decisions; authority is bound to the
Project Owner **role**, not to a permanent personal identity; if ownership
of the project is formally transferred or sold, the Project Owner role may
transfer to the new owner; at the effective transfer point, the old
owner's approval authority ends; no dual authority exists before/after
transfer unless a future explicit governance amendment changes this model.

---

## 2. Canonical formal model

```
DECISION_TYPE:                                       GOVERNANCE_AUTHORITY_ESTABLISHMENT
AUTHORITY_MODEL:                                     EXCLUSIVE_ROLE_BASED_AUTHORITY
APPROVAL_ROLE:                                       PROJECT_OWNER
APPROVAL_AUTHORITY_SCOPE:                            STAGE6_POLICY_DECISIONS_AND_ASSOCIATED_GOVERNANCE_APPROVALS
SOLE_APPROVAL_AUTHORITY:                             YES
MULTI_PERSON_APPROVAL:                               NO
CO_APPROVER:                                         NONE
DEFAULT_DELEGATION:                                  NOT_ALLOWED
TEMPORARY_DELEGATION:                                NOT_ALLOWED_BY_DEFAULT
CURRENT_ROLE_HOLDER:                                 CURRENT_PROJECT_OWNER
ROLE_TRANSFERABLE:                                   YES
TRANSFER_TRIGGER:                                    EXPLICIT_OWNERSHIP_TRANSFER
TRANSFER_EFFECT:                                     NEW_PROJECT_OWNER_BECOMES_ROLE_HOLDER
PREVIOUS_OWNER_AUTHORITY_AFTER_EFFECTIVE_TRANSFER:   NONE
DUAL_AUTHORITY_DURING_TRANSFER:                      NO
TRANSFER_MUST_BE_RECORDED:                           YES
PERSONAL_NAME_AS_CANONICAL_AUTHORITY:                NO
PERSON_BOUND_AUTHORITY:                              NO
ROLE_BOUND_AUTHORITY:                                YES
```

**The canonical authority is the ROLE ("Project Owner"), not a hardcoded
personal name.** No individual's name, email, or personal identifier is
recorded anywhere in this document as *the* canonical authority — doing so
would contradict `ROLE_BOUND_AUTHORITY: YES` / `PERSON_BOUND_AUTHORITY: NO`
above. `CURRENT_ROLE_HOLDER: CURRENT_PROJECT_OWNER` is itself a role
reference ("whoever currently holds the Project Owner role"), not a name.

---

## 3. Role-based authority, not personal-name-based

The distinction this establishes, and why it matters for a project that may
change hands:

- The **role** ("Project Owner") is the permanent, canonical unit of
  authority.
- The **holder** of that role can change over time (via an explicit
  ownership transfer, §8–§11) without requiring any change to this
  document's model, scope, or the Policy Decision Register's own
  structure.
- No approval, evidence review, or governance act recorded anywhere in
  this Stage-6 preparation lineage may cite a personal name as the source
  of its authority — only the role.

---

## 4. Exclusivity

`SOLE_APPROVAL_AUTHORITY: YES`. Exactly one role — Project Owner — may
approve a Stage-6 policy decision within this scope.

- `MULTI_PERSON_APPROVAL: NO` — no two-person rule, no committee vote, and
  no quorum mechanism exists or is created by this record.
- `CO_APPROVER: NONE` — no second role, title, or individual has
  concurrent, joint, or override approval authority within this scope.
- This exclusivity applies **only within `APPROVAL_AUTHORITY_SCOPE`**
  (§12) — it says nothing about authority over any other part of the
  repository, project, or organization, which this record does not
  address.

---

## 5. Delegation model

```
DEFAULT_DELEGATION:      NOT_ALLOWED
TEMPORARY_DELEGATION:    NOT_ALLOWED_BY_DEFAULT
```

The Project Owner role holder may not, by default, delegate Stage-6
approval authority to another person, role, or committee — permanently or
temporarily. No delegation mechanism, override, or emergency-proxy
provision is created by this record. Any future delegation capability
would itself require a separate, explicit governance amendment to this
model (§15) — it is not implied, assumed, or pre-authorized here.

---

## 6. Ownership transfer model

`ROLE_TRANSFERABLE: YES`, triggered **only** by `EXPLICIT_OWNERSHIP_TRANSFER`
— i.e., a real, formal transfer of ownership of the project/repository
(e.g., a sale), never an informal handoff, a delegation, a vacation
coverage arrangement, or an implicit assumption.

**No ownership transfer is occurring now.** This section defines the
*model* a future transfer would need to satisfy — it does not fabricate,
schedule, or imply any current or planned transfer event.

A future ownership transfer record, when and if one ever occurs, must
contain at minimum:

```
transfer_decision:                  (explicit — not inferred from other events)
effective_timestamp_or_event:       (the precise point authority moves)
outgoing_project_owner:             (role reference, or the identity stepping down, at the transferor's discretion)
incoming_project_owner:             (role reference, or the identity stepping up)
project_repository_scope:           (confirms this transfer covers this repository / project)
acknowledgement_of_authority_transfer: (an explicit statement both sides recognize the transfer)
outgoing_authority_termination_statement: "outgoing Project Owner authority terminates AT the effective transfer point — not before, not after"
incoming_authority_commencement_statement: "incoming Project Owner authority begins AT the effective transfer point — not before, not after"
overlap_statement: "no overlap between outgoing and incoming authority unless a future explicit governance amendment permits it"
```

**No field above is populated with a real value by this document.** This
is the template shape a real, future transfer record must satisfy — not a
transfer itself.

---

## 7. Transfer effective-point semantics

The transfer of authority is a **single, instantaneous point**, not a
window or a gradual handoff:

```
DUAL_AUTHORITY_DURING_TRANSFER: NO
```

At every instant, either the outgoing Project Owner or the incoming
Project Owner holds Stage-6 approval authority — never both, never
neither (once the role itself has ever been assigned to a holder), and
never a shared/joint state. This mirrors, by direct organizational
analogy, the same "one authoritative writer at a time" invariant the
canonical migration model (`MIGRATION_ROADMAP.md` §M35/§M36) already
requires for the *technical* writer-authority question — applied here to
the *governance* approval-authority question instead. The two are
independent invariants about different subject matter; this record does
not conflate them, and establishing this governance-authority model does
not itself satisfy, substitute for, or advance the technical writer-fencing
requirement (§17).

---

## 8. Previous owner termination

```
OUTGOING_OWNER_AUTHORITY_AFTER_TRANSFER: NONE
PREVIOUS_OWNER_AUTHORITY_AFTER_EFFECTIVE_TRANSFER: NONE
```

At the effective point of a future recorded ownership transfer, the
outgoing Project Owner's Stage-6 approval authority ends completely and
immediately. No residual, honorary, advisory-with-veto, or grace-period
authority survives the transfer under this model. Any continuation of
influence by a former owner would itself require a new, separate,
explicit governance amendment (§15) — it is not a default or implied
outcome of this model.

---

## 9. New owner succession

```
TRANSFER_EFFECT: NEW_PROJECT_OWNER_BECOMES_ROLE_HOLDER
INCOMING_OWNER_AUTHORITY_AT_EFFECTIVE_TRANSFER: ACTIVE
```

At the same effective point, the incoming Project Owner immediately and
fully assumes Stage-6 approval authority — the full scope defined in §12,
no partial or probationary authority, and no requirement to re-derive or
re-ratify this governance model itself (the model persists across a
holder change; only the holder changes).

```
TRANSFER_MUST_BE_RECORDED: YES
```

A future transfer is not effective, for the purposes of this governance
model, until it is recorded per the template in §6 — an unrecorded,
informal, or merely verbal ownership change does not by itself move
Stage-6 approval authority under this model.

---

## 10. Authority scope

```
APPROVAL_AUTHORITY_SCOPE: STAGE6_POLICY_DECISIONS_AND_ASSOCIATED_GOVERNANCE_APPROVALS
```

Concretely, this scope covers:

- Approval of any of the 8 Policy Decision Register items
  (`DEFERRED_EXTERNAL_GATES.md` §5) — clean-window duration, maximum
  rejection threshold, maximum failure threshold, minimum meaningful
  volume, the backlog/lag threshold determination (including a possible
  future formal `NOT_APPLICABLE` finding), approved staff cohort selection,
  the legacy staff-account writer-fencing mechanism, and the rollback
  decision/observation window.
- Associated governance approvals directly gating those decisions — e.g.,
  approving a staff-identity mechanism selection once one is proposed, or
  approving a specific evidence package as sufficient, where canonical
  governance requires an approval act.

This scope does **not** extend to architecture decisions
(`PLATFORM_ARCHITECTURE.md` remains closed and sole-canonical per
`docs/architecture/README.md`), to migration-roadmap content
(`MIGRATION_ROADMAP.md`), or to any repository area outside Stage-6 policy
governance.

---

## 11. Authority limitations (explicit, non-negotiable under this model)

**The Project Owner role can approve governance decisions within scope. It
cannot make missing prerequisites disappear.** Specifically, holding this
authority does **not** permit the role holder to:

- Bypass any canonical architecture rule in `PLATFORM_ARCHITECTURE.md`.
- Waive an `EXTERNAL_CERTIFIED` requirement — certification remains "a
  SEPARATE governance/audit act, outside this runbook — never the
  evidence collector" per `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` §5's own
  already-canonical framing, unchanged by this record.
- Waive an evidence requirement — a Policy Item whose readiness is
  `NEEDS_EXTERNAL_EVIDENCE` still needs that evidence; establishing who
  may approve does not supply the evidence itself.
- Waive a security constraint of any kind.
- Reorder or skip the M8 migration state-machine sequencing
  (`LEGACY_AUTHORITY → TARGET_BOOTSTRAPPING → BACKFILLING → SHADOWING →
  READY_FOR_CUTOVER → TARGET_AUTHORITY → STABILIZING → LEGACY_READ_ONLY →
  LEGACY_RETIRED`).
- Waive the writer-fencing requirement (§M35) or select a mechanism by
  fiat without the underlying technical/legal-side facts §M35 and the
  accepted writer-fencing preparation (`STAGE6_WRITER_FENCING_MECHANISM_PREPARATION.md`)
  require.
- Waive any external/provider constraint (hosted infrastructure,
  credentials, real staff-identity source correctness, etc.).

**In short: this record establishes WHO may say yes. It does not change
WHAT must be true before yes is a correct answer.**

---

## 12. Canonical / governance mutations made by this round

**Smallest correct mutation set, determined fresh this round:**

1. **This new record** (`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`) —
   the formal authority-establishment record itself.
2. **`docs/architecture/DEFERRED_EXTERNAL_GATES.md` §5** — the Policy
   Decision Register's own "Canonical Approval Owner" column (all 8 rows)
   and its explanatory preamble are updated from
   `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` to reference the now-established
   `PROJECT_OWNER` role and this record. This is the **only** canonical or
   canonical-companion document touched, and the edit is scoped strictly
   to the "Canonical Approval Owner" field and its own explanatory
   sentence — no other column, no decision content, no evidence-input
   text, and no numeric value in that register is touched.

**Why `DEFERRED_EXTERNAL_GATES.md` and not `PLATFORM_ARCHITECTURE.md` or
`MIGRATION_ROADMAP.md`:** per `docs/architecture/README.md`, there is
exactly one canonical architecture document
(`PLATFORM_ARCHITECTURE.md`), and its "core conceptual architecture is
CLOSED." Who holds Stage-6 policy-decision approval authority is not an
architectural fact and is not opened by this record — it is a
project-governance fact, and `DEFERRED_EXTERNAL_GATES.md` §5 is the
document that already, explicitly, by its own design, carries a
"Canonical Approval Owner" field for exactly this purpose (previously
populated with the placeholder `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`
precisely because "Neither `MIGRATION_ROADMAP.md` nor
`PLATFORM_ARCHITECTURE.md` names an explicit canonical approval authority").
This round supplies that missing fact via the explicit owner decision
this record reproduces — it does not touch architecture or migration
content.

**Documents deliberately NOT touched this round**, consistent with
"smallest correct mutation set" and "do not edit unrelated documents":

- `STAGE6_POLICY_APPROVAL_DOSSIERS.md` — still states
  `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` in its own header and §10 table
  after this round. This is a **known, disclosed state mismatch** (§16)
  in a document that is itself explicitly `NON-CANONICAL`
  ("This document is NOT canonical," its own words) — its content carries
  no authoritative weight regardless. Reconciling it is left to a future,
  separate, dedicated task, mirroring the exact precedent already set for
  Policy Item 5 (`STAGE6_DOSSIER_READINESS_REASSESSMENT.md` recommended a
  change; a separate, dedicated commit, `85a98e6`, later applied it).
- `STAGE6_LOCAL_DECISION_EVIDENCE.md`, `STAGE6_DOSSIER_READINESS_REASSESSMENT.md`,
  `STAGE6_APPROVAL_AUTHORITY_PREPARATION.md`,
  `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`,
  `STAGE6_CONSOLIDATED_POLICY_DOSSIER_READINESS_SYNTHESIS.md` — all
  non-canonical, historical/preparation-only artifacts; none makes a
  claim this authority establishment invalidates, so none requires
  editing.

---

## 13. Policy state preservation

**This authority establishment does NOT mark any Policy Item `APPROVED`,
`RESOLVED`, or `CERTIFIED`. No numeric policy value is chosen anywhere in
this record.**

```
POLICIES_APPROVED: 0 / 8
POLICIES_RESOLVED: 0 / 8
```

unchanged, and remain so until separate, future, dedicated policy-decision
acts occur — each such act itself requiring both this now-established
authority **and** the specific evidence/prerequisites that policy item's
own accepted preparation document (already produced in this Stage-6
lineage) identifies as still missing.

---

## 14. Item 6 readiness handling

**Policy Item 6's readiness is NOT changed by this round.**

```
Policy Item 6 readiness: NEEDS_APPROVAL_AUTHORITY (unchanged)
```

**Why it is not automatically transitioned:** the accepted
`STAGE6_APPROVAL_AUTHORITY_PREPARATION.md`'s own decision-gap matrix
(re-read fresh this round) records Item 6's "Next prerequisite" as
"Organizational governance-model decision + roster" — **not** "an
approval authority existing." Establishing *who* may approve a staff-cohort
governance model does not itself supply *which* governance model (a
server-side allow-list vs. a provider-backed directory vs. an external-IdP
integration vs. an equivalent mechanism — the four categories the accepted
staff-identity preparation already compared, none selected) or a real
roster. Both remain outstanding regardless of who may eventually approve
one.

```
ITEM6_READINESS_REASSESSMENT_REQUIRED: YES
```

A **separate, dedicated, future reassessment task** — not this
authority-establishment round — should determine whether
`NEEDS_APPROVAL_AUTHORITY` (a label that literally names the now-resolved
gap) remains the most accurate readiness state for Item 6, or whether a
different label (e.g., one naming the *remaining* organizational-decision
gap specifically) would be more accurate now that authority exists. This
record does not self-apply that determination, consistent with the
explicit instruction governing this round and with the same two-step
precedent already established for Policy Item 5's own readiness history
(a reassessment document recommended a change; a separate, dedicated
document applied it).

---

## 15. Future governance amendment

Any change to the model recorded in §1–§11 — introducing delegation,
co-approval, a different role structure, or different transfer semantics
— requires a new, equally explicit owner governance decision and a new,
equally formal record. This document does not pre-authorize any such
amendment, and no such amendment is made here.

---

## 16. Known disclosed state mismatch (for audit, not for silent correction)

Per §12, `STAGE6_POLICY_APPROVAL_DOSSIERS.md` (non-canonical) still reads
`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED` in its own header (line 10) and
§10 table after this round, while the canonical companion
(`DEFERRED_EXTERNAL_GATES.md` §5) now reads the established `PROJECT_OWNER`
role. This mismatch is **known and disclosed**, not silently left stale —
it is recorded here explicitly for a future auditor's benefit, and its
resolution is deliberately deferred to a separate, dedicated task,
consistent with this round's "smallest correct mutation set" instruction
and the Item-5 two-step precedent.

---

## 17. Writer-fencing / M8 / production boundary (unchanged by this record)

```
POLICY7_MECHANISM_SELECTION:            UNRESOLVED
EV_H_COLLECTION:                        NOT_AUTHORIZED
WRITER_SWITCH:                          NONE
STAFF_IDENTITY_SELECTION:               UNRESOLVED
REAL_STAFF_ROSTER:                      NOT_CREATED
EXTERNAL_EVIDENCE_COLLECTION:           NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:    NOT_AUTHORIZED
PRODUCTION_CUTOVER:                     NOT_AUTHORIZED
ACCOUNT_LIFECYCLE_M8:                   LEGACY_AUTHORITY
targetProvisioned:                      false
EXTERNAL_CERTIFIED:                     NO / DEFERRED
TARGET_AUTHORITY:                       NOT_AUTHORIZED
LEGACY_READ_ONLY:                       NOT_AUTHORIZED
LEGACY_RETIRED:                         NOT_AUTHORIZED
```

Establishing who may approve Stage-6 governance decisions has no effect on
any of the above — each remains gated by its own, separate, unresolved
technical or evidentiary prerequisite (§11).

---

## 18. Canonical Low ledger (unchanged)

**OPEN:**

- `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING` — Low
- `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING` — Low
- `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS` — Low

**CLOSED:**

- `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
- `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

No finding is closed, reopened, renamed, reclassified, or added by this
record. No non-ledger observation is promoted.

---

## 19. What this establishment does not mean

Explicitly, this record does NOT mean:

- 8/8 policies approved or resolved.
- External evidence collected or its collection authorized.
- A staff roster created or a staff-identity mechanism selected.
- A writer-fencing mechanism (§M35) selected.
- A real Stage-6 staff canary authorized.
- Production cutover, rollback, or authority transfer authorized.
- `EXTERNAL_CERTIFIED`.
- `TARGET_AUTHORITY` granted.
- Account Lifecycle M8 advanced beyond `LEGACY_AUTHORITY`.
- Any ownership transfer occurring now.

---

## 20. Verdict

```
READY_FOR_STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT_AUDIT
```
