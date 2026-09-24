```
DOCUMENT_TYPE: POLICY7_F1_F11_SYS123_EXTERNAL_EXECUTOR_AND_ACCESS_READINESS_GOVERNANCE_PREPARATION
CATEGORY_STATUS: NON_CANONICAL_GOVERNANCE_AND_ACCESS_READINESS_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL_PREPARATION_ONLY
SOURCE_ACCEPTED_HEAD: ccaaaba8c25a64d6b5d978cde090e11148b1a4b1
PROJECT_OWNER_EXTERNAL_ACCESS_DECISION: MADE
SELECTED_OPTION: OPTION_H_AUTHORIZE_SYS1_SYS2_SYS3
SYS_1_EXECUTION_AUTHORIZED: YES
SYS_2_EXECUTION_AUTHORIZED: YES
SYS_3_EXECUTION_AUTHORIZED: YES
EXTERNAL_EXECUTOR_MODEL: UNRESOLVED
EXTERNAL_EXECUTOR_SELECTION: NOT_MADE
SESSION_START_DECISION: NOT_MADE
SESSION_START_AUTHORIZED: NO
EXTERNAL_EXECUTION_SESSION_STARTED: NO
CREDENTIAL_PROVISIONING_STATUS: NOT_PERFORMED
FACT_COLLECTION_PERFORMED: NO
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H: BLOCKED
ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY
```

# Stage 6 — Policy Item 7 — F1–F11 — SYS-1/2/3 External Executor and Access Readiness Governance Preparation

## §0. Scope / non-authority

This document prepares — it does not resolve — the governance questions that
must be decided, and the readiness state that must exist, before any
external execution session against SYS-1, SYS-2, or SYS-3 may begin. Its
authority is `SAFE_NON_CANONICAL_PREPARATION_ONLY`. It performs zero
external action: no login, no network call, no credential request, no
secret access, no fact collection, no Project Owner decision, no executor
selection, no session start.

```
CATEGORY_STATUS: NON_CANONICAL_GOVERNANCE_AND_ACCESS_READINESS_PREPARATION
```

`EXTERNAL_EXECUTOR_GOVERNANCE_AND_ACCESS_READINESS_PREPARATION`, used
descriptively in the prior decision record's §23, was never canonized as a
repository category — that document itself marked its analogous category as
proposed, not established. This artifact does not treat it, or its own
filename, as canonical either.

## §1. Accepted lineage

```
OVERALL_LINEAGE_HEAD (accepted):                 ccaaaba8c25a64d6b5d978cde090e11148b1a4b1
SYS123_ACCESS_DECISION_RECORD_HEAD:              ccaaaba8c25a64d6b5d978cde090e11148b1a4b1 (PASS/ACCEPTED — Option H)
SYS123_DECISION_PREPARATION_HEAD:                8cdda671836dba5ffcc7cc6df1484b653e6f11ab (PASS/ACCEPTED)
SESSION_START_PROJECT_OWNER_DECISION_HEAD:       0f8c2f5e23ffc577ff994786b77b1efd4ceecd31 (PASS/ACCEPTED — Option C)
EXECUTOR_SELECTION_HEAD:                         9a0c17417115740ffd5d4ff41b15e620559c71a6 (PASS/ACCEPTED)
EXECUTION_AUTHORIZATION_DECISION_HEAD:           632dc6248a6398b3e3b5825c83a0f5192e5b3fd0 (PASS/ACCEPTED)
MAIN (untouched):                                2922cadccd248176e8a39d4c8d8c642f8aedadb7
```

## §2. Certified current state

