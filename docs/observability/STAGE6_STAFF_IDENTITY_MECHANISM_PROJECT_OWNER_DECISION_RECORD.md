# Stage-6 Staff Identity Mechanism — Project Owner Selection — Formal Decision Record

```
DOCUMENT_TYPE:   FORMAL_PROJECT_OWNER_STAFF_IDENTITY_MECHANISM_DECISION_RECORD
```

This is **not** a preparation, packet, dossier, reassessment, or synthesis
document. It records that the `PROJECT_OWNER` made an actual, formal
mechanism-selection act for the Stage-6 staff identity mechanism — the
decision the accepted decision packet's own §13 "Project Owner decision
template" explicitly left blank, pending exactly this kind of act.

**Explicit statement of what this is:** a **Project Owner governance
action**, recorded on the owner's explicit instruction, given directly in
this session, in the owner's own words. This is a **mechanism selection**,
not a preparation, an intent, a draft, a recommendation, a candidate
preference, or an implementation authorization.

```
AI_DECISION_AUTHORITY:   NONE
DELEGATION:              NONE
DECISION_ACTOR:          PROJECT_OWNER
DECISION_SCOPE:          STAFF_IDENTITY_MECHANISM_SELECTION
```

---

## 1. Identity

| Field | Value |
|---|---|
| Decision subject | Which of the source-supported candidate staff-identity mechanisms (accepted packet §5, reproduced from the accepted preparation doc §4) the Project Owner selects as the chosen direction |
| Preceding acts in this lineage | An earlier attempted selection statement named "C — Platform Database Roster Table (`platform_staff_roster`)." That attempt was **stopped before any repository mutation**: fresh accepted-source review found accepted Option C is "External IdP / enterprise group mapping," not a platform database roster mechanism, and no matching option/name exists anywhere in the repository. No formal decision record was created for that attempt, no file was mutated, and no commit was made recording it. It is **not** an operative selection and is not reversed, superseded, or rolled back by this record — there is nothing to reverse. |
| This act | A new, source-compatible selection statement naming Option A by its exact accepted wording |

## 2. Authority basis

```
AUTHORITY_MODEL:                EXCLUSIVE_ROLE_BASED_AUTHORITY
DECISION_ROLE:                  PROJECT_OWNER
SOLE_DECISION_AUTHORITY:        YES
CO_APPROVAL:                    NONE
```

Source: `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`
(`SOLE_APPROVAL_ROLE: PROJECT_OWNER`, `CURRENT_ROLE_HOLDER:
CURRENT_PROJECT_OWNER`) and the accepted decision packet's own header
(`DECISION_AUTHORITY: PROJECT_OWNER`, `AI_DECISION_AUTHORITY: NONE`) and its
§13 decision template, which names `PROJECT_OWNER` as `DECISION_ACTOR` and
leaves `SELECTED_STAFF_IDENTITY_MECHANISM` blank pending exactly this act.
Not re-argued here; exercised for this mechanism-selection act.

```
DECISION_AUTHORITY:   VALID
```

## 3. The explicit decision statement (verbatim, directly observed)

> "A — Explicit managed allow-list keyed by canonical `sub` UUID seçeneğini
> Project Owner sıfatıyla Staff Identity Mechanism olarak seçiyorum."

Quoted exactly as given by the Project Owner in this session. Not
paraphrased, not expanded, not inferred beyond its own content.

```
PROJECT_OWNER_EXPLICIT_DECISION_STATEMENT:  (quoted above, verbatim)
STAFF_IDENTITY_MECHANISM_SELECTION_ACT:     YES
```

## 4. Option A provenance — verified fresh this round

