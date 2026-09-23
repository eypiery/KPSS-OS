```
DOCUMENT_TYPE: FORMAL_PROJECT_OWNER_POLICY7_TECHNICAL_EXECUTOR_IDENTIFICATION_AND_EXECUTION_SESSION_PREPARATION_DECISION_RECORD
ARTIFACT_AUTHORITY: PROJECT_OWNER_DECISION_RECORD
POLICY_ITEM: 7
DECISION_SCOPE: POLICY7_F1_F11_TECHNICAL_EXECUTOR_IDENTIFICATION_AND_EXECUTION_SESSION_PREPARATION
SOURCE_ACCEPTED_HEAD: 632dc6248a6398b3e3b5825c83a0f5192e5b3fd0
DECISION_ACTOR: PROJECT_OWNER
PROJECT_OWNER_EXECUTOR_SELECTION: MADE
TECHNICAL_EXECUTOR_SELECTION: MADE
CONCRETE_TECHNICAL_EXECUTOR: CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTION_SESSION_PREPARATION: PREPARED
EXECUTION_SESSION_STARTED: NO
AI_POLICY_DECISION_AUTHORITY: NONE
PRODUCTION_AUTHORITY: NONE
```

# Stage 6 — Policy Item 7 — Technical Executor Identification and Execution Session Preparation — Decision Record

## §0. Authority and scope

This document records a Project Owner decision naming a concrete technical
executor for the already-authorized Policy Item 7 F1–F11 read-only
fact-finding execution, and prepares the boundaries that execution session
must observe. It is not itself an execution log — no external system has
been contacted, no credential has been used, and no fact has been collected
in this round or any prior round. It does not select the Policy7
writer-fencing mechanism, does not authorize `EV-H`, and does not change
production wiring, the writer switch, or M8 account-lifecycle authority.

**On what "naming an executor" does and does not do.** A governance document
cannot itself grant technical access — no file in this repository can hand
the named executor a credential, a login session, or a database connection.
Naming `CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR` here records the Project Owner's
*intent* for who should carry out the already-approved read-only steps. The
actual gating event is still whatever credentials or access the Project
Owner provides at the time a real execution round runs — and per §13/§16
below, that round's fail-closed rules apply regardless of what this record
says, and the named executor retains discretion to stop, question, or
decline any step that does not clearly fit inside the approved ceiling.

**Provenance note.** As with the prior round's Project Owner authorization
decision, the phrase attributed to the Project Owner in this round's
instruction ("Claude executor, onaylıyorum") was self-asserted inside an
externally-supplied instruction script rather than stated independently in
the operating chat. It was not accepted at face value; it was independently
confirmed by direct question-and-answer with the Project Owner in the
operating session before this file was written.

## §1. Accepted lineage

```
OVERALL_LINEAGE_HEAD (accepted):                         632dc6248a6398b3e3b5825c83a0f5192e5b3fd0
POLICY7_EXECUTION_AUTHORIZATION_DECISION_HEAD:           632dc6248a6398b3e3b5825c83a0f5192e5b3fd0 (PASS/ACCEPTED)
EXPECTED_PARENT_FOR_THIS_ROUND:                          632dc6248a6398b3e3b5825c83a0f5192e5b3fd0
MAIN (untouched):                                        2922cadccd248176e8a39d4c8d8c642f8aedadb7
PROJECT_OWNER_DECISION:                                  MADE
EXECUTION_AUTHORIZATION:                                 AUTHORIZED
```

## §2. Project Owner executor-selection statement

The Project Owner reviewed the open question left by Decision F (permit,
but do not name, a bounded delegated technical executor — recorded in
`STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_PROJECT_
OWNER_EXECUTION_AUTHORIZATION_DECISION_RECORD.md` §8/§13) and elected to name
`CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR` as the concrete executor for this
specific Policy7 F1–F11 execution round only.

```
DECISION_A: YES   (F1_F11_READ_ONLY_FACT_FINDING_EXECUTION)
DECISION_B: YES   (READ_ONLY_PROVIDER_AUTHENTICATION)
DECISION_C: YES   (POSTGRES_METADATA_ONLY_CATALOG_ACCESS)
DECISION_D: YES   (DEPLOYMENT_SERVERLESS_INVENTORY_READ_ACCESS)
DECISION_E: YES   (INTERNAL_OPERATIONAL_DOCUMENTATION_READ_ACCESS)
DECISION_F: YES   (BOUNDED_DELEGATED_TECHNICAL_EXECUTOR_FOR_THIS_POLICY7_FACT_FINDING_EXECUTION)
```

