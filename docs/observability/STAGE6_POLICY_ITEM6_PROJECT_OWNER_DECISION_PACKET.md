# Stage-6 Policy Item 6 — Project Owner Decision Packet

**Document authority:** `SAFE_NON_CANONICAL`
**Purpose:** `OWNER_DECISION_PREPARATION_ONLY`

```
POLICY_ITEM:                       6
POLICY_LABEL:                      Approved staff cohort selection / approval authority

ITEM6_PRE_DECISION_READINESS:      NEEDS_EXTERNAL_EVIDENCE
ITEM6_POLICY_DECISION:             NOT MADE
ITEM6_APPROVED:                    NO
ITEM6_RESOLVED:                    NO

PROJECT_OWNER_DECISION_REQUIRED:   YES
PROJECT_OWNER_DECISION_RECORDED:   NO

AI_PREPARES_PACKET:                YES
AI_MAKES_DECISION:                 NO
```

This document does not approve, resolve, or select anything. It packages
the certified local evidence for **Policy Item 6** — governance model only,
never a real cohort — into the artifact a `PROJECT_OWNER` needs to make, or
defer, the formal decision. It mirrors the structure of
`STAGE6_POLICY_ITEM5_PROJECT_OWNER_DECISION_PACKET.md` only where Item 6's
own shape actually matches Item 5's; where it does not (Item 6 has
downstream external-evidence and roster dependencies Item 5 never had),
this packet does not borrow Item 5's semantics.

Prepared against accepted lineage head `c666903a390518657b00af2edc21610291829387`.

---

## 1. Canonical policy identity

