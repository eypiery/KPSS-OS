# Stage-6 Staff Identity Mechanism — Pre-Implementation Prerequisite Decisions — Formal Decision Record

```
DOCUMENT_TYPE:            FORMAL_PROJECT_OWNER_STAFF_IDENTITY_PRE_IMPLEMENTATION_PREREQUISITE_DECISION_RECORD
DECISION_ACTOR:           PROJECT_OWNER
AI_DECISION_AUTHORITY:    NONE
DECISION_SCOPE:           STAFF_IDENTITY_PRE_IMPLEMENTATION_PREREQUISITES
SOURCE_PREPARATION_HEAD:  53a922804bf0f5234a3d4072d9e379be74b18094
```

This is **not** a preparation, packet, dossier, reassessment, or synthesis
document. It records that the `PROJECT_OWNER` made two actual, formal
pre-implementation prerequisite decisions — `DECISION-1` and `DECISION-2`
— the certified minimum decision set identified by
`STAGE6_STAFF_IDENTITY_MECHANISM_IMPLEMENTATION_PREREQUISITE_DECISION_PREPARATION.md`
§6/§24, and left `BLANK` there pending exactly these acts. It does **not**
implement either decision.

## 1. Authority basis

```
AUTHORITY_MODEL:                EXCLUSIVE_ROLE_BASED_AUTHORITY
DECISION_ROLE:                  PROJECT_OWNER
SOLE_DECISION_AUTHORITY:        YES
CO_APPROVAL:                    NONE
```

Source: `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`
(`SOLE_APPROVAL_ROLE: PROJECT_OWNER`, `CURRENT_ROLE_HOLDER:
CURRENT_PROJECT_OWNER`) and the accepted preparation artifact's own header
(`DECISION_AUTHORITY: PROJECT_OWNER`, `AI_DECISION_AUTHORITY: NONE`).

```
DECISION_AUTHORITY:   VALID
```

## 2. The explicit decision statements (verbatim, directly observed)

**`DECISION1_OWNER_STATEMENT`:**

> "DECISION-1: PERSIST-1 — Platform-owned database-backed managed allow-list
> seçiyorum."

**`DECISION2_OWNER_STATEMENT`:**

> "DECISION-2: Technical write execution authority için delegated
> operational role/capability modelini seçiyorum; Project Owner policy
> approval authority olarak kalacak, doğrudan production writer olmayacak."

Quoted exactly as given by the Project Owner in this session. Not
paraphrased, not expanded, not inferred beyond their own content.
Interpretation follows separately in §5–§6.

## 3. DECISION-1 provenance — verified fresh this round

The accepted preparation artifact §7 defines, verbatim:

> `PERSIST-1`: **platform-owned database-backed managed allow-list** — "A
> database table inside a platform-owned datastore; mutation via
> application code path."

This is an exact match to the Project Owner's statement. `PERSIST-1` is
listed in §7's own comparison table and reproduced in §24's `DECISION-1`
`OPTION_SET`, whose certified scope (per the certified decision-surface
metadata supplied for this round) is **persistence form + logical data
ownership**.

```
DECISION1_PERSIST1_PROVENANCE:   VERIFIED
```

## 4. DECISION-1 completeness — verified fresh this round

The preparation artifact's §8 states, verbatim: *"No ownership is chosen
here. `PERSIST-1`/`PERSIST-2`/`PERSIST-3` (§7) each carry a different
plausible owner shape; `DECISION-1` (§6) resolves both together."*
`PERSIST-1`'s own `Authority` field states its ownership shape exactly:
**"a database table inside a platform-owned datastore"** — this is the
full extent of ownership specificity `PERSIST-1` itself defines. It does
**not** name a specific bounded context, runtime, database instance,
schema, or table.

Selecting `PERSIST-1` therefore resolves both certified components of the
bundled `DECISION-1` — persistence form (database-backed) and logical data
ownership (platform-owned) — to exactly the abstraction level `PERSIST-1`
itself establishes, and no further. No bounded-context name, database
name, schema name, table name, migration number, or deployment topology is
selected, because `PERSIST-1` does not source-define one.

