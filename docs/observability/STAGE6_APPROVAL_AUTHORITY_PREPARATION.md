# Wave 2 — Stage 6 Local Policy Approval Authority Establishment Preparation (`W2-EXT-STAGE6-CANARY`)

| Field | Value |
|---|---|
| **STATUS** | **DRAFT / LOCAL GOVERNANCE PREPARATION / NON-CANONICAL** |
| **AUTHORITY** | **NONE** |
| **APPROVAL AUTHORITY ESTABLISHED** | **NO** |
| **APPROVAL OWNER** | **`APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`** |
| **POLICIES APPROVED** | **0 / 8** |
| **POLICIES RESOLVED** | **0 / 8** |
| **EXTERNAL EVIDENCE COLLECTION** | **NOT AUTHORIZED** |
| **REAL STAGE-6 STAFF CANARY** | **NOT AUTHORIZED** |
| **SOURCE DOSSIER HEAD** | `85a98e6759f38779daa80fb5ba8123b4a906358c` (`docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md`) |

**This document is NOT canonical** and does not enter the
`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md` precedence chain (`docs/architecture/README.md`).

**This document does not edit, and its conclusions do not apply to,**
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, `STAGE6_POLICY_DECISION_PROPOSALS.md`,
`STAGE6_LOCAL_DECISION_EVIDENCE.md`, `STAGE6_DOSSIER_READINESS_REASSESSMENT.md`,
or any canonical architecture document. It does not change any Policy Item's
readiness, decision state, or approval fields.

---

## 0. Purpose

Answer only: *"What local governance structure, evidence package,
segregation-of-duties rules, decision record, and future explicit governance
act would be required before `APPROVAL_AUTHORITY_ESTABLISHED` could
legitimately become true?"*

This document does **not** make `APPROVAL_AUTHORITY_ESTABLISHED` true. It
prepares the local, free, non-external groundwork so that a later, separate,
explicit, authorized governance act could establish it — the same relation
`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` has to real evidence collection: a
preparation package, not the act itself.

**Allowed verbs used throughout:** DRAFT, PROPOSE, ANALYZE, PREPARE,
DOCUMENT, COMPARE, PACKAGE_FOR_APPROVAL. **Forbidden verbs, never used to
mean an actual outcome below:** APPROVE, RESOLVE, CERTIFY, AUTHORIZE,
FINALIZE, ESTABLISH ACTUAL AUTHORITY.

---

## 1. Canonical authority gap

Fresh, this-round determination against the canonical precedence chain
(`PLATFORM_ARCHITECTURE.md` → `MIGRATION_ROADMAP.md` →
`DEFERRED_EXTERNAL_GATES.md`) plus `AGENTS.md` / `CLAUDE.md`:

| Question | Answer | Evidence |
|---|---|---|
| Does any canonical document name an approval owner for Stage-6 Policy Items 1–8? | **NO** | `DEFERRED_EXTERNAL_GATES.md` §5's own text: *"Neither `MIGRATION_ROADMAP.md` nor `PLATFORM_ARCHITECTURE.md` names an explicit canonical approval authority for any of the 8 decisions below."* Each row's `Canonical Approval Owner` column reads `APPROVAL_OWNER_NOT_CANONICALLY_DEFINED`. |
| Does any canonical document define an approval committee? | **NO** | No committee, board, or named governance body appears anywhere in the precedence chain for migration-runbook policy decisions. The `§M41` Risk Register's `Owner` column names roles (`Migration lead`, `Account Lifecycle owner`, `Security owner`, `Learning owner`, `Preparation owner`) but §5 explicitly frames this as **risk-ownership vocabulary**, not decision-approval authority, and offers it only as a `Suggested coordination role (INFERRED / PROPOSED — NOT CANONICAL AUTHORITY)`. |
| Does any canonical document assign Policy Items 1–8 to a specific role? | **NO**, only by explicitly-labeled analogy | The `Suggested coordination role` column assigns `Migration lead` (items 1,2,3,4,5,7,8, by analogy to §M41 risk classes) and `Account Lifecycle owner` jointly with `Security owner` (item 6, by analogy to §SEC22 separation of duties) — every one of these is tagged `INFERRED / PROPOSED — NOT CANONICAL AUTHORITY` in the source document itself. This document does not upgrade that tag. |
| Does any canonical document grant authority to the repository author? | **NO** | No canonical document mentions git authorship, commit authorship, or document authorship as a source of decision-approval authority anywhere in the Stage-6 governance chain. |
| Does any canonical document grant authority to the evidence collector? | **NO** | The runbook (`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`) and the dossiers both structurally separate "who collects/operates evidence" from "who approves" — e.g. every `EV-*` entry's `Independent reviewer requirement` is a person **distinct from** whoever ran the drill; the Master Approval Packet template (dossiers §11) keeps `Approval actor` and `Independent reviewer` as two separate blank fields, neither of which is the evidence collector by definition. |
| Does any canonical document grant authority to the independent reviewer? | **NO** | The independent reviewer's canonical function (per every `EV-*` entry and the dossiers' own `INDEPENDENT REVIEW QUESTIONS` fields) is to **verify** a drill or a proposed determination was not treated as success on an ambiguous result — a check-and-balance role, never itself the decision-approval authority. Conflating the two would defeat the purpose of having both. |