| Field | Value |
|---|---|
| Policy item | 6 |
| Canonical label | Approved staff cohort selection / approval authority (`DEFERRED_EXTERNAL_GATES.md` §5 row 6, verbatim) |
| Canonical source row | `DEFERRED_EXTERNAL_GATES.md` §5, row 6; §4.1 categories B and J |
| **Canonical decision question** | **Who may approve staff-cohort membership, and by what governance model?** (`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6, verbatim) |
| Canonical approval owner | `PROJECT_OWNER` (role-based, exclusive, sole; `EXCLUSIVE_ROLE_BASED_AUTHORITY`) |

## 2. Narrowed owner-decidable scope — POLICY GOVERNANCE DECISION vs. REAL COHORT EXECUTION

The canonical question above has two halves with very different evidence
requirements. This packet asks only the half that is actually decidable
today, and is explicit that the other half is not in scope here.

| | POLICY GOVERNANCE DECISION (in scope) | REAL COHORT EXECUTION (out of scope) |
|---|---|---|
| What it is | Which governance model applies, who approves under it, and the mandatory constraints that model must satisfy | Which real people are on the cohort, with what real staff-identity mechanism, evidenced and collected |
| Requires | Only a governance-design judgment against already-existing canonical text | A real organizational roster, a certified staff-identity mechanism (`EV-B`), collected membership evidence (`EV-J`) |
| Is it decidable now? | Yes | No |
| Who acts | `PROJECT_OWNER`, now | `PROJECT_OWNER` + organizational/external actors, later, after separate authorization |

**The narrow, actually-askable question this packet puts to the Project
Owner is:**

> Given the canonical constraints that already bind any governance model
> (no self-enrollment, a defined revocation path, the smallest-practical-
> cohort principle), which of the three source-defined governance-model
> alternatives — or an owner-authored alternative — should govern *who may
> approve staff-cohort membership*, and what specific rule prevents the
> canonical self-approval failure mode under that model?

This does **not** ask the Project Owner to name a cohort size, a real
roster, an identity mechanism, or any real person.

---

## 3. Source-defined draft options

**These are source-defined DRAFT options, not canonical architecture, not
ranked, not recommended, not pre-selected.** Source: `STAGE6_POLICY_APPROVAL_DOSSIERS.md`
§6 `DECISION ALTERNATIVES` row, itself drawn from `STAGE6_POLICY_DECISION_PROPOSALS.md`
§6, both explicitly self-labeled **DRAFT / NON-CANONICAL**. Repository wording
is reproduced exactly for each option's `SOURCE_LABEL`; every other column
below is `DERIVED` (a structural consequence of the model's own shape) unless
marked otherwise, and no column scores, ranks, or declares a winner.

### Option A

| Field | Value |
|---|---|
| SOURCE_LABEL | "a single named approver" (verbatim, dossier §6) |
| DESCRIPTION | One specific individual holds sole approval authority for cohort membership |
| AUTHORITY SHAPE | Single point |
| SELF_APPROVAL_IMPLICATION | Highest exposure: if the approver is also a prospective cohort member, the canonical self-approval prohibition (§4) is violated by construction unless the model excludes the approver from ever being a candidate — dossier §6 RISK COMPARISON, verbatim: "(a) concentrates risk, including the barred self-approval scenario if the approver is also a prospective member" |
| AUDITABILITY | `DERIVED`: simplest to audit (one actor, one log) |
| OPERATIONAL COMPLEXITY | `DERIVED`: lowest |
| SINGLE-POINT-OF-FAILURE RISK | `DERIVED`: highest — approver unavailability blocks every membership change |
| APPROVAL-LATENCY TRADEOFF | `DERIVED`: fastest, no coordination required |
| TRANSFERABILITY / FUTURE ORGANIZATION FIT | `DERIVED`: weakest — depends entirely on one role/person continuing to exist |
| EXTERNAL_INPUT_REQUIRED_TO_CHOOSE_MODEL | NONE — the model itself is choosable without any roster or identity mechanism |

### Option B

| Field | Value |
|---|---|
| SOURCE_LABEL | "a two-person rule" (verbatim, dossier §6) |
| DESCRIPTION | Two distinct individuals must jointly approve a membership change |
| AUTHORITY SHAPE | Dual/paired |
| SELF_APPROVAL_IMPLICATION | Dossier §6 DRAFT ANALYSIS, verbatim (cited as existing local analysis, **not** a recommendation elevated by this packet): "alternative (b) more directly forecloses the canonical self-approval rejection condition than (a) does" — a second, non-candidate approver is structurally required |
| AUDITABILITY | `DERIVED`: two independent log entries per change |
| OPERATIONAL COMPLEXITY | `DERIVED`: moderate — requires two available approvers per change |
| SINGLE-POINT-OF-FAILURE RISK | `DERIVED`: lower than (A) — dossier §6 RISK COMPARISON, verbatim: "(b) coordination overhead for a small cohort" is the named tradeoff, not SPOF |
| APPROVAL-LATENCY TRADEOFF | `DERIVED`: slower than (A) — needs two people's availability to align |
| TRANSFERABILITY / FUTURE ORGANIZATION FIT | `DERIVED`: moderate — needs at least two people in the relevant role at all times |
| EXTERNAL_INPUT_REQUIRED_TO_CHOOSE_MODEL | NONE |

### Option C

| Field | Value |
|---|---|
| SOURCE_LABEL | "a committee" (verbatim, dossier §6) |
| DESCRIPTION | A defined body of more than two people approves membership changes, by whatever internal rule the committee itself uses |
| AUTHORITY SHAPE | Distributed |
| SELF_APPROVAL_IMPLICATION | `DERIVED`: exposure depends on the committee's own internal recusal rule, which this packet does not define |
| AUDITABILITY | `DERIVED`: requires the committee's own decision to be itself recorded (who voted, what quorum), a heavier audit surface than (A)/(B) |
| OPERATIONAL COMPLEXITY | `DERIVED`: highest |
| SINGLE-POINT-OF-FAILURE RISK | `DERIVED`: lowest — no single or paired individual blocks a decision |
| APPROVAL-LATENCY TRADEOFF | Dossier §6 RISK COMPARISON, verbatim: "(c) slowest, may be disproportionate for 'the smallest practical initial cohort'" |
| TRANSFERABILITY / FUTURE ORGANIZATION FIT | `DERIVED`: most robust to any single person's departure, but requires an organization mature enough to staff and run a committee |
| EXTERNAL_INPUT_REQUIRED_TO_CHOOSE_MODEL | NONE |

**No option is scored, ranked, or declared preferable by this packet.** The
dossier's own DRAFT ANALYSIS observation about option (b) is cited above
for traceability only, exactly as the dossier itself frames it: "MEDIUM
confidence... referenced here as available analysis; the proposal-pack's
preference is explicitly DRAFT / NON-CANONICAL and is not elevated to a
recommendation by being cited here."

---

## 4. Governance guardrails — mandatory vs. owner-decidable

| Guardrail | Provenance | Exact text / basis | Is this an owner CHOICE, or a MANDATORY constraint any chosen model must satisfy? |
|---|---|---|---|
| No self-enrollment (a candidate may not add themselves) | `CANONICAL` | `DEFERRED_EXTERNAL_GATES.md` §4.1 category B: *"No client self-enrollment; no email-domain heuristic"*; category J: *"No self-enrollment."*; §5 row 6: *"no self-enrollment is permitted (§B above)"* | **MANDATORY.** Not an owner choice — every governance model must satisfy this; the owner picks *who approves*, never *whether self-enrollment is allowed*. |
| Explicit membership governance (who may add/remove/revoke, with an audited record) | `CANONICAL` | §4.1 category B: *"Explicit membership governance: who may add / remove / revoke a member, and an audited record of every change (§M39 audited-privileged-action pattern)"* | **MANDATORY that such governance and an audit trail exist.** The *specific shape* of that governance (which model, and the resulting revocation procedure) is the owner-decidable part. |
| A defined revocation process | `CANONICAL` | §4.1 category J: *"A defined revocation process."* | **MANDATORY that one exists.** Its specific mechanics follow from whichever model is chosen — owner-decidable only in that narrow, downstream sense. |
| Smallest practical initial cohort (not a broad rollout) | `CANONICAL` | §4.1 category J: *"The smallest practical initial cohort — not a broad rollout."*; §5 row 6 evidence column: *"the smallest practical initial set"* | **MANDATORY principle.** Not an owner choice of *whether* to keep it small — only the actual number (organizationally determined later) is outside this packet's scope. |
| Self-approval rejection (an approver who is also a prospective member may not approve their own candidacy) | `ACCEPTED_NONCANONICAL` | `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 `REJECTION CONDITIONS` row — a dossier-level elaboration of the canonical no-self-enrollment principle (above) into the governance-model context; not verbatim canonical text itself | The *underlying prohibition* is mandatory (derives from a canonical constraint); *how* a chosen model structurally prevents it (e.g., excluding the approver from candidacy under Option A, versus a second non-candidate approver under Option B) is part of the owner's model choice. |
| Governance model itself (A / single approver, B / two-person rule, C / committee, or an owner-authored alternative) | `ACCEPTED_NONCANONICAL` (the three listed options) / owner may originate another | `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 `DECISION ALTERNATIVES`, `STAGE6_POLICY_DECISION_PROPOSALS.md` §6 | **OWNER-DECIDABLE.** This is the actual content of the Item 6 policy decision. |
| Real roster, cohort size, identity mechanism | `SOURCE_VERIFIED` (as gaps, not as guardrails) | See §9–§11 below | Not decidable now under any model — external/organizational facts, out of scope for this packet. |

No canonical requirement above is presented as an optional owner choice;
no owner-decidable component above is presented as canonically fixed.

---

## 5. Owner decision matrix

| Decision component | Source | Current status | Owner may decide now | External evidence required | Identity selection required | Real roster required | Can be recorded as a policy act now |
|---|---|---|---|---|---|---|---|
| Governance model (A/B/C or owner-authored) | Dossier §6 `DECISION ALTERNATIVES` | Undecided | **YES** | No | No | No | YES |
| Self-approval prevention rule (specific to chosen model) | Dossier §6 `REJECTION CONDITIONS` | Undecided (follows from model) | **YES** (as a consequence of the model choice) | No | No | No | YES |
| No-self-enrollment / staff-only admission rule | `DEFERRED_EXTERNAL_GATES.md` §4.1 B/J | Already canonical | N/A — not a choice, only affirmable | No | No | No | YES (as affirmation, not selection) |
| Revocation governance (that one must exist) | §4.1 B/J | Already canonical | N/A — not a choice, only affirmable | No | No | No | YES (as affirmation) |
| Smallest-practical-cohort principle | §4.1 J, §5 row 6 | Already canonical | N/A — not a choice, only affirmable | No | No | No | YES (as affirmation) |
| Cohort numeric size | Item4 prep §5.2, §19; dossier §6 evidence gap | Unresolved | **NO** | YES | No (per Item4 §19, a resolved definition suffices — see §12) | Not strictly (per Item4 §19) but practically informed by it | NO |
| Actual cohort members (names/UUIDs) | Dossier §6 header: "No real names... appear anywhere in this dossier" | Not selected | **NO** | YES (`EV-J`) | YES | **YES** | NO |
| Staff identity mechanism (allow-list / provider / IdP / entitlement) | Dossier §7 (explicitly "NOT Policy Item 6") | Unresolved | **NO** — separate track, not this packet's decision | YES (`EV-C` matrix, per mechanism) | This *is* the identity selection | No | NO |
| `EV-B` (real staff identity source evidence) | `DEFERRED_EXTERNAL_GATES.md` §4.1 category B | `NOT_COLLECTED` | **NO** | YES | YES | No | NO |
| `EV-J` (approved staff cohort evidence) | §4.1 category J | `NOT_COLLECTED` | **NO** | YES | YES (prerequisite: `EV-B` PASS) | YES | NO |
| Item 4 minimum command volume | `DEFERRED_EXTERNAL_GATES.md` §5 row 4 | `NOT_READY` | **NO** | YES | No | No (see §12) | NO |

---

## 6. Real roster / cohort boundary

```
REAL_STAFF_ROSTER:       NOT_CREATED
APPROVED_STAFF_COHORT:   NOT_SELECTED
```

This packet does **not** select, name, list, imply, or reference: real
names, real users, real UUIDs, real employees, real operators, real test
accounts, real staff accounts, or a numeric cohort size. No such value
appears anywhere in this document. The eventual approved cohort — actual
membership — remains a future organizational/external act, gated on the
governance model this packet asks about, but not performed by it.

---

## 7. Staff identity boundary

```
STAFF_IDENTITY_SELECTION:   UNRESOLVED
```

The staff-identity *mechanism* (allow-list, provider-backed source,
external IdP, signed entitlement, or an equivalent) is explicitly a
**separate track**, not Policy Item 6 — `STAGE6_POLICY_APPROVAL_DOSSIERS.md`
§7 is titled "Staff identity mechanism dossier (**NOT** Policy Item 6 — open
technical/provider decision)." Nothing in this packet selects a JWT-claim
model, a database entitlement scheme, an external IdP, a manual roster
mechanism, or any other mechanism.

**The Item 6 governance-model judgment may be made before identity
selection** — `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`'s own role
table places "staff roster approver" (someone approving a specific
individual's inclusion) as acting "once Item 6's governance model exists,"
i.e. after, not before, Item 6's policy judgment. But this packet does
**not** claim, and must not be read as implying, that a governance-model
choice constitutes Item 6's **full resolution** — `EV-J` (the actual
approved-cohort evidence) has `EV-B` (identity mechanism, PASS) as a joint
prerequisite alongside "Policy Decision item 6 resolved"
(`STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 `DOWNSTREAM EV PACKAGES`). Full
resolution cannot happen until identity selection also happens.

