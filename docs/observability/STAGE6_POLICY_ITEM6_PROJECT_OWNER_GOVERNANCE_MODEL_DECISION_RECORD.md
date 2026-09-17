# Stage-6 Policy Item 6 — Project Owner Governance-Model Decision Record

```
DOCUMENT_TYPE:   FORMAL_PROJECT_OWNER_POLICY_GOVERNANCE_MODEL_DECISION_RECORD
```

This is **not** a preparation, packet, dossier, reassessment, or synthesis
document. It records that the `PROJECT_OWNER` made an actual governance-model
decision for Policy Item 6 — and states precisely, and repeatedly, what that
decision does **not** yet do.

**Explicit statement of what this is:** a **Project Owner governance
action**, recorded on the owner's explicit instruction. This AI session did
not choose `SINGLE_NAMED_APPROVER` over the two-person rule or the
committee — that choice was made by the `PROJECT_OWNER` and stated directly,
in this session, in the owner's own words.

```
AI_DECISION_AUTHORITY:   NONE
DELEGATION:              NONE
```

**This is the remediated version of this record.** The version of this file
first committed at `5d81876e0caaa52f4bcb57d1575a998cdb335345` is a **FAILED,
NOT-ACCEPTED candidate** — reported to have failed independent audit on
three Medium findings: an overstated self-approval guardrail (§8 below),
and two `EV-B`/`EV-J` prerequisite inaccuracies (§9 below). **The Project
Owner's governance-model decision itself is unaffected and unchanged** —
`SELECTED_GOVERNANCE_MODEL: SINGLE_NAMED_APPROVER` and
`PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORDED: YES` are preserved
exactly (§6). Only this record's own documentation accuracy is corrected.

---

## 1. Identity

| Field | Value |
|---|---|
| POLICY_ITEM | 6 |
| POLICY_LABEL | Approved staff cohort selection / approval authority |
| Canonical decision question | Who may approve staff-cohort membership, and by what governance model? |
| Preceding preparation artifact | `docs/observability/STAGE6_POLICY_ITEM6_PROJECT_OWNER_DECISION_PACKET.md` (commit `aeb2791a301794ff4e345bd3b73eaa47f7acd77b`) — read in full before this record was written; **not modified by this record** |

## 2. Authority basis

```
DECISION_ACTOR:                 PROJECT_OWNER
CURRENT_ROLE_HOLDER:            CURRENT_PROJECT_OWNER
AUTHORITY_MODEL:                EXCLUSIVE_ROLE_BASED_AUTHORITY
SOLE_APPROVAL_AUTHORITY:        YES
APPROVAL_AUTHORITY_ESTABLISHED: YES, at b76c58e2437d0b378df477d3924f5b1cf96572a8
```

Source: `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`. Not
re-argued here; exercised, for Policy Item 6's governance-model
sub-question only.

## 3. The explicit decision statement (verbatim, directly observed)

> "A — Single named approver modelini Project Owner sıfatıyla seçiyorum."

Quoted exactly as typed by the Project Owner in this session. Not
paraphrased, not expanded, not inferred beyond its own content.

```
PROJECT_OWNER_EXPLICIT_DECISION_STATEMENT:  (quoted above, verbatim)
SELECTED_GOVERNANCE_MODEL:                  SINGLE_NAMED_APPROVER
SOURCE_OPTION:                              A — a single named approver
```

## 4. Option A — reverified against source before recording

| Check | Result |
|---|---|
| "a single named approver" genuinely present in accepted material | Confirmed — `STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 `DECISION ALTERNATIVES`: "(a) a single named approver"; `STAGE6_POLICY_DECISION_PROPOSALS.md` §6: same, verbatim |
| Was draft / non-canonical before selection | Confirmed — proposal pack §6: "Draft recommendation... a structural observation only... No approver is named or selected"; packet §3: "DRAFT options, not canonical architecture... not pre-selected" |
| No source identifies an actual person | Confirmed — dossier §6 header: "No real names, emails, UUIDs, or an actual staff list appear anywhere in this dossier"; unchanged by this record |
| No source equates model selection with creating a real cohort | Confirmed — packet §2 explicitly separates "POLICY GOVERNANCE DECISION" from "REAL COHORT EXECUTION" |
| No source equates model selection with resolving the identity mechanism | Confirmed — dossier §7 is explicitly titled "NOT Policy Item 6 — open technical/provider decision" |

No conflict found. `ITEM6_OPTION_A_SOURCE_CONFLICT`: does not apply.

## 5. What this decision is, precisely

The canonical question is compound: *"Who may approve staff-cohort
membership, **and** by what governance model?"* This decision answers only
the **governance-model** half — *what kind* of approval structure will
govern Item 6 (a single named individual, as opposed to a two-person rule or
a committee). It does **not** answer the **"who"** half — no specific
individual is named, identified, implied, or selected as that single
approver.

```
ACTUAL_ITEM6_APPROVER_IDENTITY:   NOT_SELECTED
```

**This distinction is deliberate and load-bearing, not an oversight:**
`PROJECT_OWNER` is the authority that chose the *governance model*. This
does **not** automatically make `PROJECT_OWNER` the eventual *operational
single named approver* under that model — no source anywhere equates the
policy-making role with the future operational role, and none is selected
by this record. A future, separate, explicit act — organizational in
nature, not merely a repetition of this policy choice — would be required
to name the actual approver.

## 6. Post-decision state model (derived, not assumed)

**Repository-faithful derivation, not the "possible safe model" accepted
uncritically:** the accepted packet's own §12 Decision Act Template already
keeps `SELECTED_GOVERNANCE_MODEL` as a field distinct from `ITEM6_APPROVED`
/ `ITEM6_RESOLVED`. This record reuses that existing field separation rather
than inventing a new one. No new *state token* is introduced for the
existing `ITEM6_APPROVED` / `ITEM6_RESOLVED` booleans — they keep their
existing values, unchanged:

```
SELECTED_GOVERNANCE_MODEL:                       SINGLE_NAMED_APPROVER
PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORDED: YES