**Result — confirmed, not inferred:**

```
APPROVAL_OWNER_NOT_CANONICALLY_DEFINED
```

**This document does not infer authority from:** git authorship, repository
ownership, developer identity, test ownership, document authorship, or cloud
account ownership — none of these appears anywhere below as a basis for any
authority claim.

---

## 2. Segregation of duties (SoD)

### `SOD_CANONICAL_RULES` (directly supported by canonical/accepted sources)

| Rule | Source | Scope |
|---|---|---|
| Evidence collector ≠ independent reviewer, where independent review is required | Every `EV-A`…`EV-J` entry's `Independent reviewer requirement` field (`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`); the dossiers' `INDEPENDENT REVIEW QUESTIONS` fields; `DEFERRED_EXTERNAL_GATES.md` §4.1 category H ("an INDEPENDENT verification of the fence... an ambiguous result is not treated as success") | Applies to every evidence-collection and mechanism-verification step, not only Policy Item 6. |
| No self-enrollment into the staff cohort; an approver who is also a prospective cohort member may not approve their own inclusion | `DEFERRED_EXTERNAL_GATES.md` §4.1 category B ("No client self-enrollment... §SEC22 capability-scoped authorization — no implicit inference"); Policy Item 6's own `REJECTION CONDITIONS` in the dossiers ("An approver who is also a prospective cohort member approving themselves") | Scoped specifically to Policy Item 6 (staff-cohort approval), not generalized to Items 1–5,7,8. |
| Capability-scoped authorization; no universal "god" privileged role; separation of duties for privileged/administrative actions | `PLATFORM_ARCHITECTURE.md` §SEC22 ("Content authors cannot approve or publish their own content revisions"; "Support agents cannot grant administrative privileges or modify security policies"; "Operational engineers cannot view unmasked learner educational content without an audited support authorization") | A **general, platform-wide** principle about content/operations privilege, not written for migration-policy decisions specifically. Cited here only as existing platform-wide precedent for self-review prohibition — not transplanted as a Stage-6-specific rule below. |
| Audited privileged migration actions require a durable, redacted audit trail | `MIGRATION_ROADMAP.md` §M39 ("Audited privileged migration actions... local transactional intent → central audit store") | Names the *class* of privileged migration actions requiring audit (backfill control, cutover, rollback, writer fence, credential grant/revoke, reconciliation override, data correction, legacy retirement) — it does **not** name "approve a Stage-6 Policy Decision Register item" as one of these actions, so it is cited as supporting context for an audit-trail requirement, not as a direct SoD rule for policy approval. |

### `SOD_PROPOSED_ADDITIONAL_OPTIONS` (NON-CANONICAL — offered for future consideration only, not selected)

These are **not** established by any canonical source and are explicitly
flagged as proposals a future governance act could adopt, modify, or reject:

- *Policy proposer ≠ policy approver* for all 8 items — by analogy to
  §SEC22's content-author rule and Item 6's self-approval bar, but **not**
  itself canonically stated for migration-policy decisions. **Not adopted
  here.**
- *Decision approver ≠ independent reviewer* as a universal rule across all
  8 items (today canonically required only where an `EV-*` package or a
  fencing/mechanism verification is involved) — a candidate generalization,
  not a canonical requirement.