These six decisions are unchanged by this round — carried forward exactly
from the accepted head. This round changes only executor-selection state:

```
TECHNICAL_EXECUTOR_SELECTION:      NOT_MADE  ->  MADE
CONCRETE_TECHNICAL_EXECUTOR:       NOT_SELECTED  ->  CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTOR_SELECTION_ACTOR:          PROJECT_OWNER
EXECUTOR_SELECTION_SCOPE:          THIS_POLICY7_F1_F11_EXECUTION_ROUND_ONLY
EXECUTOR_SELECTION_PERSISTENCE:    NON_GENERALIZABLE_OUTSIDE_THIS_EXECUTION_ROUND
```

## §3. Concrete executor identity

```
EXECUTOR_ID:                          CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTOR_CLASS:                       LOCAL_AI_ASSISTED_TECHNICAL_EXECUTOR
EXECUTOR_ROLE:                        POLICY7_F1_F11_READ_ONLY_FACT_FINDING_EXECUTOR
EXECUTOR_SCOPE:                       THIS_POLICY7_EXECUTION_ROUND_ONLY
```

This selection does not generalize: it is not a standing role, not a
persistent production identity, and does not carry over to any other policy
item, any other repository task, or any future Policy7 round without a
fresh, separately confirmed Project Owner decision.

## §4. Executor authority boundaries

```
EXECUTOR_DECISION_AUTHORITY:              NONE
EXECUTOR_POLICY_APPROVAL_AUTHORITY:       NONE
EXECUTOR_SCOPE_EXPANSION_AUTHORITY:       NONE
EXECUTOR_CREDENTIAL_OWNERSHIP:            NONE
EXECUTOR_SECRET_RETENTION_AUTHORITY:      NONE
EXECUTOR_WRITE_AUTHORITY:                 NONE
EXECUTOR_EV_H_AUTHORITY:                  NONE
EXECUTOR_WRITER_SWITCH_AUTHORITY:         NONE
EXECUTOR_M8_AUTHORITY:                    NONE
EXECUTOR_POLICY_DECISION_AUTHORITY:       NONE
EXECUTOR_PRODUCTION_AUTHORITY:            NONE
```

The executor performs mechanical, bounded, read-only technical collection
only, strictly within the ceiling already certified in the accepted
preparation and authorization documents. It does not decide governance
outcomes, does not resolve Policy Item 7, and does not hold or retain any
credential beyond the minimum needed for a single approved read, for the
duration of a single approved step.

## §5. Execution-session mode

```
EXECUTION_SESSION_MODE:              ISOLATED_BOUNDED_READ_ONLY_SESSION
SESSION_PURPOSE:                     POLICY7_F1_F11_READ_ONLY_FACT_FINDING
SESSION_FACT_SCOPE:                  F1_THROUGH_F11_ONLY
SESSION_SYSTEM_SCOPE:                SYS_1_THROUGH_SYS_5_ONLY
SESSION_PERMISSION_CEILING:          READ_ONLY_METADATA_ONLY
SESSION_POLICY_DECISION_AUTHORITY:   NONE
SESSION_PRODUCTION_AUTHORITY:        NONE
SESSION_WRITER_AUTHORITY:            NONE
EXECUTION_SESSION_PREPARATION:       PREPARED
EXECUTION_SESSION_STARTED:           NO
```

## §6. Fact scope F1–F11

Unchanged from the certified runbook and every prior Policy7 record read
this round:

```
F1, F2, F3, F4, F5, F6, F7, F8, F9, F10, F11 — no other fact ID is in scope.
```

## §7. System scope SYS-1..SYS-5

```
SYS-1  Supabase project console (configuration/dashboard/IAM)         F1, F2, F5
SYS-2  Supabase-hosted Postgres (metadata catalogs only)              F3, F4, F6(DB), F7(DB)
SYS-3  Deployment/serverless/cron inventory                           F8, F9, F10
SYS-4  Vendor public documentation / Supabase support channel         F1, F2, F5, F6
SYS-5  Internal operational runbooks / process documentation          F7, F10
```