ITEM6_PRE_DECISION_READINESS:  NEEDS_EXTERNAL_EVIDENCE   (unchanged)
ITEM6_READINESS:               NEEDS_EXTERNAL_EVIDENCE   (unchanged)
ITEM6_POLICY_DECISION:         NOT MADE                  (unchanged — compound question only half-answered)
ITEM6_APPROVED:                NO                        (unchanged)
ITEM6_RESOLVED:                NO                        (unchanged)
```

**Why `ITEM6_APPROVED`/`ITEM6_RESOLVED` do not become `YES`:** these two
fields track the full canonical question, not either half alone. Full
`ITEM6_APPROVED` would require the "who" half to also be answered (or a
distinct owner instruction stating that the model half alone constitutes
approval — no such instruction was given here) **and** a full, separate
Project Owner approval act for the completed Item 6 decision, distinct from
merely answering "who." Full `ITEM6_RESOLVED` requires those same
governance-policy facts — the actual approver identity selected and that
full Project Owner approval act recorded — neither of which exists or is
authorized by this record.

**`EV-J` resolution-cycle defect corrected this round (an earlier version of
this record stated a circular dependency here):** `ITEM6_RESOLVED` does
**not** require the real roster, a staff-identity-mechanism selection,
`EV-B`, or `EV-J` evidence collection. `EV-J`'s own canonical `Prerequisite`
(`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`) is itself "`EV-B` PASS; Policy
Decision item 6 (§4) resolved" — so `EV-J` cannot simultaneously be a
precondition of the very Item 6 resolution it depends on. The organizational
staff roster and the staff-identity mechanism remain real, separately-tracked
gaps, but they block downstream real-cohort execution and `EV-J` collection,
not Item 6's own policy resolution.

No unsupported intermediate
token (`PARTIALLY_APPROVED`, `MODEL_APPROVED`, `POLICY_SELECTED`,
`PARTIAL_RESOLUTION`, `STRUCTURALLY_DEFINED`, or equivalent) is introduced;
the only new field is `SELECTED_GOVERNANCE_MODEL` /
`PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORDED`, both already
anticipated by the accepted packet's own template.

`ITEM6_INTERMEDIATE_STATE_MODEL_UNDEFINED`: does not apply — the existing
field vocabulary (packet §12) was sufficient without inventing anything.

## 7. Approval / resolution count effect

```
ITEM6_COUNT_EFFECT:   NONE
POLICIES_APPROVED:    1 / 8   (Item 5 only — unchanged)
POLICIES_RESOLVED:    1 / 8   (Item 5 only — unchanged)
```

Because `ITEM6_APPROVED` and `ITEM6_RESOLVED` remain `NO` (§6), this
governance-model decision does not move either roster-level counter. No
repository text supports treating a governance-model sub-decision as
itself an "approved policy" for counting purposes; none is invented here.

## 8. Mandatory guardrails — reaffirmed, not re-decided

The Project Owner selected the governance model. The Project Owner did
**not** separately choose the following — they were already mandatory
before this decision and remain mandatory after it, unaffected by which
model was chosen:

| Guardrail | Provenance | Status |
|---|---|---|
| No self-enrollment / staff-only admission | `CANONICAL` | `DEFERRED_EXTERNAL_GATES.md` §4.1 categories B, J — unchanged, binding regardless of model |
| Explicit membership governance (who may add/remove/revoke, audited) | `CANONICAL` | §4.1 category B — unchanged |
| A defined revocation process | `CANONICAL` | §4.1 category J — unchanged |
| Smallest practical initial cohort | `CANONICAL` | §4.1 category J, §5 row 6 — unchanged |
| Self-approval rejection (an approver who is also a candidate may not approve themselves) | `ACCEPTED_NONCANONICAL` (dossier's own elaboration of the canonical no-self-enrollment principle) | `SELF_ENROLLMENT: PROHIBITED`, `SELF_APPROVAL: PROHIBITED` — under the now-selected `SINGLE_NAMED_APPROVER` model, this reaffirms the already-mandatory constraint; it is not a new choice the owner made. **Precise scope (corrected this round — an earlier version of this record overstated it):** this does **not** categorically bar the future named approver from ever being considered for cohort membership. It requires only that **if** the approver is ever themselves a candidate, someone other than themselves approves that case — proposal pack §6: *"a single approver who is also a prospective member creates exactly the barred self-approval scenario."* Who that alternate approval path would be is **not decided or authorized by this record**, and is **not** assigned to `PROJECT_OWNER` by default. |

None of the above is recorded as a new owner decision. None is presented as
optional.

```
SELF_APPROVAL_GUARDRAIL_MODEL: FAITHFUL
```

## 9. Boundaries not touched by this decision

```
STAFF_IDENTITY_SELECTION:   UNRESOLVED
REAL_STAFF_ROSTER:          NOT_CREATED
APPROVED_STAFF_COHORT:      NOT_SELECTED