- *Approval authority for external-evidence-collection sign-off ≠ approval
  authority for the underlying Policy Decision value* — a candidate
  refinement distinguishing "who may authorize spending/collecting `EV-*`
  evidence" from "who may approve the resulting policy value," which no
  canonical source currently distinguishes explicitly.

This document does **not** rank, select, or adopt any option in this
category. A future explicit governance act (§11 below) would need to decide
whether any of these apply.

---

## 3. Approval authority structural options (comparison only — none selected)

| | A. Single designated approver | B. Two-person approval rule | C. Small approval committee | D. Context-specific approval owner per Policy Item | E. Equivalent governance model supported by canonical constraints |
|---|---|---|---|---|---|
| **Structural description** | One named individual holds sign-off authority across all 8 items | Two named individuals must both sign off; neither may approve alone | A small standing group (e.g. 3–5 people) decides by a defined quorum/vote rule | Each of the 8 items (or logical groups, e.g. 1/2/3/4/8 vs. 6/7) has its own designated approver, matching the `§M41`-style ownership-by-domain pattern already used for risk | Any mechanism whose net effect independently satisfies the canonical rejection conditions (no self-approval; independently verifiable; auditable) without matching A–D exactly |
| **Advantages** | Fast; unambiguous accountability | Structurally forecloses the self-approval rejection condition (Item 6) without a committee's overhead | Broadest legitimacy; diffuses single-point risk | Matches domain expertise to each decision (e.g. a security-minded owner for Item 6/7, an SRE-minded owner for Items 1–4,8) | Whatever the specific proposal's own advantages are — open by definition |
| **Risks** | Concentrates risk; if the approver is also a prospective staff-cohort member, directly triggers Item 6's barred self-approval scenario | Coordination overhead even for a small, infrequent decision set | Slowest; may be disproportionate for "the smallest practical initial cohort" (Item 6's own canonical framing) | Risk of inconsistent judgment across items that share an evidence base (Items 1↔8, 1↔4) if different people decide them without coordination | Depends entirely on the specific proposal |
| **Auditability** | Simple audit trail (one actor, one timestamp per decision) | Two actors + two timestamps per decision; still simple to trace | Requires recording the full committee's participation and vote/quorum outcome | Requires tracking which owner decided which item, plus cross-item coordination records where items share evidence | Depends on the specific proposal's own recordkeeping |
| **Independence characteristics** | None inherent — a single approver could be the same person proposing the value unless a separate SoD rule is layered on | Structural — two independent people are required by construction | Structural and broadest — a committee inherently distributes independence | Domain-based, not headcount-based — independence depends on whether the assigned owner is also a stakeholder in that specific item | Depends on the specific proposal |
| **Operational complexity** | Lowest | Low–moderate | Highest | Moderate — requires maintaining an item→owner map and handling shared-evidence items (1↔8, 1↔4, 6→4) coherently | Depends |
| **Suitability for Policy Item 6** | Weak on its own — the canonical rejection condition (no self-approval) is not structurally guaranteed by a single approver | Strong — the proposal pack's own structural observation (`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6, MEDIUM confidence, non-canonical) is that two-person rule "more directly forecloses" self-approval than a single approver | Strong, though possibly disproportionate for "the smallest practical initial cohort" per Item 6's own canonical framing | Plausible if the assigned owner(s) are structurally barred from cohort membership themselves | Depends |
| **Suitability for Items 1–5,7,8** | Adequate — these items do not carry Item 6's specific self-enrollment rejection condition, though a general good-governance concern about proposer/approver separation still applies (as a `SOD_PROPOSED_ADDITIONAL_OPTIONS` item, not canonical) | Adequate, if the organization wants uniform SoD across all 8 items rather than only Item 6 | Adequate, though heavier than these items' rejection conditions strictly require | Plausible given Items 1↔4↔8 share evidence bases and Item 7 is described in the dossiers as "the single hardest open item" possibly warranting a security-literate owner | Depends |
| **Evidence required before it could be chosen** | Organizational preference; who the single approver would be | Organizational preference; who the two approvers would be and how disagreement is resolved | Organizational preference; committee membership, quorum rule, tie-breaking | Organizational preference; the full item→owner mapping, and a coordination rule for shared-evidence items | Whatever the specific proposal requires |
| **What local repository evidence cannot decide** | Who the approver is; whether one person is organizationally appropriate | Who the two approvers are; whether the org has two people available with the relevant standing | Committee membership; whether the org's structure supports a standing committee for this purpose | The full org chart / domain-ownership mapping; this repository has no HR/org-chart data | Same as any option — organizational identity and preference are never locally derivable |