---

## 8. External evidence gaps

```
EXTERNAL_EVIDENCE_COLLECTION:   NOT_AUTHORIZED
```

Exact repository terminology for what remains missing, none invented:

- `REAL_STAFF_ROSTER` — `NOT_CREATED` (dossier §6; reassessment §5 fact C)
- `EV-B` — real staff identity source evidence, `NOT_COLLECTED` (`DEFERRED_EXTERNAL_GATES.md` §4.1 category B)
- `EV-J` — approved staff cohort evidence, `NOT_COLLECTED` (§4.1 category J)
- Actual approved membership — none exists (dossier §6 header)
- Concrete cohort sizing (`cohort_size(cohort)`) — undefined (Item4 prep §5.2, §19)

This packet prepares a decision surface only. It does not collect, simulate,
or imply the collection of any of the above.

---

## 9. Item 4 downstream impact

```
ITEM4_DEPENDENCY:   approved cohort size (Item 6) × expected command frequency for that cohort
ITEM4_STATUS:       NOT_READY
```

Exact canonical formula (`DEFERRED_EXTERNAL_GATES.md` §5 row 4, verbatim):
*"the approved cohort size (item 6) × expected command frequency for that
cohort."* Neither factor is invented, estimated, or implied by this packet.

**If the Project Owner chooses a governance model but cohort size remains
undefined, Item 4 does NOT become resolved, ready, or numerically bounded.**
A governance-model choice alone supplies neither factor of the formula.