```
PROJECT_OWNER_EXTERNAL_ACCESS_DECISION:   MADE
SELECTED_OPTION:                           OPTION_H_AUTHORIZE_SYS1_SYS2_SYS3
SYS_1_EXECUTION_AUTHORIZED:                YES
SYS_2_EXECUTION_AUTHORIZED:                YES
SYS_3_EXECUTION_AUTHORIZED:                YES
AUTHORIZED_SYSTEMS:                        SYS_1,SYS_2,SYS_3
SYSTEM_AUTHORIZATION_SEMANTIC_MODEL:       BOUNDED_ACCESS_ONLY

ACCEPTED_EXECUTOR_IDENTITY:                          CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
ACCEPTED_EXECUTOR_SCOPE:                             THIS_POLICY7_EXECUTION_ROUND_ONLY
EXTERNAL_EXECUTOR_CAPABILITY_ALREADY_ESTABLISHED:    NOT_ESTABLISHED
EXTERNAL_EXECUTOR_MODEL:                             UNRESOLVED
EXTERNAL_EXECUTOR_SELECTION:                         NOT_MADE

REQUIRES_SEPARATE_EXECUTION_START_GATE:      YES
EXTERNAL_EXECUTION_SESSION_STARTED:          NO
FIRST_EXTERNAL_EXECUTION_COMMAND_PERFORMED:  NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED:          NO
REMOTE_DATABASE_ACCESS_PERFORMED:            NO
PRODUCTION_CREDENTIALS_USED:                 NO
PRODUCTION_METADATA_COLLECTED:               NO
FACT_COLLECTION_PERFORMED:                   NO
NETWORK_ACCESS_PERFORMED:                    NO
```

`YES` on the three systems means *future bounded read-only evidence access
is authorized in principle* — it is not execution, and this document does
not treat it as such anywhere below.

## §3. Authorization / readiness / session-start separation

Three governance-distinct states, never collapsed into one another:

```
1. SYSTEM AUTHORIZED           — a Project Owner decision that a system may eventually be accessed at all.
2. SYSTEM ACCESS READY         — proof, without secret exposure, that a specific least-privilege credential/session actually exists and works for that system.
3. SESSION START AUTHORIZED    — a separate Project Owner decision to actually begin contacting an authorized, ready system.

SYS1_SYSTEM_AUTHORIZED:          YES
SYS1_ACCESS_READY:               NOT_ESTABLISHED
SYS1_SESSION_START_AUTHORIZED:   NO

SYS2_SYSTEM_AUTHORIZED:          YES
SYS2_ACCESS_READY:               NOT_ESTABLISHED
SYS2_SESSION_START_AUTHORIZED:   NO

SYS3_SYSTEM_AUTHORIZED:          YES
SYS3_ACCESS_READY:               NOT_ESTABLISHED
SYS3_SESSION_START_AUTHORIZED:   NO
```

No accepted document in this chain permits inferring state 2 or 3 from
state 1. Option H (§2) satisfies state 1 only, for all three systems.

## §4. External executor governance

Four separate governance dimensions, never inferred from one another:

```
EXECUTOR_IDENTITY               — which named actor (human or AI) performs the read.
EXECUTOR_CAPABILITY             — what that actor is technically permitted to do, per its own ceiling document.
SYSTEM_ACCESS_AUTHORIZATION     — which systems the Project Owner has authorized for access at all (§2 — already YES for SYS-1/2/3).
CREDENTIAL_POSSESSION           — who actually holds/controls the credential used for a given session.
SESSION_START_AUTHORIZATION     — the separate future decision to actually begin (§3, state 3).
```

The technical-executor identification record (`9a0c17417`) established
`EXECUTOR_IDENTITY = CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR` with `EXECUTOR_
SCOPE: THIS_POLICY7_EXECUTION_ROUND_ONLY`, and its own §13 capability
ceiling already lists provider/DB/deployment read categories as *permitted*
capabilities for that same identity. That is a source-backed fact about
`EXECUTOR_CAPABILITY` — what would be allowed if authorized — not a
completed `EXTERNAL_EXECUTOR_SELECTION` act. The SYS-1/2/3 decision record
(`ccaaaba8`) explicitly declined to treat the capability ceiling as an
accepted selection, and this document preserves that:

```
EXTERNAL_EXECUTOR_CAPABILITY_ALREADY_ESTABLISHED: NOT_ESTABLISHED
EXTERNAL_EXECUTOR_MODEL:                          UNRESOLVED
EXTERNAL_EXECUTOR_SELECTION:                      NOT_MADE
```

## §5. Neutral executor option model

No accepted governance document in this chain restricts the external
executor question to a fixed enumerated list — the technical-executor
identification record (`9a0c17417` §12) itself frames the underlying
decision (may a non-Project-Owner actor mechanically perform an
already-authorized read) as an open question the Project Owner rules on,
without prescribing its answer's shape. Accordingly, the following model
options are offered neutrally, none selected, none recommended:

```
OPTION A — REUSE_EXISTING_EXECUTOR_WITH_NEW_EXPLICIT_CAPABILITY_AUTHORIZATION
  Meaning: the Project Owner explicitly extends CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR's
  authorization to cover SYS-1/2/3 reads specifically, via a fresh, present-tense
  confirmation (not inferred from the existing capability ceiling alone).

OPTION B — NEWLY_DESIGNATED_EXTERNAL_EXECUTOR
  Meaning: a different named executor (AI or otherwise) is selected specifically
  for external, credentialed reads, distinct from the local documentation-preparation
  executor.

OPTION C — HUMAN_OPERATOR_EXECUTOR
  Meaning: the Project Owner (or another human) personally performs the reads,
  with no AI executor holding or using the credential at all.

OPTION D — PROVIDER_SPECIFIC_OPERATOR
  Meaning: a distinct executor per provider (e.g. one for Supabase, one for the
  deployment platform), rather than one executor across SYS-1/2/3.

OPTION E — HUMAN_INTERACTIVE_SESSION_WITH_AI_OBSERVATION_ONLY
  Meaning: the human authenticates interactively; the AI executor only reads
  from the resulting bounded session without ever holding the underlying
  account credential (this mirrors the "human-interactive authentication"
  possibility already recorded in the SYS-4/SYS-5 executor-selection chain,
  extended here to SYS-1/2/3).
```

This document selects none of these. Whichever is chosen, §6's ceiling
applies without exception.

## §6. Executor capability ceiling

Any future external executor, regardless of which §5 option is chosen, is
bounded by:

```
READ_ONLY
NON_SECRET
METADATA_ONLY where applicable
NO PROVIDER MUTATION
NO DATABASE MUTATION
NO DEPLOYMENT MUTATION
NO POLICY DECISION AUTHORITY
NO EV-H AUTHORITY
NO WRITER-SWITCH AUTHORITY
NO M8 AUTHORITY
NO REAL-USER DATA
NO STAFF-IDENTITY HARVESTING
NO service_role
NO superuser
NO Owner/Admin, unless separately proven necessary and separately authorized
```

None of these is granted by this document.

## §7. SYS-1 readiness

```
SYS-1: Supabase project console (configuration/dashboard/IAM)
ACCESS CLASS: PROVIDER_METADATA_READ
```

Source-backed expected minimum role (certified runbook `8b3890e6` §7/§8):
`Supabase project viewer (read-only)`.

```
ROLE_EXPECTED:          Supabase project viewer (read-only)
ROLE_AVAILABLE:         UNKNOWN
ROLE_GRANTED:           NO
AUTHENTICATION_READY:   UNKNOWN
CREDENTIAL_READY:       NO
ACCESS_TESTED:          NO
SESSION_STARTED:        NO
```

If, at the time this is checked, only Owner/Admin is available: STOP (§14).
Availability is not tested by this round.

## §8. SYS-2 readiness

```
SYS-2: Supabase-hosted Postgres (metadata catalogs only)
ACCESS CLASS: DATABASE_METADATA_READ
```

Future scope, unchanged from every prior document in this chain: `pg_
catalog`, `information_schema`, `pg_roles`, `pg_proc`, `pg_namespace`,
`pg_class`, and only other role/grant/routine metadata required by the
accepted F1–F11 specifications. Strictly prohibited: business rows,
`auth.users` row content, real-user rows, staff identity harvesting, DML,
DDL, GRANT, REVOKE, ALTER ROLE, SECURITY DEFINER execution, `service_role`,
superuser, write credentials.

```
METADATA_ONLY_ROLE_REQUIRED:    YES
ROLE_AVAILABLE:                 UNKNOWN
ROLE_GRANTED:                   NO
CONNECTION_ENDPOINT_READY:      UNKNOWN
CREDENTIAL_READY:               NO
ACCESS_TESTED:                  NO
REMOTE_SESSION_STARTED:         NO
```

No connection is attempted by this round.

## §9. SYS-3 readiness

```
SYS-3: Deployment/serverless/cron inventory
ACCESS CLASS: DEPLOYMENT_METADATA_READ
```

Future allowed metadata: deployment inventory, function names, Edge
Function inventory, cron/job inventory, version/generation metadata,
environment-variable NAMES only. Strictly prohibited: environment-variable
VALUES, tokens, secrets, private keys, connection strings, deploy/update/
delete, side-effecting invocation, cron mutation, deployment mutation,
project mutation.