**No option above is ranked as a final winner.** A structural observation
already exists in the accepted dossiers (Item 6, MEDIUM confidence,
explicitly non-canonical and unselected): the two-person rule (B) most
directly forecloses Item 6's specific self-approval rejection condition
compared to a single approver (A). This document repeats that existing,
already-non-canonical observation for completeness — it does not newly rank
B above C, D, or E, and does not extend the observation to Items 1–5,7,8,
where no canonical self-approval rejection condition exists.

---

## 4. Policy Item 1–8 authority mapping

| Item | Current readiness | What authority would eventually approve | Evidence that would be presented | Independent review required by existing sources? | Depends on another policy? | Can the authority *question* be prepared locally? | Can actual approval happen today? |
|---|---|---|---|---|---|---|---|
| 1 — Clean-window duration | `NEEDS_EXTERNAL_EVIDENCE` | The clean-window duration model (fixed / volume-based / hybrid) and its value | Local mechanism-level test evidence (green); real target-environment traffic; comparable Wave-0/1 windows | Yes — per the dossiers' `INDEPENDENT REVIEW QUESTIONS` field | Item 4 (explicit pairing); shares evidence with Item 8 | Yes — the authority *model* question (§3 above) is fully local | **NO** |
| 2 — Max rejection threshold | `NEEDS_EXTERNAL_EVIDENCE` | Flat vs. category-scoped model and the threshold value | The 10-token local rejection/stop taxonomy; real rejection-rate-at-volume data | Yes | Indirect only (cohort size shapes expected volume) | Yes | **NO** |
| 3 — Max failure threshold | `NEEDS_EXTERNAL_EVIDENCE` | Adoption of the §O39 method for this gate and the resulting numeric threshold | §O39 method confirmation; §O36 gap confirmation; real failure-rate-at-volume data | Yes | None canonical (shares evidence class with Item 2) | Yes | **NO** |
| 4 — Min meaningful volume | `NOT_READY` | The volume-floor model and its value | The symbolic volume model; `cohort_size` (from Item 6); real observed volume | Yes | **Item 6 (hard, canonical)** | Yes, for the model shape only — the value question cannot be prepared without Item 6 | **NO** |
| 5 — Backlog/lag threshold | `LOCAL_DRAFT_READY` | Whether to formally record `NOT_APPLICABLE` for the synchronous design (Path A), or a threshold if an async design is ever adopted (Path B) | `CURRENT_STAGE6_COMMAND_EXECUTION_MODEL: SYNCHRONOUS_ONLY` (source/dependency/schema-verified); the draft-supportable `NOT_APPLICABLE` rationale | Yes — per the dossiers' `INDEPENDENT REVIEW QUESTIONS` field, for whichever determination is eventually recorded | None canonical | Yes — see §8 below for the full decision-record template | **NO** |
| 6 — Cohort approval authority | `NEEDS_APPROVAL_AUTHORITY` | Which governance model (A/B/C/D/E, §3) to adopt, and the resulting authority itself | Technical-membership evidence (fail-closed, no self-enrollment, no persistent storage — all `LOCAL_EXISTING_VERIFIED`); the governance-model comparison (§3) | Yes — `EV-J`'s own independent-reviewer requirement | Upstream of Item 4 and of the staff-identity mechanism dossier | Yes — the governance-model *comparison* is local; the *choice* and the *roster* are not | **NO** |
| 7 — Legacy writer-fencing mechanism | `NEEDS_EXTERNAL_EVIDENCE` | Which §M35 mechanism fences the legacy path, scoped to the staff cohort | Target-side write-path/privilege evidence (live-tested); the 9-mechanism local-applicability table; the unresolved legacy-side fact | Yes — `EV-H`'s explicit independent-reviewer requirement | None canonical | Yes, for the comparison table; the legacy-side fact is unknowable locally | **NO** |
| 8 — Rollback window | `NEEDS_EXTERNAL_EVIDENCE` | The rollback decision window's model and value | §M36-grounded model, live-tested mechanism evidence (fallback routing, write preservation, no-auto-re-enable); real cutover-speed/divergence data | Yes | Shares evidence base with Item 1 (non-blocking) | Yes | **NO** |