**Narrow exception, stated precisely per `STAGE6_POLICY_ITEM4_MINIMUM_VOLUME_PREPARATION.md`
§19 (verbatim):** Item 4 could later be *reassessed* — not resolved — once
"Item 6's governance state has progressed beyond `NEEDS_APPROVAL_AUTHORITY`
— specifically, `cohort_size(cohort)` has a resolved definition, **even if
not yet a real roster**." This is narrower than either "governance model
chosen" or "real roster created" alone: it requires a *resolved
cohort-size definition* specifically, which this packet does not supply and
is not asked to supply.

### Item 4 milestone distinctions (not collapsed)

| Milestone | Status after this packet, if the Project Owner later chooses a model | Sufficient to make Item 4 `ITEM4_REASSESSABLE`? |
|---|---|---|
| `MODEL_CHOSEN` | Possible outcome of this packet | No, alone |
| `COHORT_SIZE_DEFINED` | Not addressed by this packet | **Yes**, per Item4 §19 — even without a real roster |
| `REAL_ROSTER_CREATED` | Not addressed by this packet | Not required by Item4 §19 specifically for reassessment, though needed for Item 6's own full resolution |
| `ACTUAL_COHORT_APPROVED` | Not addressed by this packet | Implies `COHORT_SIZE_DEFINED`, so yes, but is a stronger condition than Item4 §19 requires |
| `IDENTITY_MECHANISM_SELECTED` | Not addressed by this packet | Not itself sufficient — Item4's `HARD_DEPENDENCY` on cohort-membership resolution is a separate, additional gap |
| `EV_J_COLLECTED` | Not addressed by this packet | Not required merely to *reassess* Item 4 per §19's own narrower bar |
| `ITEM6_RESOLVED` | Not addressed by this packet | Sufficient but not necessary — stronger than what §19 actually requires |
| `ITEM4_REASSESSABLE` | Not reached by this packet alone | Requires `COHORT_SIZE_DEFINED` at minimum |

