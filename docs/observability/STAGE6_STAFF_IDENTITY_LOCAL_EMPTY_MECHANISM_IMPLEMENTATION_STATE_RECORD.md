# Stage-6 Staff Identity Mechanism — Local Empty-Mechanism Implementation — Certified State Record

```
DOCUMENT_TYPE:                      CERTIFIED_LOCAL_IMPLEMENTATION_STATE_RECORD
ARTIFACT_AUTHORITY:                 ACCEPTED_IMPLEMENTATION_STATE_RECORD
PURPOSE:                            POST_CERTIFICATION_LOCAL_IMPLEMENTATION_STATE_RECORDING
SOURCE_ACCEPTED_IMPLEMENTATION_HEAD: 34ab7abfa3842fe05ae0bbf704cc507d4559f20b
SOURCE_FINAL_CERTIFICATION_STATUS:  PASS_CLOSED
AI_DECISION_AUTHORITY:              NONE
PRODUCTION_AUTHORITY:               NONE
EXTERNAL_CERTIFICATION_AUTHORITY:   NONE
```

This document records, for future rounds, the accepted post-certification
state of the local, empty-mechanism staff identity implementation. It makes
no decision, reopens nothing, and authorizes nothing. Every fact below is
reproduced from the accepted implementation commit and its final
certification — not reinterpreted, not extended.

## 1. Accepted lineage

```
ACCEPTED_OVERALL_LINEAGE_HEAD:                                                  34ab7abfa3842fe05ae0bbf704cc507d4559f20b
ACCEPTED_STAFF_IDENTITY_LOCAL_EMPTY_MECHANISM_IMPLEMENTATION_HEAD:              34ab7abfa3842fe05ae0bbf704cc507d4559f20b
ACCEPTED_STAFF_IDENTITY_LOCAL_EMPTY_MECHANISM_IMPLEMENTATION_ARCHITECTURE_SECURITY_CERTIFICATION_HEAD: 34ab7abfa3842fe05ae0bbf704cc507d4559f20b

ACCEPTED_STAFF_IDENTITY_LOCAL_IMPLEMENTATION_PREPARATION_HEAD:            0651553fd8731681d14c2ce52ca30191b320839e
ACCEPTED_STAFF_IDENTITY_LOCAL_IMPLEMENTATION_PREPARATION_REMEDIATION_HEAD: 0651553fd8731681d14c2ce52ca30191b320839e
ACCEPTED_STAFF_IDENTITY_PRE_IMPLEMENTATION_PROJECT_OWNER_DECISIONS_HEAD:  f460e400ac5e45d448fe338df12fe27a15c50849
ACCEPTED_STAFF_IDENTITY_IMPLEMENTATION_PREREQUISITE_PREPARATION_HEAD:     53a922804bf0f5234a3d4072d9e379be74b18094
ACCEPTED_DOSSIER_HEAD:                                                    3b6b0bc981494d404abf6733831bc5d673623771
```

The local staff identity mechanism implementation at `34ab7ab` is
**ACCEPTED** — not a candidate, not pending review. Every historical
accepted head above is preserved exactly and is not revised by this record.

## 2. What is IMPLEMENTED locally (A)

```
LOCAL_EMPTY_MECHANISM_IMPLEMENTATION:   PASS / CLOSED
LOCAL_IMPLEMENTATION_STATUS:            IMPLEMENTED_AND_CERTIFIED
LOCAL_IMPLEMENTATION_DESIGN:            CERTIFIED

CANONICAL_BOUNDED_CONTEXT_OWNER:        Account Lifecycle
SCHEMA:                                 account_lifecycle
RUNTIME_ROLE:                           kpss_account_lifecycle_app
MIGRATION:                              V008__account_lifecycle_staff_allowlist.sql
STAFF_ALLOWLIST_TABLE:                  account_lifecycle.staff_allowlist_entry
STAFF_ALLOWLIST_HISTORY_TABLE:          account_lifecycle.staff_allowlist_transition
CONTEXT_OUTBOX_TABLE:                   account_lifecycle.outbox
CORE_WRITE_CAPABILITY:                  StaffAllowlistRepository / PostgresStaffAllowlistRepository
RUNTIME_ADAPTER:                        PostgresStaffCohortPort
TRANSACTIONAL_OUTBOX_MODEL:             MANDATORY_ATOMIC
OUTBOX_RELAY:                           NOT_IMPLEMENTED / DEFERRED
CACHE_MODEL:                            NO_CACHE
CANONICAL_IDENTITY:                     JWT `sub` UUID
```

## 3. What is CERTIFIED locally (B)

```
SECURITY_DEFINER_MODEL:        HARDENED_SOURCE_FAITHFUL
RAW_DML_RUNTIME_MODEL:         DENIED
TRANSACTIONAL_OUTBOX_MODEL:    MANDATORY_ATOMIC
OUTBOX_FAILURE_ROLLBACK:       REAL_POSTGRES_VERIFIED
CAS_CONCURRENCY_MODEL:         SAFE
RUNTIME_ADAPTER_MODEL:         FAIL_CLOSED_FAITHFUL
CACHE_MODEL:                   NO_CACHE_FAITHFUL
PRODUCTION_ACTIVATION_MODEL:   COMPOSITION_ABSENT
SYNTHETIC_ONLY_MODEL:          VERIFIED
```