**For all 8: CAN POLICY BE APPROVED TODAY? `NO`.**

---

## 5. Policy Item 5 special case

**Preserved exactly, unchanged by this document:**

```
CURRENT EXECUTION MODEL: SYNCHRONOUS_ONLY
FORMAL NOT_APPLICABLE DECISION: NOT MADE
POLICY5_APPROVED: NO
POLICY5_RESOLVED: NO
```

Item 5's accepted dossier readiness (`LOCAL_DRAFT_READY`) means the local
evidence package — including a locally draft-supportable rationale for a
possible future `NOT_APPLICABLE` determination — is ready for governance
consideration. It does not mean the determination has been made. This
section prepares **only** the shape of the decision record such a future,
separately authorized governance act would need to fill in — every value
below is a field name, not a value.

### `ITEM5_FUTURE_DETERMINATION_RECORD_TEMPLATE` (all values BLANK / NOT YET AVAILABLE)

| Field | Required content (when eventually made) | Current value |
|---|---|---|
| Decision identifier | A stable, unique identifier for this specific determination (e.g. a decision-register entry ID) | **NOT YET AVAILABLE** |
| Authority identity / authority basis | Who made the determination, and under what established authority (requires `APPROVAL_AUTHORITY_ESTABLISHED = true` first) | **NOT YET AVAILABLE** |
| Decision date | The date the determination was made | **NOT YET AVAILABLE** |
| Exact architecture fact relied upon | A precise citation of the source evidence (e.g. `Stage6AccountCommandService.execute()` synchronous call chain; the repository-wide async-construct search; `platform-account/pom.xml`'s dependency list; `AccountStandingRepository.applyTransition`'s single-transaction shape) | **NOT YET AVAILABLE** (the underlying evidence itself already exists in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §5 — this field would cite it, not restate it) |
| `SYNCHRONOUS_ONLY` confirmation | An explicit re-confirmation, as of the decision date, that the execution model is still `SYNCHRONOUS_ONLY` | **NOT YET AVAILABLE** |
| Invalidation / revalidation triggers | The same four concrete triggers already recorded in the dossiers' Item 5 `REVALIDATION TRIGGERS` field (an async/queue-consumer construct; a messaging dependency; `platform_work_queue` wired into a Stage-6 class; `applyTransition` becoming multi-step) | **NOT YET AVAILABLE as a decision-record field** (the triggers themselves are already documented in the dossier; this field would bind them to this specific determination) |
| Independent review field | Reviewer identity distinct from the authority who made the determination, and their result | **NOT YET AVAILABLE** |
| Rationale | The reasoning connecting the architecture fact to the `NOT_APPLICABLE` conclusion | **NOT YET AVAILABLE** as a *decision* rationale (a *draft*-level rationale already exists and is described as draft-supportable in the dossier — this field is the future formal version of it) |
| Scope | Explicit statement that the determination applies only while the synchronous design holds, and only to Stage-6's backlog/lag policy question — not a general architectural lock-in | **NOT YET AVAILABLE** |
| Explicit reopening conditions | A restated commitment that any of the invalidation triggers automatically reopens Item 5, regardless of this determination | **NOT YET AVAILABLE** |

**This document does not fill in any value above, does not mark Item 5
`NOT_APPLICABLE`, and does not change `POLICY5_APPROVED` or
`POLICY5_RESOLVED`.**

---

## 6. Policy Item 6 special case

Item 6 remains `NEEDS_APPROVAL_AUTHORITY`. This section keeps five distinct
concerns separate, per instruction — conflating them is exactly the error
this preparation round must avoid:

| Concern | What it is | Status after this document |
|---|---|---|
| **A. Who/what governance body is authorized to approve the cohort model** | The Policy Item 6 decision itself (single approver / two-person / committee / other, §3) | Still `NEEDS_APPROVAL_AUTHORITY` — no governance body is named, selected, or implied here |
| **B. Technical `StaffCohortPort` enforcement** | The existing, already-implemented, provider-neutral interface (fail-closed, no self-enrollment path, no persistent storage) certified in `STAGE6_LOCAL_DECISION_EVIDENCE.md` §6 | Unchanged — `LOCAL_EXISTING_VERIFIED`, not re-analyzed here |
| **C. Actual real staff roster** | The organizational list of who is actually in the staff cohort | **Not addressed.** No name, email, UUID, or roster entry appears anywhere in this document |
| **D. Staff identity mechanism** | *How* the system technically checks membership (allow-list / provider-backed / external IdP) | See §7 below — `STAFF_IDENTITY_SELECTION: UNRESOLVED`, unchanged |
| **E. Self-enrollment prohibition** | The canonical rejection condition: no approver who is also a prospective member may approve themselves | Preserved unchanged (§2 `SOD_CANONICAL_RULES` above) |