No system outside SYS-1 through SYS-5 is in scope. None is added by this
round.

## §8. Access classes

Preserved exactly, the accepted seven — no additional class is invented:

```
PUBLIC_DOCUMENTATION_READ
LOCAL_CONFIGURATION_READ
PROVIDER_METADATA_READ
DATABASE_METADATA_READ
ORGANIZATIONAL_PROCESS_READ
DEPLOYMENT_METADATA_READ
ARCHITECTURE_COMPARISON_READ
```

## §9. Provider authentication model

This round does not obtain credentials, log in to any provider, or connect
to any remote system. For a future execution round:

```
1. Use only an already-approved least-privilege authentication mechanism.
2. If only Owner/Admin/write-capable access is available: STOP.
3. If service_role is required: STOP.
4. If a secret value must be exposed to the executor: STOP.
5. If credentials would need to be copied into chat, logs, files, prompts,
   Git, or evidence: STOP.
6. If provider authentication cannot be completed without exceeding the
   accepted ceiling: mark affected facts BLOCKED_PERMISSION.
7. No new privileged credential is invented or provisioned by this round.
```

## §10. PostgreSQL metadata model

Allowed, if and when a future round executes:

```
pg_roles
information_schema.role_table_grants
information_schema.routine_privileges
pg_proc metadata
pg_namespace metadata
pg_class metadata
ACL/grant metadata
```

Prohibited, unconditionally:

```
business table rows, auth.users rows, staff rows, account rows,
user identities, DML, DDL, function invocation with side effects
```

## §11. Deployment/serverless inventory model

Allowed:

```
project configuration metadata, deployment inventory, function inventory,
cron/scheduled-job metadata, build/deployment identifiers,
environment-variable NAMES and SCOPES only
```

Prohibited:

```
environment-variable VALUES, tokens, connection strings, JWTs, private keys
```

## §12. Internal documentation model

Allowed only information required to answer F7 and F10, drawn from existing
internal runbooks/process documents. Does not authorize collecting real
staff identity, personal data, unrelated operational secrets, or customer
data. Unrelated sensitive material in a reviewed document must be redacted
per the certified runbook's redaction rule — only the minimal F7/F10
metadata is retained.

## §13. Credential and secret handling

```
CREDENTIAL_OBTAINED_THIS_ROUND:         NO
PROVIDER_LOGIN_PERFORMED_THIS_ROUND:    NO
```

Fail-closed rules that bind any future execution round regardless of this
record's existence:

```
- Never persist a secret value in evidence, chat, logs, files, or Git.
- Never accept a credential broader than the minimum this document's
  matrix requires for the specific fact being collected.
- If a required action would expose, log, or copy a secret: STOP.
- If a credential's scope is ambiguous or cannot be confirmed narrow
  enough: STOP and ask, rather than proceed and redact after the fact.
```

## §14. Service-role prohibition

```
SERVICE_ROLE_REQUIRED:                 NO
SERVICE_ROLE_USE_AUTHORIZED:           NO
SERVICE_ROLE_SECRET_ACCESS_AUTHORIZED: NO
```

If a future round unexpectedly finds a viewer/metadata-only role
insufficient for any fact, that is a STOP and a `BLOCKED_SCOPE` outcome for
that fact — never an in-round escalation to `service_role` or any other
elevated role.

## §15. Human-interactive authentication possibility

```
HUMAN_INTERACTIVE_AUTHENTICATION_MODEL: POSSIBLE_IF_REQUIRED_AND_WITHIN_APPROVED_CEILING
```

If a future provider login requires the human Project Owner to authenticate
interactively while the executor operates only within the resulting bounded
read-only session, that is recorded here as a possible mechanism only — not
authorized or performed by this round. This does not change the named
executor (`CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR`) or expand its authority.

## §16. Fail-closed STOP conditions

A future execution round must STOP immediately if any of the following
occurs, and must report the stop rather than work around it:

```
1.  A required surface exceeds approved SYS-1..SYS-5.
2.  A fact outside F1–F11 becomes necessary.
3.  Write permission is required.
4.  Admin/Owner privilege is required.
5.  service_role is required.
6.  Secret value exposure is required.
7.  Real-user row inspection is required.
8.  Real staff identity inspection is required.
9.  A provider action may mutate state.
10. A database command may cause side effects.
11. A deployment action may change runtime state.
12. A credential must be rotated or created.
13. EV-H becomes necessary.
14. Writer fencing implementation becomes necessary.
15. Any canonical/governance conflict is found.
16. Authorization scope becomes ambiguous.
17. Material provider configuration changes invalidate prior evidence.
18. The Project Owner revokes authorization.
```