Certified means: independently re-derivable from the accepted commit's own
source, migration, and real-execution test evidence (§9 below) — not a
claim resting on this document's own authority.

## 4. What remains ABSENT (C)

```
PRODUCTION_WIRING:                          ABSENT
CURRENT_PRODUCTION_STAFF_IDENTITY_SOURCE:   ABSENT
```

Local implementation existing and being certified is **not** the same fact
as a production-active source existing. No Spring bean, no
`AccountLifecycleModule` wiring, no HTTP surface, no scheduler, and no
relay connects this mechanism to production traffic. Precisely:

```
LOCAL IMPLEMENTATION != PRODUCTION ACTIVATION
LOCAL IMPLEMENTATION != REAL STAFF ROSTER
LOCAL IMPLEMENTATION != APPROVED COHORT
LOCAL IMPLEMENTATION != EXTERNAL CERTIFICATION
LOCAL IMPLEMENTATION != STAGE6 ENTRY AUTHORIZATION
LOCAL IMPLEMENTATION != M8 ADVANCEMENT
```

## 5. What remains NOT AUTHORIZED (D)

```
REAL_STAFF_ENTRY:                       NOT_AUTHORIZED
PROJECT_OWNER_ENTRY:                    NOT_AUTHORIZED
REAL_STAFF_ROSTER:                      NOT_CREATED
APPROVED_STAFF_COHORT:                  NOT_SELECTED
PROJECT_OWNER_DIRECT_PRODUCTION_WRITER: NO
EXTERNAL_EVIDENCE_COLLECTION:           NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:    NOT_AUTHORIZED
PRODUCTION_CUTOVER:                     NOT_AUTHORIZED
WRITER_SWITCH:                          NONE
TARGET_AUTHORITY:                       NOT_AUTHORIZED
LEGACY_READ_ONLY:                       NOT_AUTHORIZED
LEGACY_RETIRED:                         NOT_AUTHORIZED
```

## 6. Candidate-specific Low finding (E)

```
CANDIDATE_SPECIFIC_SUPPLEMENTAL_LOW_COUNT: 1
CANDIDATE_SPECIFIC_SUPPLEMENTAL_LOW:       STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
CLASSIFICATION:                            CANDIDATE_SPECIFIC_SUPPLEMENTAL_LOW
STATUS:                                    OPEN / NON_BLOCKING_LOCAL_IMPLEMENTATION_FINDING
```

Factual meaning, recorded narrowly, no speculative remediation:

- the runtime role can execute `reconcile_staff_allowlist_privileges()`;
- revoking `EXECUTE` on only one of the two staff-mutation primitives
  (`grant_staff_allowlist_standing` / `revoke_staff_allowlist_standing`)
  can be restored by the runtime role's own reconciliation call, or by an
  application restart, as long as the runtime role still holds `EXECUTE`
  on the reconciler itself;
- revoking `EXECUTE` on the reconciler, or disabling the runtime role's
  login, both produce fail-closed containment — the runtime role cannot
  restore itself past either of those two boundaries;
- the reconciler's own fixed body cannot expand privilege beyond its
  canonical baseline (`SELECT` on the three new objects, `EXECUTE` on the
  two primitives and itself) — arbitrary privilege escalation is not
  possible through it;
- direct raw DML on any of the three new tables remains denied regardless
  of reconciler state;
- the mechanism remains composition-absent in production regardless of
  reconciler state.

This finding is **NON-BLOCKING** for the accepted local implementation. It
is not closed by this record, and it is not inserted into the historical
Low ledger (§7).

```
CANDIDATE_SPECIFIC_SUPPLEMENTAL_LOW:   SEPARATE_FROM_HISTORICAL_LOW_LEDGER
```

## 7. Historical Low ledger — unchanged (F)

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

**OPEN (3):**

1. `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`
2. `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`
3. `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`

**CLOSED (2):**

4. `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
5. `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

The historical ledger total remains **5**, not 6. The candidate-specific
supplemental Low (§6) is tracked separately and is never summed into this
historical count.

## 8. Non-ledger observations — unchanged (G)

```
NON_LEDGER_COUNT: 6
```

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

No observation above is closed, narrowed, or reclassified by this
state-recording round.

## 9. Local technical qualification evidence

```
FULL_TEST_RESULT:       PASS_REAL_EXECUTION
TOTAL_TESTS:            581
FAILURES:               0
ERRORS:                 0
SKIPPED:                0
DB_INTEGRATION_MODEL:   REAL_POSTGRES
POSTGRES_VERSION:       17
JAVA_TOOLCHAIN_MODEL:   JDK21_VERIFIED
```