---

## 10. Partial policy decision semantics

```
ITEM6_PARTIAL_DECISION_MODEL:   STRUCTURALLY_POSSIBLE_BUT_NOT_CANONICALLY_DEFINED
```

Freshly checked this round: `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 tracks
`ITEM6_APPROVED` and `ITEM6_RESOLVED` as two **separate** boolean fields
(not one combined field), which structurally leaves room for them to
diverge. However, **no accepted document anywhere in this lineage defines,
names, or has ever exercised a state where one is `YES` and the other is
`NO`** for any of the 8 items — every occurrence found (e.g. Item 5) moved
both together, and every generic mention pairs them ("NOT APPROVED / NOT
RESOLVED", "APPROVED, or RESOLVED"). This packet therefore does **not**
invent a named "partially approved" governance state. It records only the
structural fact (two distinct fields exist) and leaves it entirely to a
future, explicit Project Owner instruction whether a governance-model
choice should be recorded as `ITEM6_APPROVED: YES` while `ITEM6_RESOLVED`
stays `NO` pending the roster/identity/evidence gaps, or whether the
Project Owner prefers to wait and record both together once Item 6 is
fully resolvable — mirroring how Item 5's own decision was recorded only
on the Project Owner's explicit instruction, not by this packet's own
inference.

A governance-model selection is **not**, by itself or by implication, equal
to Item 6's full resolution, unless and until the Project Owner's own
future decision act says so explicitly.

---

## 11. Risks / tradeoffs

Per option, source-grounded; `DERIVED` reasoning marked as such; no
unsupported claim added.

| Dimension | Option A (single approver) | Option B (two-person rule) | Option C (committee) |
|---|---|---|---|
| Concentration of authority | `SOURCE_VERIFIED` — highest (dossier §6 RISK COMPARISON: "concentrates risk") | `DERIVED` — split between two | `DERIVED` — distributed |
| Approval latency | `DERIVED` — lowest | `DERIVED` — moderate | `SOURCE_VERIFIED` — highest (dossier §6: "slowest") |
| Operational burden | `DERIVED` — lowest | `DERIVED` — moderate | `DERIVED` — highest |
| Auditability | `DERIVED` — simplest | `DERIVED` — two-party trail | `DERIVED` — heaviest record (quorum/vote) |
| Availability-of-approver risk | `DERIVED` — single point of failure | `DERIVED` — needs two available | `DERIVED` — most resilient |
| Self-approval exposure | `SOURCE_VERIFIED` — highest if approver is also a candidate (dossier §6) | `SOURCE_VERIFIED` — more directly foreclosed (dossier §6 DRAFT ANALYSIS) | `DERIVED` — depends on an undefined recusal rule |
| Future transferability | `DERIVED` — weakest (single role/person dependency) | `DERIVED` — moderate | `DERIVED` — most robust to individual turnover |
| Small-team practicality | `DERIVED` — best fit for "smallest practical initial cohort" scale | `DERIVED` — workable at small scale | `SOURCE_VERIFIED` — dossier §6: "may be disproportionate for 'the smallest practical initial cohort'" |

No dimension above is scored numerically or used to declare an option
preferable; each cell is a description of a tradeoff, not a verdict.

---

## 12. Decision act template — blank

```
DECISION_ACTOR:                         PROJECT_OWNER
CURRENT_ROLE_HOLDER:                    CURRENT_PROJECT_OWNER