```
DECISION1_COMPLETENESS:   FULLY_RESOLVES_DECISION1
```

## 5. DECISION-2 provenance — verified fresh this round

The preparation artifact §9 / §24 `DECISION-2` `OPTION_SET` defines,
verbatim:

> `WRITE-2`: **Delegated technical execution** — "a separate
> operational/service role or automated path performs writes under an
> owner-approved policy."

The Project Owner's statement — "delegated operational role/capability
modelini seçiyorum... doğrudan production writer olmayacak" — matches
`WRITE-2` exactly: delegated, operational role, and explicitly not a
direct production writer, mirroring `WRITE-1`'s own description ("ties
every mutation to the Project Owner's own access") as the model being
declined. "Capability" is itself source vocabulary — `PLATFORM_ARCHITECTURE.md`
§FTA6's "capability names, the RBAC / ABAC / ReBAC term set" and "platform
/ security account-level capabilities," reproduced in the preparation
artifact §8 — not an invented term.

```
DECISION2_DELEGATED_MODEL_PROVENANCE:   VERIFIED
```

## 6. DECISION-2 completeness — verified fresh this round

The preparation artifact's §9 states, verbatim, of `WRITE-2`: *"a separate
operational/service role or automated path performs writes under an
owner-approved policy"* and *"introducing an additional role/credential
surface (whose provisioning is itself downstream, `EV-D`, §5 P3d)."* The
governance-model choice (delegated vs. direct-owner-executed) is therefore
fully answerable by the Project Owner today; the concrete role name,
service-principal identity, database role, or credential is explicitly
classified `DOWNSTREAM_ONLY_NOT_IMPLEMENTATION_BLOCKER` / provisioning-time
(`EV-D`) by the same accepted source — not part of `DECISION-2` itself.

```
DECISION2_COMPLETENESS:   FULLY_RESOLVES_DECISION2
CONCRETE_ROLE_STILL_OWNER_DECISION:   NO — concrete naming is EV-D / provisioning-time, per accepted source
```

## 7. DECISION-1 result

```
DECISION1:                          MADE
DECISION1_SELECTION:                PERSIST-1
PERSISTENCE_MODEL_SELECTION:        MADE
PERSISTENCE_MODEL:                  Platform-owned database-backed managed allow-list — "a database table inside a platform-owned datastore; mutation via application code path" (exact accepted PERSIST-1 wording)
LOGICAL_DATA_OWNERSHIP_SELECTION:   MADE
LOGICAL_DATA_OWNERSHIP:             platform-owned (exactly the level PERSIST-1 itself establishes — no specific bounded context, runtime, or datastore instance is named by PERSIST-1, so none is recorded here)
```

Not invented, because `PERSIST-1` does not source-define them: a
bounded-context name, a database name, a schema name, a table name, a
migration number, or a deployment topology.

## 8. DECISION-2 result

```
DECISION2:                             MADE
WRITE_AUTHORITY_SELECTION:             MADE
TECHNICAL_WRITE_EXECUTION_MODEL:       Delegated technical execution — "a separate operational/service role or automated path performs writes under an owner-approved policy" (exact accepted WRITE-2 wording)
PROJECT_OWNER_POLICY_APPROVAL_AUTHORITY:   PRESERVED
PROJECT_OWNER_DIRECT_PRODUCTION_WRITER:    NO
CONCRETE_DELEGATED_ROLE_NAME:              NOT_SELECTED — provisioning-time / EV-D, per accepted source §9 (not part of this decision)
```

Not invented: an actual role name, service-principal ID, database role,
credential, UUID, email, account, or deployment principal — none exists in
accepted source, and none is created by this record.

## 9. Authority separation — preserved, kept distinct

```
POLICY_APPROVAL_AUTHORITY:                    PROJECT_OWNER
TECHNICAL_WRITE_EXECUTION_AUTHORITY_MODEL:    DELEGATED ROLE/CAPABILITY (WRITE-2)
RUNTIME_READ_AUTHORITY:                        IMPLEMENTATION DETAIL (unaffected by this record)
CREDENTIAL_AUTHORITY:                          DOWNSTREAM / PROVISIONING DETAIL (EV-D; unaffected by this record)
```