The accepted decision packet (`STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_PACKET.md`
§5) and its own primary source, the accepted preparation document
(`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §4), independently agree,
byte-for-byte in their option lettering:

> **A. Explicit managed allow-list (keyed by canonical `sub` UUID)** —
> "A server-side list/table this repository (or its operators) directly
> control." Identity binding: "Direct — the list is keyed by `sub` UUID
> from the start."

This is the exact mechanism the Project Owner's statement names, in the
exact accepted wording. No reinterpretation, remapping, or substitution was
required.

```
OPTION_A_PROVENANCE:   VERIFIED
```

## 5. Prior "Option C" attempt — status confirmed non-operative

Searched this round, fresh:

- `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_RECORD.md` did not exist before this record was written by this act.
- Repository-wide search (`.md`, `.java`) for `platform_staff_roster` and `Platform Database Roster`: zero matches.
- Repository-wide search for `SELECTED_OPTION:\s*C`, "Option C selected," or an equivalent operative claim: zero matches.
- `git log --all --grep` for `platform_staff_roster` / "roster mechanism": zero matching commits.

```
PRIOR_C_SELECTION_STATE:   NON_OPERATIVE / NOT_RECORDED
```

No rollback or reversal event is recorded, because there is no prior
operative state to roll back from. This record does not claim the Project
Owner "changed" from an accepted C decision to A — no C decision was ever
accepted, committed, or formalized.

## 6. Interpretation — not downgraded, not expanded

This statement is read exactly as what it states: an explicit Project Owner
selection of Option A as the Stage-6 staff identity mechanism, in the
owner's capacity as `PROJECT_OWNER`. It is **not** read as, and must not be
downgraded to, preparation, intent, a draft, a recommendation, or a
candidate preference. It is equally **not** read as, and must not be
expanded into, authorization to implement the mechanism, choose its
persistence form, choose a table name, write schema, write a migration,
change source code, create a real roster, or take any of the actions listed
in §9 below.

## 7. Decision semantics

```
AUTHENTICATION_AUTHORITY:     Supabase Auth
CANONICAL_USER_ID:            JWT `sub` claim, UUID
IDENTITY_BINDING:             canonical user UUID
```

The selected direction is an **explicitly managed allow-list keyed by
canonical user UUID** — per the accepted source's own field values for
Option A: `IDENTITY_BINDING: Direct — the list is keyed by sub UUID from
the start`; `AUTHORITATIVE_SOURCE: A server-side list/table this repository
(or its operators) directly control`.

Not decided by this act, and not invented here — each remains open per the
accepted source, which explicitly leaves these fields `not decided` for
Option A (`STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_PACKET.md`
§5 "A", `WRITE_AUTHORITY` row; `STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md`
§8):

- persistence form (DB-backed vs. config-backed vs. other)
- exact table/list name
- schema columns
- indexes
- RLS
- migration number
- runtime adapter implementation
- cache/freshness strategy
- administration / write authority (who administers the list)

## 8. Selected target vs. current implemented source

```
SELECTED_STAFF_IDENTITY_MECHANISM:            Explicit managed allow-list (keyed by canonical `sub` UUID)
STAFF_IDENTITY_SELECTION:                     MADE

CURRENT_IMPLEMENTED_STAFF_IDENTITY_SOURCE:    ABSENT
CURRENT_COHORT_MEMBERSHIP_SOURCE:             ABSENT
```

`CURRENT_IMPLEMENTED_STAFF_IDENTITY_SOURCE` and `CURRENT_COHORT_MEMBERSHIP_SOURCE`
use the accepted packet's own existing vocabulary (`ABSENT`) rather than an
invented token, because no source in this lineage defines an
"absent-until-implemented" state distinct from plain `ABSENT`. The
distinction that matters is kept explicit in prose rather than in an
invented enum value: a *mechanism* has been selected as the intended future
direction; no adapter, table, config list, or any other concrete
implementation of that mechanism exists in the repository today. `StaffCohortPort`
(`services/spring-platform/platform-account/src/main/java/dev/kpssos/platform/account/stage6/StaffCohortPort.java`)
remains a provider-neutral interface with only an in-memory test double
(`InMemoryStaffCohortPort`, under `src/test/`) behind it — the port's own
javadoc: *"A real adapter (Supabase-backed or otherwise) is explicitly
FORBIDDEN this round — only local/in-memory test doubles exist against this
port today."* Selecting Option A does not change this file, this contract,
or this fact.

## 9. What this act does not authorize

```
ALLOW_LIST_TABLE_CREATION:             NONE
PERSISTENCE_FORM_SELECTION:            NONE
TABLE_NAME_SELECTION:                  NONE
SCHEMA_WRITE:                          NONE
MIGRATION_WRITE:                       NONE
SOURCE_CODE_CHANGE:                    NONE
ADAPTER_DEPLOYMENT:                    NONE
REAL_ROSTER_CREATION:                  NONE
STAFF_MEMBER_ADDITION:                 NONE
COHORT_MEMBERSHIP_APPROVAL:            NONE
PROJECT_OWNER_SELF_MEMBERSHIP_APPROVAL: NONE
SELF_APPROVAL_EXCEPTION_DEFINITION:    NONE
ALTERNATE_APPROVER_SELECTION:          NONE
SUPABASE_AUTH_CHANGE:                  NONE
JWT_CLAIM_CHANGE:                      NONE
EV_B_COLLECTION:                       NONE
EV_J_COLLECTION:                       NONE
EXTERNAL_EVIDENCE_AUTHORIZATION:       NONE
REAL_CANARY_AUTHORIZATION:             NONE
PRODUCTION_CUTOVER_AUTHORIZATION:      NONE
WRITER_SWITCH_AUTHORIZATION:           NONE
M8_ADVANCEMENT:                        NONE

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

## 10. Implementation status

```
STAFF_IDENTITY_SELECTION:          MADE
MECHANISM_IMPLEMENTATION:          NOT_PERFORMED
PERSISTENCE_MODEL:                 NOT_SELECTED
SCHEMA_CREATION:                   NOT_PERFORMED
MIGRATION_CREATION:                NOT_PERFORMED
REAL_STAFF_ROSTER:                 NOT_CREATED
APPROVED_STAFF_COHORT:             NOT_SELECTED
COHORT_MEMBERSHIP_APPROVAL:        NOT_PERFORMED
PROJECT_OWNER_SELF_MEMBERSHIP:     NOT_APPROVED
SELF_APPROVAL_EXCEPTION_PATH:      UNDEFINED
```

## 11. Future implementation prerequisites — identified, not resolved

Reconstructed from the accepted preparation doc's own Option-A field values
and open questions (`STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §4, §8,
§10, §11, §14) and the accepted packet (§5 "A", §7). No value below is
chosen, scored, or decided by this record.

| Prerequisite | Classification | Basis |
|---|---|---|
| Persistence form (DB-backed vs. config-backed) | `REQUIRES_GOVERNANCE_DECISION` | Not decided anywhere in the accepted source; §7 above lists it as explicitly open |
| Logical data owner / schema ownership | `REQUIRES_GOVERNANCE_DECISION` | Prep doc §8 "Administration / mutation authority" — explicitly not decided |
| Write / administration authority | `REQUIRES_GOVERNANCE_DECISION` | Packet §5 "A", `WRITE_AUTHORITY`: "Whoever administers the list (§8 of the prep doc — not decided anywhere)" |
| Revocation operation | `REQUIRES_GOVERNANCE_DECISION` | Prep doc §14 — revocation semantics only, no mechanism chosen, no numeric SLA |
| Audit trail | `REQUIRES_GOVERNANCE_DECISION` | Prep doc §11 — schema *shape* proposed only (`staff_roster_entry {...}`), explicitly "not populated, not adopted, and not required" |
| Staff-membership approval path | `ALREADY_DECIDED` (as `PROHIBITED` for self-approval; the affirmative path is not) | Item 6 lineage: `SELF_APPROVAL: PROHIBITED` is decided; who else may approve is not |
| Project Owner self-membership alternate approval path | `REQUIRES_GOVERNANCE_DECISION` | `SELF_APPROVAL_EXCEPTION_PATH: UNDEFINED`, `ALTERNATE_APPROVAL_PATH: UNDEFINED` — open per §14/§15 below, unaffected by this act |
| Runtime adapter implementation | `IMPLEMENTATION_DETAIL` | `StaffCohortPort` is a stable, provider-neutral interface (`resolve(UUID) -> StaffMembershipDecision`); an Option-A adapter is a concrete implementation behind it, not a governance question |
| Cache / freshness behavior | `IMPLEMENTATION_DETAIL` | Prep doc §10 — no numeric TTL decided; a local list has the lowest staleness risk of the five candidates but the concrete cache design (if any) is an implementation choice |
| Provider dependencies | `NOT_APPLICABLE` | Option A's own field value: `DEPENDENCY_ON_PROVIDER: None` |
| External evidence / fail-closed proof | `EXTERNAL_FACT_REQUIRED` (for production correctness) / `LOCALLY_FEASIBLE` (for the mechanism shape) | Packet §5 "A", `EV-J_COMPATIBILITY`: "Compatible in principle — would need its own future evidence package proving the adapter's fail-closed behavior, distinct from `EV-J`'s cohort-approval-record concern" |

## 12. Item 6 — unaffected, remains closed

```
ITEM6_POLICY_DECISION:   MADE
ITEM6_APPROVED:          YES
ITEM6_RESOLVED:          YES
POLICIES_APPROVED:       2 / 8
POLICIES_RESOLVED:       2 / 8
```

Staff identity mechanism selection is downstream of, and does not reopen,
recount, or reinterpret, Item 6's own closed policy-approval act.

## 13. Self-approval / cohort-membership downstream gap — unaffected

```
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER:   YES   (unchanged)
SELF_APPROVAL:                               PROHIBITED   (unchanged)
SELF_MEMBERSHIP_APPROVAL:                    NOT_PERFORMED   (unchanged)
SELF_APPROVAL_EXCEPTION_PATH:                UNDEFINED   (unchanged)
ALTERNATE_APPROVAL_PATH:                     UNDEFINED   (unchanged)
```

Selecting Option A does not create the Project Owner's allow-list entry,
does not create cohort membership, does not approve Project Owner
membership, and does not solve the self-approval problem. No backup
approver, second approver, committee, two-person rule, Project Owner
override, delegation, or recusal process is invented by this record.

```
REAL_STAFF_ROSTER:       NOT_CREATED
APPROVED_STAFF_COHORT:   NOT_SELECTED
```

## 14. Item 4 — unaffected

```
ITEM4_STATUS:   NOT_READY
ITEM4_EFFECT:   NONE
```

This mechanism-selection act supplies neither approved cohort size nor
expected command frequency nor minimum meaningful volume.

## 15. EV-B / EV-J — preserved, not advanced

```
EV-B Prerequisite:  EV-A PASS
EV-J Prerequisite:  EV-B PASS; Policy Decision item 6 (§4) resolved
```

Item 6's clause of `EV-J`'s prerequisite was already satisfied before this
record (`STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md`).
This record neither advances nor depends on that fact. Selecting a staff
identity mechanism does not make `EV-B` PASS and does not authorize `EV-J`
collection.

```
EV_B:                          NOT_COLLECTED
EV_J:                          NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:  NOT_AUTHORIZED
```

## 16. External / production boundaries — preserved exactly

```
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

## 17. Decision timestamp

```
STAFF_IDENTITY_MECHANISM_SELECTION_TIMESTAMP:   2026-09-22T22:00:48+00:00
```

Captured from the local system clock at authoring time, truthful and not
backdated to the Project Owner's message.

## 18. Low ledger (reference, unchanged)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

## 19. Non-ledger observations (reference, unchanged, 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

## 20. Source provenance

| Artifact | Role |
|---|---|
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_PACKET.md` §5, §13 | Source of Option A's exact accepted wording and field values; source of the blank decision template this act completes. Not modified. |
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PREPARATION.md` §4, §8, §10, §11, §14 | Primary source for Option A's comparison-table field values and the open prerequisites reconstructed in §11 above. Not modified. |
| `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` | Source of `PROJECT_OWNER` decision authority, verified fresh in §2 above. |
| `docs/observability/STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` | Source of Item 6's closed state and the `EV-J` prerequisite clause it satisfies, reproduced unchanged in §12, §15 above. |
| `services/spring-platform/platform-account/src/main/java/dev/kpssos/platform/account/stage6/StaffCohortPort.java` | Live code verification that the port contract is provider-neutral and unaffected by this selection (§8, §11 above). |
| The Project Owner's verbatim statement, this conversation | `VERIFIED_THIS_SESSION` — §3, read directly, not relayed. |

`docs/architecture/DEFERRED_EXTERNAL_GATES.md` is **not** modified by this
record, for the same reason established throughout this lineage: its
register has no per-row mutable decision-result cell for this decision, and
no source this round required persisting the selection there.