```
PLATFORM_1 (e.g. Vercel project console):   ROLE_AVAILABLE: UNKNOWN   CREDENTIAL_READY: NO   ACCESS_TESTED: NO
PLATFORM_2 (Supabase Edge Functions list):  ROLE_AVAILABLE: UNKNOWN   CREDENTIAL_READY: NO   ACCESS_TESTED: NO
PLATFORM_N (any other connected platform):  Readiness prepared identically, per-platform, once identified — none is assumed to exist beyond what the certified runbook already names.
```

No login, no API call, no secret-value inspection is performed by this
round.

## §10. Credential ownership governance

No credential is created, requested, or stored by this round.

```
CREDENTIAL_OWNER_MODEL:        UNRESOLVED — no accepted source names who provisions or holds a SYS-1/2/3 credential; the credential-model section of the original authorization preparation (5d2c7b17 §7) marks this UNKNOWN at the mechanism level, and nothing since has resolved it.
CREDENTIAL_PROVISIONER:        UNSELECTED
CREDENTIAL_RECIPIENT_EXECUTOR: UNSELECTED (depends on §5's unresolved choice)
```

## §11. Credential provisioning / handling model

```
CREDENTIAL_VALUE_CAPTURE_ALLOWED:      NO
SESSION_STORAGE_ALLOWED:               NO
POST_SESSION_RETENTION_ALLOWED:        NO
SECRET_LOGGING_ALLOWED:                NO
SCREENSHOT_SECRET_CAPTURE_ALLOWED:     NO
PROMPT_SECRET_CAPTURE_ALLOWED:         NO
REPOSITORY_SECRET_STORAGE_ALLOWED:     NO
```

These rules apply regardless of which credential-ownership model (§10) is
ever chosen, and regardless of which executor option (§5) is ever selected.

## §12. Non-secret proof model

A future readiness-evidence package may establish access readiness using
only non-secret proof, such as:

```
system identity confirmed
provider/project identifier confirmed in non-secret form
role class confirmed
read-only scope confirmed
credential ownership confirmed
credential provisioned status confirmed without value
authentication success confirmed without secret capture
metadata path reachable
mutation permissions absent
STOP trigger tested procedurally where safe
```

None of this evidence is produced by this round — this section defines the
shape a future readiness record would take, nothing more.

## §13. Per-system readiness evidence requirements

Before any of SYS1_ACCESS_READY / SYS2_ACCESS_READY / SYS3_ACCESS_READY may
move from `NOT_ESTABLISHED` to `ESTABLISHED`, a future round must produce,
per system, the §12 non-secret proof categories applicable to that system's
§7–§9 role expectation — not merely assert readiness. No shortcut exists:
`ROLE_AVAILABLE: UNKNOWN` cannot become `YES` without this evidence.

## §14. STOP triggers

A future round attempting readiness verification or execution must STOP
immediately on:

```
external executor model unresolved at execution attempt
executor identity differs from the approved executor
credential owner unresolved
credential scope exceeds approval
credential value would be exposed
Owner/Admin unexpectedly required
service_role required
superuser required
write access required
secret value exposure
environment-variable value exposure
real-user row access
auth.users row access
staff identity harvesting
system identity ambiguity
provider/project ambiguity
metadata scope ambiguity
mutation permission discovered
provider mutation attempted
database mutation attempted
deployment mutation attempted
cross-system dependency outside authorization
session start attempted before readiness certification
Policy7 mechanism selection attempt
EV-H attempt
writer-switch attempt
M8 advancement attempt
```

## §15. Project Owner unresolved decisions

At minimum, the following remain open and require a future, present-tense
Project Owner decision — none is inferred or delegated here:

```
1. external executor model (§5)
2. concrete external executor, once a model is chosen
3. credential owner/provisioner model (§10)
4. permission to proceed once §13's readiness evidence is actually produced
5. session-start authorization (§3, state 3), per system
```

```
AUTHORITY_MODEL:      EXCLUSIVE_ROLE_BASED_AUTHORITY
SOLE_APPROVAL_ROLE:   PROJECT_OWNER
```

No delegation of Project Owner policy-approval authority is created by this
document.

## §16. Blank Project Owner ballot

No box below is selected.