**No real staff names, no roster, and no approver identity appear anywhere
in this document.**

---

## 7. Staff identity separation

Preserved exactly:

```
STAFF_IDENTITY_SELECTION: UNRESOLVED
```

Policy Item 6 (cohort selection / approval authority) and
`STAFF_IDENTITY_MECHANISM` (the non-policy supporting technical question of
*how* membership is checked — allow-list / provider-backed directory /
external IdP, per `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §7) remain distinct,
exactly as the accepted dossiers already separate them. This document does
not select, prefer, or rank any of the three technical categories — the
existing dossier's own local-complexity observation (the allow-list category
requires no new trust decision; the other two do) is repeated nowhere here
as a new preference, since this round's scope is approval-authority
preparation, not staff-identity-mechanism selection.

---

## 8. Policy Item 7 separation

Preserved exactly:

```
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H_ENVIRONMENT_MODEL: DEPENDS_ON_FENCING_MECHANISM
```

This document's Item 7 authority mapping (§4 above) describes **who would
eventually approve** a §M35 mechanism choice and **what evidence** that
approval would rest on — it does not choose, rank, or prefer any of the nine
§M35 mechanisms, and does not touch the unresolved legacy-side fact
(`EXTERNAL_FACT_REQUIRED` for every mechanism, per
`STAGE6_LOCAL_DECISION_EVIDENCE.md` §8) in any way.

---

## 9. Approval record schema (generic, NON-CANONICAL, reusable across all 8 items)

This schema is a **shape**, not a filled record. It may be adopted, modified,
or rejected by a future governance act — this document does not mandate it.

```
approval_record {
  policy_item:            <1-8>                         # structural only
  decision_state:         DRAFTED | PROPOSED | DECIDED   # today: DRAFTED for all 8
  decision_result:        NOT YET AVAILABLE              # never fabricated
  authority_identity:     EMPTY                          # never fabricated
  authority_basis:        NOT YET AVAILABLE              # requires APPROVAL_AUTHORITY_ESTABLISHED
  evidence_package_ids:   [ references to dossier / local-evidence / reassessment sections ]
  independent_reviewer:   EMPTY                          # never fabricated
  review_result:          NOT YET AVAILABLE              # never fabricated
  decision_timestamp:     EMPTY                          # never fabricated
  rationale:              NOT YET AVAILABLE              # a DRAFT rationale may exist upstream (e.g. Item 5); this field is the future FORMAL version
  conditions:             NOT YET AVAILABLE
  revalidation_triggers:  [ references to the dossier's own REVALIDATION TRIGGERS field for that item ]
  supersedes:             NONE                           # or a prior decision_identifier, if this record replaces one
  expiry_revalidation_status: NOT YET AVAILABLE
}
```

**Invariant preserved for every field in this schema, for all 8 items,
today:** every `authority_identity`, `authority_basis`, `decision_timestamp`,
`independent_reviewer`, `review_result`, and `decision_result` field is
`EMPTY` or `NOT YET AVAILABLE`. No approval is fabricated by populating this
schema with example or illustrative data — none is populated here at all.

---

## 10. Authority establishment evidence package

What would have to exist before a future governance act could legitimately
claim `APPROVAL_AUTHORITY_ESTABLISHED = true` — classified by evidence
category, never conflating an organizational decision with local technical
evidence:

| Category | What belongs here | Status today |
|---|---|---|
| `LOCAL_EXISTING` | The technical SoD mechanisms already implemented (fail-closed `StaffCohortPort`, no self-enrollment path, `EV-*` independent-reviewer requirements already specified in the runbook, the Master Approval Packet template's blank actor/reviewer fields) | Present — certified across `STAGE6_LOCAL_DECISION_EVIDENCE.md` and the dossiers |
| `LOCAL_DERIVABLE` | This document itself (an authority-model comparison, a SoD matrix, decision-record and approval-record templates, a future governance-act template) — all zero-cost, local, repository-only work | Produced by this document |
| `ORGANIZATIONAL_DECISION_REQUIRED` | Which structural model (A–E, §3) the organization adopts; who specifically holds the approver/committee role(s); the staff roster and its size; whether the SoD proposals in §2 are adopted | **Not locally derivable — never classified as local technical evidence anywhere in this document** |
| `EXTERNAL_REQUIRED` | None specifically required to *establish approval authority itself* — establishing WHO may approve does not require provider/hosted evidence. (External evidence remains separately required to *approve specific policy values*, per §4 above and §12/§13 below.) | Not applicable to authority establishment itself |
| `LIVE_STAGE6_REQUIRED` | None required to establish approval authority itself — this is a governance-structure question, not an operational-evidence question | Not applicable to authority establishment itself |

**Organizational decisions are never reclassified as local technical
evidence anywhere in this document** — the roster, the approver identity,
and the structural-model choice all remain `ORGANIZATIONAL_DECISION_REQUIRED`
throughout.

---

## 11. Future explicit governance act — template (NOT executed here)

This template describes what a future, separate, explicit act would need to
contain. **No field below is filled in. This document does not perform the
act it describes.**

```
STAGE6_APPROVAL_AUTHORITY_ESTABLISHMENT_ACT (TEMPLATE — NOT EXECUTED)

  explicit_authority_model_selected:    NOT YET AVAILABLE   # one of A-E (§3), or a documented equivalent
  scope_of_authority:                   NOT YET AVAILABLE   # which of Items 1-8 this authority covers
  policy_items_covered:                 NOT YET AVAILABLE   # explicit list, 1-8
  approver_or_committee_identity:       NOT YET AVAILABLE   # no name invented by this document
  authority_basis:                      NOT YET AVAILABLE   # the organizational instrument granting this authority
  effective_date:                       NOT YET AVAILABLE
  sod_requirements:                     NOT YET AVAILABLE   # which SOD_CANONICAL_RULES / SOD_PROPOSED_ADDITIONAL_OPTIONS (§2) apply
  independent_review_requirements:      NOT YET AVAILABLE   # confirms EV-*/dossier independent-reviewer requirements are preserved
  revocation_replacement_process:       NOT YET AVAILABLE
  audit_trail:                          NOT YET AVAILABLE   # per §M39's audited-privileged-action pattern
  signatures_acknowledgements:          NOT YET AVAILABLE   # where organizationally appropriate
  relationship_to_APPROVAL_AUTHORITY_ESTABLISHED: NOT YET AVAILABLE  # this act, once executed, is what would flip it to true
```

Executing this act — filling in real values, naming a real approver,
recording a real effective date — is explicitly **out of scope** for this
document and for the "LOCAL GOVERNANCE PREPARATION ROUND" role. It is the
next, separate, dedicated task after this one, exactly as the dedicated
dossier readiness update was the separate task that followed the readiness
reassessment.

---

## 12. Derived prerequisite boundary

Stated explicitly, as required:

```
APPROVAL_AUTHORITY_ESTABLISHED: DERIVED_PREREQUISITE_ONLY
```

It is **NOT**:

- Policy Item 9 (no ninth policy decision is created anywhere in this
  document — the Policy Decision Register remains exactly 8 items);
- a new Stage-6 lifecycle state;
- an M8 state (`LEGACY_AUTHORITY` is untouched by this document);
- `EXTERNAL_CERTIFIED`;
- `TARGET_AUTHORITY`;
- Stage-6 entry authorization;
- external evidence collection authorization.

It is only a **derived prerequisite** — a fact that would need to become
true (via the separate act in §11) before any of the 8 Policy Items could
legitimately move past `NOT YET AVAILABLE` on their `Approval actor` /
`Approval timestamp` / `Approval authority evidence` fields.

---

## 13. External collection authorization separation

**Establishing policy approval authority does not, by itself, authorize
external evidence collection.** These are two independent future milestones:

```
APPROVAL_AUTHORITY_ESTABLISHED           ≠   AUTHORIZED_TO_BEGIN_EXTERNAL_EVIDENCE_COLLECTION
```

Even if a future governance act (§11) established WHO may approve Policy
Items 1–8, that act alone would not authorize spending, provider contact, or
`EV-A`…`EV-J` collection — `DEFERRED_EXTERNAL_GATES.md` §8 already requires
separate, explicit human approval for "cost-bearing resource provisioning;
provider authentication; secret entry / rotation; destructive production
changes; authority-cutover approval," none of which this document grants or
implies. `AUTHORIZED_TO_BEGIN_EXTERNAL_EVIDENCE_COLLECTION` remains its own,
separate, future, explicit governance decision, not a byproduct of authority
establishment.

---

## 14. Current readiness preservation

**No readiness value is changed by this document.** Verified fresh against
the accepted dossier head (`85a98e6759f38779daa80fb5ba8123b4a906358c`):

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

## 15. Gap matrix

| Item | Authority owner defined? | Local evidence complete? | External evidence needed? | Live evidence needed? | Organizational decision needed? | Approval authority needed? | Can approve today? | Next prerequisite |
|---|---|---|---|---|---|---|---|---|
| 1 | No | Yes (mechanisms) | Yes | Yes | Yes (via authority establishment) | Yes | **NO** | Real target-environment traffic + authority establishment |
| 2 | No | Yes (taxonomy) | Yes | Yes | Yes | Yes | **NO** | Real rejection-rate-at-volume data + authority establishment |
| 3 | No | Yes (method) | Yes | Yes | Yes | Yes | **NO** | Real failure-rate-at-volume data + authority establishment |
| 4 | No | Yes (model shape only) | Yes (circular) | Yes (circular) | Yes — **hard-blocked on Item 6** | Yes | **NO** | Item 6 resolution first |
| 5 | No | Yes (complete, draft-supportable) | No (Path A) | No (Path A) | Yes — the formal determination itself | Yes | **NO** | Authority establishment, then a future formal determination act |
| 6 | No | Yes (technical contract only) | No (to choose a model) | No | Yes — **the dominant gap** (roster, model choice) | Yes | **NO** | Organizational governance-model decision + roster |
| 7 | No | Yes (target side only) | Yes — **dominant** (legacy-side fact, all 9 mechanisms) | Yes (`EV-H`) | Yes | Yes | **NO** | Legacy-side fact-finding + mechanism selection + authority establishment |
| 8 | No | Yes (mechanism live-tested) | Yes — dominant | Yes | Yes | Yes | **NO** | Real cutover-speed/divergence data + authority establishment |

**All 8: Can approve today? `NO`.**

---

## 16. Safe local actions (what this document does / what remains safely doable next)

- Prepare an authority-model comparison (§3) — done, unselected.
- Prepare a SoD matrix separating canonical from proposed rules (§2) — done.
- Prepare a decision-record template for Item 5's possible future
  determination (§5) — done, all fields blank.
- Prepare a generic approval-record schema (§9) — done, all actor/result
  fields blank.
- Prepare a future-governance-act template (§11) — done, all fields blank.
- Map each Policy Item's future evidence/authority requirements (§4, §15) —
  done.
- Document authority-establishment prerequisites, separated by evidence
  category (§10) — done.

---

## 17. Prohibited / non-local actions (explicitly NOT done by this document)

- Designate a real approver without governance authority to do so.
- Create a real staff roster.
- Approve any Policy Item (1–8 remain 0/8 approved).
- Resolve any Policy Item (1–8 remain 0/8 resolved).
- Formally mark Item 5 `NOT_APPLICABLE`.
- Select a §M35 writer-fencing mechanism (Item 7 remains `UNRESOLVED`).
- Select a staff identity mechanism (`STAFF_IDENTITY_SELECTION` remains
  `UNRESOLVED`).
- Collect any external evidence (`EV-A`…`EV-J` untouched, `NOT_COLLECTED`).
- Run a real Stage-6 canary of any kind.
- Set `EXTERNAL_CERTIFIED`.
- Advance Account Lifecycle M8 (`LEGACY_AUTHORITY`, unchanged).
- Grant `TARGET_AUTHORITY`, authorize production cutover, or authorize
  legacy retirement.

---

## 18. Next step (not performed here)

If this preparation package is accepted on audit, the next steps — each a
**separate**, dedicated, independently audited task, not performed here —
would be: (a) an organizational decision on the authority model (§3) and
roster; (b) execution of the future governance act (§11) with real values;
(c) only after (a)/(b), the dedicated per-item approval work itself, which
still additionally requires the external/live evidence named in §4 and §15
for every item except a possible formal Item 5 determination. This document
performs none of these.