This is **local technical qualification evidence** — a real `mvn verify`
across the `platform-foundation` / `platform-account` / `platform-app`
reactor, against a real PostgreSQL 17 container, on a real JDK 21
toolchain. It is **not** external certification evidence, and it is **not**
`EV-B` or `EV-J` — those remain distinct, hosted-environment,
independently-reviewed evidentiary categories (§11) that this local suite
cannot satisfy by definition, regardless of how thorough it is.

## 10. Policy state — unchanged

```
ITEM6_POLICY_DECISION:   MADE
ITEM6_APPROVED:          YES
ITEM6_RESOLVED:          YES
POLICIES_APPROVED:       2 / 8
POLICIES_RESOLVED:       2 / 8
ITEM4_STATUS:            NOT_READY
ITEM4_EFFECT:            NONE
```

No other policy item is inferred resolved merely because this
implementation exists. Items 1, 2, 3, 4, 7, and 8 remain exactly as the
accepted dossier (`STAGE6_POLICY_APPROVAL_DOSSIERS.md`) states them.

## 11. Identity / cohort state — unchanged

```
REAL_STAFF_ENTRY:               NOT_AUTHORIZED
PROJECT_OWNER_ENTRY:            NOT_AUTHORIZED
REAL_STAFF_ROSTER:              NOT_CREATED
APPROVED_STAFF_COHORT:          NOT_SELECTED
SELF_MEMBERSHIP_APPROVAL:       NOT_PERFORMED
SELF_APPROVAL:                  PROHIBITED
SELF_APPROVAL_EXCEPTION_PATH:   UNDEFINED
ALTERNATE_APPROVAL_PATH:        UNDEFINED
```

## 12. External evidence state — unchanged

```
EV_B:                          NOT_COLLECTED
EV_J:                          NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:  NOT_AUTHORIZED
EXTERNAL_CERTIFIED:            NO / DEFERRED
```

The 581 real-Postgres tests recorded in §9 are not, and are not claimed to
be, `EV-B` or `EV-J` evidence. `EV-B`'s own prerequisite (`EV-A` PASS —
a real deployed target) is not satisfied by a local Testcontainers
database, and `EV-B`'s own scope (a real, hosted, independently-reviewed
adapter verification) is a materially different activity from this local
suite.

## 13. Production / M8 state — unchanged

```
REAL_STAGE6_PRODUCTION_STAFF_CANARY:   NOT_AUTHORIZED
PRODUCTION_CUTOVER:                    NOT_AUTHORIZED
WRITER_SWITCH:                         NONE
ACCOUNT_LIFECYCLE_M8:                  LEGACY_AUTHORITY
TARGET_AUTHORITY:                      NOT_AUTHORIZED
LEGACY_READ_ONLY:                      NOT_AUTHORIZED
LEGACY_RETIRED:                        NOT_AUTHORIZED
targetProvisioned:                     false
```

## 14. Next unresolved governance category (identified, not executed)

Freshly derived from the accepted dossier (`STAGE6_POLICY_APPROVAL_DOSSIERS.md`
§8), the external evidence runbook, and current policy counts — not invented,
not selected, not authorized by this record:

```
NEXT_SOURCE_BACKED_CATEGORY: POLICY_ITEM_7_WRITER_FENCING_MECHANISM_SELECTION
```

**Policy Item 7 — legacy staff-account writer-fencing mechanism** remains
`POLICY7_MECHANISM_SELECTION: UNRESOLVED`, dossier readiness
`NEEDS_EXTERNAL_EVIDENCE`. Per the dossier's own §8 "CURRENT BLOCKERS": no
mechanism is chosen, and a fact about the real legacy Supabase suspension
path's internal implementation is not yet established locally
(`EXTERNAL_PREEXECUTION_REQUIRED`) — this fact-finding step is itself a
prerequisite to evaluating the §M35 mechanism menu, independent of and not
gated by this round's local staff-allow-list implementation, `EV-B`/`EV-J`
collection, Item 4, or the Project Owner self-approval gap.

This record does not select a mechanism, does not commission the
fact-finding step, and does not authorize `EV-H` or any other external
evidence category. It identifies the category only.

## 15. Explicit non-alterations

This state-recording round did not, and does not:

```
DECISION-1:                       UNCHANGED
DECISION-2:                       UNCHANGED
STAFF_IDENTITY_SELECTION:         UNCHANGED (Option A)
ITEM6:                            UNCHANGED (MADE / YES / YES)
IMPLEMENTATION_DESIGN:            UNCHANGED (CERTIFIED)
IMPLEMENTATION_CERTIFICATION:     UNCHANGED (PASS / CLOSED)
CANDIDATE_SPECIFIC_LOW_SEVERITY:  UNCHANGED (OPEN, Low, non-blocking)
REAL_COHORT:                      NOT SELECTED
STAFF_MEMBER:                     NOT SELECTED
SELF_APPROVAL_EXCEPTION:          NOT DEFINED
REAL_ENTRY:                       NOT AUTHORIZED
EV_COLLECTION:                    NOT AUTHORIZED
STAGE6_CANARY:                    NOT AUTHORIZED
WRITER_FENCING_SELECTION:         NOT MADE
M8:                               NOT ADVANCED
PRODUCTION_WIRING:                NOT AUTHORIZED
```