```
PROJECT_OWNER_EXTERNAL_EXECUTOR_DECISION:     NOT_MADE
SELECTED_EXTERNAL_EXECUTOR_MODEL:             NONE
SELECTED_EXTERNAL_EXECUTOR:                   NONE
SYS1_READINESS_MODEL_ACCEPTED:                UNSELECTED
SYS2_READINESS_MODEL_ACCEPTED:                UNSELECTED
SYS3_READINESS_MODEL_ACCEPTED:                UNSELECTED
CREDENTIAL_OWNERSHIP_MODEL_ACCEPTED:          UNSELECTED
NON_SECRET_HANDLING_RULES_ACCEPTED:           UNSELECTED
STOP_TRIGGERS_ACCEPTED:                       UNSELECTED
SESSION_START_GATE_MODEL_ACCEPTED:            UNSELECTED
```

## §17. Session-start prerequisites

```
SESSION_START_DECISION:                       NOT_MADE
SESSION_START_AUTHORIZED:                     NO
EXTERNAL_EXECUTION_SESSION_STARTED:           NO
FIRST_EXTERNAL_EXECUTION_COMMAND_PERFORMED:   NO
```

A future session-start preparation/decision round becomes eligible only
after: (a) §5's executor model is chosen and confirmed by the Project
Owner, (b) §10's credential-ownership model is resolved, (c) §13's per-
system readiness evidence exists for at least the system(s) that round
would cover, and (d) §16's ballot is filled in by the Project Owner, not
inferred. This mirrors exactly how `64fe8737`/`0f8c2f5e` gated the
SYS-4/SYS-5 session start.

## §18. F1–F11 state preservation

No fact is collected or advanced by this round. Option H removed the
system-authorization blocker only — it did not remove the executor,
readiness, or credential blockers, nor any evidence-sufficiency
uncertainty (notably F7's SYS-5 document gap, §20). All F1–F11 fact
statuses remain exactly as last accepted.

## §19. Full-evaluation semantics

```
FULL_EVALUATION_SEMANTIC_MODEL:                  NOT_SOURCE_DEFINED
ALL_FACTS_VERIFIED_REQUIRED_FOR_FULL_EVALUATION: NO
OPTION_H_CAN_POLICY7_BE_FULLY_EVALUATED:         UNKNOWN
OPTION_H_CAN_ALL_F1_F11_BECOME_VERIFIED:         NO
```

Unaltered by this readiness preparation, which resolves no fact and grants
no new authorization.

## §20. SYS-5 absence scope

```
LOCAL_OPERATIONAL_RUNBOOK_FOUND:  NO
SYS5_ABSENCE_PROOF_SCOPE:         LOCAL_REPOSITORY_ONLY
```

Not a claim of organizational/global absence — only that this repository
does not contain one.

## §21. Policy7

```
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
POLICY7_DECISION_READINESS:     BLOCKED_BY_EXTERNAL_FACTS
```

## §22. EV-H

```
EV_H:          BLOCKED
EV_H_BLOCKER:  POLICY7_MECHANISM_UNRESOLVED
```

## §23. Policy counts

```
POLICIES_APPROVED: 2 / 8
POLICIES_RESOLVED: 2 / 8
ITEM4_STATUS:        NOT_READY
```

## §24. Production / M8

```
PRODUCTION_WIRING:                       ABSENT
WRITER_SWITCH:                           NONE
ACCOUNT_LIFECYCLE_M8:                    LEGACY_AUTHORITY
TARGET_AUTHORITY:                        NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:     NOT_AUTHORIZED
PRODUCTION_CUTOVER:                      NOT_AUTHORIZED
LEGACY_RETIREMENT:                       NOT_AUTHORIZED
```

## §25. Historical Low ledger

Preserved exactly, unaltered, total 5:

**OPEN (3):** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED (2):** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

## §26. Non-ledger observations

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

## §27. Candidate-specific Low

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

## §28. Next safe action

```
IMMEDIATE_NEXT_ACTION: STAGE6_POLICY_ITEM7_F1_F11_SYS123_EXTERNAL_EXECUTOR_AND_ACCESS_READINESS_GOVERNANCE_PREPARATION_AUDIT
```

No executor is selected, no credential is provisioned, and no session is
started by this or the immediately following audit step. The substantive
step after certification is one or more Project Owner decisions (§15/§16)
— this document does not predetermine which, or in what order, the Project
Owner must take them.