## §17. Fact outcome model

Only these statuses are valid for any F1–F11 fact — no invented status:

```
NOT_COLLECTED, VERIFIED, INCONCLUSIVE, CONFLICTING,
BLOCKED_PERMISSION, BLOCKED_SCOPE
```

`BLOCKED_PERMISSION` when required access is unavailable within ceiling;
`BLOCKED_SCOPE` when a required action would exceed authorized scope;
`CONFLICTING` when evidence disagrees. No escalation of privilege is ever
used to resolve any of these.

## §18. Evidence/redaction model

Future execution evidence must remain metadata-only, redacted, free of
secrets, free of real-user data, free of real staff identities,
source-attributable, and fact-specific. No screenshots containing secrets,
token values, connection strings, passwords, JWTs, private keys, or
customer/user rows.

## §19. Authorization vs execution distinction

```
PROJECT_OWNER_EXECUTOR_SELECTION:        MADE
TECHNICAL_EXECUTOR_SELECTION:            MADE
CONCRETE_TECHNICAL_EXECUTOR:             CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTION_SESSION_PREPARATION:           PREPARED
EXECUTION_SESSION_STARTED:               NO
EXTERNAL_FACT_FINDING_EXECUTED:          NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED:      NO
PRODUCTION_DATABASE_ACCESS_PERFORMED:    NO
PRODUCTION_CREDENTIALS_USED:             NO
PRODUCTION_METADATA_COLLECTED:           NO
REAL_USER_DATA_ACCESSED:                 NO
SECRET_VALUES_CAPTURED:                  NO
```

Naming an executor and preparing a session boundary is not the same as
running that session. No external system has been contacted in this round.

## §20. Policy7 unresolved boundary

```
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
POLICY7_DECISION_READINESS:     BLOCKED_BY_EXTERNAL_FACTS
```

Executor selection does not resolve Policy Item 7 or select its
writer-fencing mechanism.

## §21. EV-H boundary

```
EV_H:          BLOCKED
EV_H_BLOCKER:  POLICY7_MECHANISM_UNRESOLVED
```

Executor selection does not authorize EV-H.

## §22. Policy counts

```
POLICIES_APPROVED:  2 / 8
POLICIES_RESOLVED:  2 / 8
ITEM4_STATUS:        NOT_READY
```

Unchanged. Not incremented by this round.

## §23. Production / M8

```
PRODUCTION_WIRING:                       ABSENT
WRITER_SWITCH:                           NONE
ACCOUNT_LIFECYCLE_M8:                    LEGACY_AUTHORITY
TARGET_AUTHORITY:                        NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:     NOT_AUTHORIZED
PRODUCTION_CUTOVER:                      NOT_AUTHORIZED
```

## §24. Historical Low ledger

Preserved exactly, unaltered, total 5:

**OPEN (3):** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED (2):** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

## §25. Non-ledger observations

Preserved exactly, unaltered, total 6:

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

```
NON_LEDGER_COUNT: 6
```

## §26. Candidate-specific Low

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

Unrelated to the legacy production writer topology this record prepares
execution for; preserved separately.

## §27. Next safe action

The executor is now named and the session boundary is defined, but no
external system has been contacted. The single next safe category, derived
from the accepted lineage and this record's own §5/§9 session-preparation
fields, is the execution-readiness round itself — the round in which the
Project Owner would actually provide (or interactively establish) the
least-privilege access this record's matrix describes, and the named
executor would run the certified F1–F11 read-only steps under the fail-closed
rules in §16:

```
NEXT_ACTION: STAGE6_POLICY_ITEM7_F1_F11_READ_ONLY_FACT_FINDING_EXECUTION_PREPARATION
```

That round must still not begin any external access automatically. It must
confirm, at the time it runs, what specific credential/access is actually
being offered, that it does not exceed this record's §5–§14 ceilings, and
must STOP per §16 the moment any condition there is met. Nothing in this
record obligates the named executor to proceed with that round without
re-confirming the specific access involved at that time.