These four remain distinct, per the preparation artifact §9's own
four-way split. `DECISION-2` resolves only the second row.

## 10. Approval → execution model — preserved, not implemented

```
governance approval          (PROJECT_OWNER — Item 6, closed)
 → authorized technical mutation   (delegated role/capability — DECISION-2, model only)
 → effective standing
 → security audit evidence
```

This record creates none of: automatic self-service writes, Project Owner
direct DB writes, unreviewed production mutation, or client-driven
standing changes. The sequence shape is reproduced from the preparation
artifact §10 (itself derived from `EV-J`'s own expected-artifact fields),
not invented here.

## 11. Persistence non-implementation — explicit

```
DATABASE_IMPLEMENTATION:                    NOT_PERFORMED
TABLE_CREATION:                             NOT_PERFORMED
TABLE_NAME:                                 NOT_SELECTED — PERSIST-1 does not canonically name one
SCHEMA_CREATION:                            NOT_PERFORMED
MIGRATION_CREATION:                         NOT_PERFORMED
RLS:                                        NOT_IMPLEMENTED
INDEXES:                                    NOT_IMPLEMENTED
RUNTIME_ADAPTER:                            NOT_IMPLEMENTED
CURRENT_IMPLEMENTED_STAFF_IDENTITY_SOURCE:  ABSENT
MECHANISM_IMPLEMENTATION:                   NOT_PERFORMED
```

Selecting `PERSIST-1` and `WRITE-2` as governance/architecture models does
not, by itself, create, deploy, or provision anything.

## 12. Self-membership — unaffected

```
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER:   YES   (unchanged)
SELF_APPROVAL:                               PROHIBITED   (unchanged)
SELF_MEMBERSHIP_APPROVAL:                    NOT_PERFORMED   (unchanged)
SELF_APPROVAL_EXCEPTION_PATH:                UNDEFINED   (unchanged)
ALTERNATE_APPROVAL_PATH:                     UNDEFINED   (unchanged)

SELF_MEMBERSHIP_PATH_REQUIRED_FOR_EMPTY_MECHANISM_IMPLEMENTATION:   NO
SELF_MEMBERSHIP_PATH_REQUIRED_BEFORE_NON_OWNER_REAL_ENTRY:          NO
SELF_MEMBERSHIP_PATH_REQUIRED_BEFORE_PROJECT_OWNER_ENTRY:           YES
```

`DECISION-1` and `DECISION-2` do not solve the Project Owner self-membership
path. No backup approver, second approver, committee, two-person rule,
Project Owner override, delegation, or recusal process is invented by this
record.

## 13. Revocation — preserved, not implemented

```
revocation requirement:   FIXED
revocation mechanics:     IMPLEMENTATION DETAIL, once PERSIST-1/WRITE-2 are concretely wired

REVOCATION_POLICY_REQUIRED_BEFORE_EMPTY_IMPLEMENTATION:      NO
REVOCATION_POLICY_REQUIRED_BEFORE_FIRST_REAL_ENTRY:          YES
```

No TTL, no SLA, and no revocation mechanism is chosen or implemented by
this record.

## 14. Audit / cache / runtime — preserved, not implemented

```
SECURITY_AUDIT:          distinct from observability (§O44 lock, unaffected)
AUDIT_IMPLEMENTATION:    architecture / implementation detail (unaffected)
RUNTIME_ADAPTER:         implementation detail (unaffected)
CACHE_MODEL:             implementation detail after governance (unaffected)
CACHE_SELECTION:         NOT_MADE
```

The preparation artifact's own observation that a `NO_CACHE`
implementation is *achievable* without a fresh owner ruling (§14 of that
document) is **not** converted here into an owner-selected `NO_CACHE`
policy. No cache model is selected by this record.

## 15. Item 6 — unaffected, remains closed

```
ITEM6_POLICY_DECISION:   MADE
ITEM6_APPROVED:          YES
ITEM6_RESOLVED:          YES
POLICIES_APPROVED:       2 / 8
POLICIES_RESOLVED:       2 / 8
```

`DECISION-1` and `DECISION-2` are pre-implementation prerequisite
decisions for the already-selected staff identity mechanism — they are not
new Policy Decision Register items and do not change the 8-item count.

## 16. Item 4 — unaffected

```
ITEM4_STATUS:   NOT_READY
ITEM4_EFFECT:   NONE
```

Neither decision supplies approved cohort size, expected command
frequency, or minimum meaningful volume.

## 17. EV-B / EV-J — preserved, not advanced

```
EV_B:                          NOT_COLLECTED
EV_J:                          NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:  NOT_AUTHORIZED
```

No external evidence collection is authorized by these decisions.

## 18. External / production boundaries — preserved exactly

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

## 19. Current-state surface review

Searched this round, fresh, for active occurrences of `PERSISTENCE_MODEL:`,
`LOGICAL_DATA_OWNERSHIP_SELECTION:`, `WRITE_AUTHORITY_SELECTION:`,
`MINIMUM_PRE_IMPLEMENTATION_PROJECT_OWNER_DECISIONS`, `DECISION-1`,
`DECISION-2` across `docs/observability/`.

- `STAGE6_POLICY_APPROVAL_DOSSIERS.md`: **zero matches** for any of these
  terms — the dossier's own `ITEM6_DOSSIER_STATUS` block tracks
  `STAFF_IDENTITY_SELECTION` (the mechanism choice, updated in a prior
  round) but never acquired fields for these prerequisite decisions, so
  nothing there is stale.
- `STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_RECORD.md` §10
  ("Implementation status") contains `PERSISTENCE_MODEL: NOT_SELECTED` —
  this is that record's own point-in-time status block, reporting the
  state *as of the Option-A mechanism-selection act it recorded*, matching
  the established pattern across this entire lineage (each decision record
  is an append-only act; later facts are recorded in new records, not by
  editing prior ones — e.g. the Item 6 governance-model and actual-approver
  records were never edited by the later full-approval record). It is not
  treated as a perpetually-live field, and editing it would break that
  established convention. Left unchanged.

```
CURRENT_STATE_MUTATION_REQUIRED:   NO
```

## 20. Preparation artifact immutability

```
PREPARATION_PACKET_MUTATION:   NO
```

`STAGE6_STAFF_IDENTITY_MECHANISM_IMPLEMENTATION_PREREQUISITE_DECISION_PREPARATION.md`
remains the accepted, blank preparation packet. Its `OWNER_SELECTION` /
`OWNER_RATIONALE` / `OWNER_TIMESTAMP` fields are not filled in retroactively
— the decisions they anticipated are recorded here instead, in a new,
separate, append-only record.

## 21. Dossier review

```
DOSSIER_MUTATION_REQUIRED:   NO
```

Per §19 above: `STAGE6_POLICY_APPROVAL_DOSSIERS.md` contains no active
field for either prerequisite decision. Nothing there becomes stale or
contradictory as a result of this record.

## 22. Pre-implementation decision set status

The certified minimum Project Owner pre-implementation decision set for
the Option A staff identity mechanism — `DECISION-1` (persistence form +
logical data ownership) and `DECISION-2` (technical write execution
authority) — has now been answered by explicit, verified, source-faithful
Project Owner acts (§7–§8 above).

This means: the owner prerequisite choices this specific decision set
required are complete. It does **not** mean implementation has begun, and
it does not mean implementation is automatically authorized beyond what
governance already permits (§23 below).

## 23. Implementation authorization boundary

Distinguishing four distinct facts, verified fresh against source rather
than assumed:

```
OWNER_PREREQUISITES_COMPLETE:        YES   (§22 above)
IMPLEMENTATION_EXECUTED:             NO
EXTERNAL_EVIDENCE_AUTHORIZED:        NO
PRODUCTION_AUTHORIZED:               NO
```

The preparation artifact's own §19 ("Environment / production boundaries")
and §26 ("Next safe actions by decision outcome") already establish that
local implementation work — building a real `StaffCohortPort` adapter and
its write path, entirely with synthetic/test identities — sits within an
already-existing, already-authorized local/non-production boundary
(`Stage6AccountCommandService`'s own proven `composition-absent`
production posture; `DEFERRED_EXTERNAL_GATES.md`'s `EV-A`…`EV-J`
structure). No other unresolved Project Owner decision blocks
*empty-mechanism* local implementation: the only remaining open item in
the certified decision surface — Project Owner self-membership (§12 above)
— is verified, fresh, to not gate this path (`EV-B`'s own STOP condition
requires synthetic identities only, never real ones, during mechanism
verification).

```
LOCAL_IMPLEMENTATION_ROUND_ELIGIBLE:   YES
```

This record does **not** itself authorize that future round — eligibility
is a factual finding about what governance already permits, not a grant of
authorization by this document (§18, §24 below).

## 24. Low ledger (reference, unchanged, exact 5)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

## 25. Non-ledger observations (reference, unchanged, exact 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

## 26. Decision timestamp

```
PRE_IMPLEMENTATION_PREREQUISITE_DECISION_TIMESTAMP:   2026-09-22T22:37:17+00:00
```

Captured from the local system clock at authoring time, truthful and not
backdated to the Project Owner's message.

## 27. Non-authorization boundaries

```
AI_RECORDS_DECISION:                    YES
AI_DECISION_AUTHORITY:                  NONE
DELEGATION:                             NONE
DECISION_ACTOR:                         PROJECT_OWNER

IMPLEMENT_CODE:                         NONE
WRITE_SCHEMA:                           NONE
WRITE_MIGRATION:                        NONE
DATABASE_CREATION:                      NONE
TABLE_CREATION:                         NONE
TABLE_NAMING:                           NONE
PRODUCTION_ROLE_CREATION:               NONE
CREDENTIAL_CREATION:                    NONE
RUNTIME_ADAPTER_CREATION:               NONE
REAL_ROSTER_CREATION:                   NONE
COHORT_CREATION:                        NONE
MEMBERSHIP_GRANT:                       NONE
SELF_MEMBERSHIP_APPROVAL:               NONE
SELF_APPROVAL_EXCEPTION_DEFINITION:     NONE
EV_B_COLLECTION:                        NONE
EV_J_COLLECTION:                        NONE
EXTERNAL_EVIDENCE_AUTHORIZATION:        NONE
CANARY_AUTHORIZATION:                   NONE
CUTOVER_AUTHORIZATION:                  NONE
M8_ADVANCEMENT:                         NONE

MERGE:                                  NOT_AUTHORIZED
PUSH:                                   NOT_AUTHORIZED
```

## 28. Source provenance

| Artifact | Role |
|---|---|
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_IMPLEMENTATION_PREREQUISITE_DECISION_PREPARATION.md` §6–§9, §24 | Source of `PERSIST-1`/`WRITE-2`'s exact accepted wording, the certified `DECISION-1`/`DECISION-2` bundling, and the blank decision template this act completes. Not modified. |
| `docs/architecture/PLATFORM_ARCHITECTURE.md` §FTA6, §FTA7, §O44 | Source of the open logical-ownership question and the audit/observability separation, reproduced unchanged from the preparation artifact's own citations. |
| `docs/observability/STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` | Source of `PROJECT_OWNER` decision authority, verified fresh in §1 above. |
| `docs/observability/STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` | Source of Item 6's closed state, reproduced unchanged in §15 above. |
| `docs/observability/STAGE6_POLICY_APPROVAL_DOSSIERS.md` | Searched fresh this round for active prerequisite-decision fields; none found (§19, §21 above). Not modified. |
| `docs/observability/STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_RECORD.md` | Searched fresh this round; its own point-in-time `PERSISTENCE_MODEL` field is a historical snapshot, not an active surface (§19 above). Not modified. |
| `services/spring-platform/platform-account/.../StaffCohortPort.java`, `Stage6AccountCommandService.java` | Confirms the port contract and the `composition-absent` production posture, unaffected by this record (§11, §23 above). |
| The Project Owner's verbatim statements, this conversation | `VERIFIED_THIS_SESSION` — §2, read directly, not relayed. |