EV-B:   NOT_COLLECTED
EV-J:   NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:   NOT_AUTHORIZED
```

No JWT role claim, database entitlement scheme, external IdP, or manual
identity scheme is selected. No name, UUID, employee, operator, account, or
test user is named. No numeric cohort size is set.

**`EV-B`/`EV-J` prerequisite accuracy (verified fresh this round against
`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md`, corrects a dossier inaccuracy — see
that file's diff in this same commit):**

```
EV_B_PREREQUISITE_MODEL:      FAITHFUL — EV-A PASS (a real target environment), per the runbook's own EV-B "Prerequisite" field; NOT "Policy Decision item 6 resolved"
EV_J_PREREQUISITE_MODEL:      NOT_YET_SATISFIED — EV-J's own "Prerequisite" field genuinely requires "EV-B PASS; Policy Decision item 6 (§4) resolved"; ITEM6_POLICY_DECISION remains NOT MADE
EV_J_AUTHORIZATION_BOUNDARY:  PRESERVED — EV-J is not authorized or collected by this or any prior round regardless of prerequisite status
```

A governance-model selection is not "Policy Decision item 6 resolved."
`EV-J` remains gated on full Item 6 resolution, not merely on a governance
model existing.

## 10. Item 4 — unaffected

```
ITEM4_STATUS:       NOT_READY
ITEM4_DEPENDENCY:   approved cohort size (Item 6) × expected command frequency for that cohort
```

Choosing a governance *model* supplies neither factor of this formula.
`cohort_size(cohort)` remains undefined; expected command frequency remains
undefined; Item 4's minimum-command-volume threshold remains uninvented.
This decision does not advance, reassess, or otherwise touch Item 4.

## 11. Decision recording timestamp

```
OWNER_GOVERNANCE_MODEL_DECISION_RECORDED_AT:   2026-09-16T15:41:48+03:00  (UTC: 2026-09-16T12:41:48Z)
```

Captured from the local system clock at the time this record was written,
offset-aware, not backdated. This is the timestamp of this session
recording the decision — it is not independently verifiable as the exact
wall-clock instant the Project Owner typed the statement in §3, and is not
claimed to be.

## 12. Decision effective scope

```
EFFECTIVE_FOR:   THE SELECTED GOVERNANCE MODEL FOR FUTURE ITEM 6 COMPLETION ONLY
```

This decision defines which governance model will apply once Item 6 is
eventually completed. It does **not** make any of the following active,
operational, or authorized:

- a real cohort
- an operational approver
- staff admission
- an identity mechanism
- a Stage-6 canary

## 13. Non-authorization boundaries

```
AI_PREPARES_RECORD:                    YES
AI_DECISION_AUTHORITY:                 NONE
DELEGATION:                            NONE
DECISION_ACTOR:                        PROJECT_OWNER
PROJECT_OWNER_GOVERNANCE_MODEL_DECISION_RECORDED:  YES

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

This record selects a governance model alone. It does not select Policy
Item 7's mechanism, authorize a writer switch, authorize a cutover, or
advance the Account Lifecycle M8 state in any way.

## 14. Source provenance

| Artifact | Role |
|---|---|
| `docs/observability/STAGE6_POLICY_ITEM6_PROJECT_OWNER_DECISION_PACKET.md` (`aeb2791...`) | Preceding preparation artifact — options, guardrails, and blank decision template this record fills in (only the `SELECTED_GOVERNANCE_MODEL` field). Not modified. |
| `docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` §6 | Active dossier — synchronized alongside this record (see that file's diff in this same commit) to mirror the model selection for traceability, without changing `ITEM6_APPROVED`/`ITEM6_RESOLVED`. |
| `docs/observability/STAGE6_POLICY_DECISION_PROPOSALS.md` §6 | Original source of Option A's exact wording and the self-approval structural observation. |
| The Project Owner's verbatim statement, this conversation | `VERIFIED_THIS_SESSION` — §3, read directly, not relayed. |

`docs/architecture/DEFERRED_EXTERNAL_GATES.md` is **not** modified by this
record, for the same reason established in the Item 5 governance lineage:
its §5 register has no per-row mutable decision-result cell, and no source
this round required persisting the model choice there.