POLICY_ITEM:                            6
POLICY_LABEL:                           Approved staff cohort selection / approval authority

SELECTED_GOVERNANCE_MODEL:              UNSET
SELF_APPROVAL_RULE:                     UNSET
STAFF_ONLY_ADMISSION_RULE:              UNSET
REVOCATION_GOVERNANCE:                  UNSET
SMALLEST_PRACTICAL_COHORT_PRINCIPLE:    UNSET

DECISION_RATIONALE:                     UNSET
DECISION_RECORDED_AT:                   UNSET

PRE_DECISION_READINESS:                 NEEDS_EXTERNAL_EVIDENCE
POST_DECISION_READINESS:                UNSET
POLICY_RESOLUTION_STATUS:               UNSET

ITEM6_APPROVED:                         NO
ITEM6_RESOLVED:                         NO
```

`SELECTED_GOVERNANCE_MODEL`, if completed, must be one of: Option A, Option
B, Option C, or an owner-authored alternative (§3, §4's guardrail table).
No field above is pre-filled, inferred, or defaulted by this packet.

---

## 13. Non-authorization boundaries

```
AI_PREPARES_PACKET:                    YES
AI_MAKES_DECISION:                     NO
PROJECT_OWNER_DECISION_REQUIRED:       YES
PROJECT_OWNER_DECISION_RECORDED:       NO

EXTERNAL_EVIDENCE_COLLECTION:          NOT_AUTHORIZED
REAL_STAFF_ROSTER:                     NOT_CREATED
APPROVED_STAFF_COHORT:                 NOT_SELECTED
STAFF_IDENTITY_SELECTION:              UNRESOLVED
POLICY7_MECHANISM_SELECTION:           UNRESOLVED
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

This packet does not authorize external evidence collection, real roster
creation, staff identity selection, actual cohort selection, a real Stage-6
staff canary, a writer-fencing mechanism selection, a writer switch, a
production cutover, `TARGET_AUTHORITY`, legacy read-only, legacy
retirement, or any M8 transition.

---

## 14. Current policy roster state (reference only — not mutated by this packet)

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

**Low ledger (reference, unchanged):** OPEN — `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`. CLOSED — `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`. Total: 5.

**Non-ledger observations (reference, unchanged, 6):** pre-telemetry
malformed-input validation blind spot; Stage-6 stale-version telemetry test
gap; post-commit/pre-`SUCCESS` telemetry undercount; admission/execution
race; process-restart + disable/recovery test gap; missing automated
stop-trigger → disable pipeline.
