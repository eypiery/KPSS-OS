```
DOCUMENT_TYPE: POLICY7_F1_F11_EXECUTION_SESSION_START_DECISION_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL_DECISION_PREPARATION
POLICY_ITEM: 7
SOURCE_ACCEPTED_HEAD: d047cc0a8c36f567c61d0e6a66920845cf282c77
TECHNICAL_EXECUTOR: CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
SESSION_START_DECISION: NOT_MADE
PROJECT_OWNER_PRESENT_CONFIRMATION: NOT_OBTAINED
EXECUTION_SESSION_STARTED: NO
EXECUTION_START_AUTHORIZATION: NOT_GRANTED
EXTERNAL_PROVIDER_ACCESS_PERFORMED: NO
PRODUCTION_DATABASE_ACCESS_PERFORMED: NO
PRODUCTION_CREDENTIALS_USED: NO
PRODUCTION_METADATA_COLLECTED: NO
AI_POLICY_DECISION_AUTHORITY: NONE
PRODUCTION_AUTHORITY: NONE
```

# Stage 6 — Policy Item 7 — F1–F11 Execution Session Start — Decision Preparation

## §0. Scope / non-authority

This document prepares the decision packet a Project Owner would need to
approve or reject starting the F1–F11 execution session. It makes no
decision itself. No external system is contacted, no credential is used, no
metadata is collected, and no session is started by this round. Its
authority is `SAFE_NON_CANONICAL_DECISION_PREPARATION` — it enters no
canonical precedence chain and does not itself authorize anything beyond
what is already recorded in the three preceding accepted documents in this
chain.

## §1. Accepted lineage

```
OVERALL_LINEAGE_HEAD (accepted):                   d047cc0a8c36f567c61d0e6a66920845cf282c77
EXECUTION_PREPARATION_HEAD:                        d047cc0a8c36f567c61d0e6a66920845cf282c77 (PASS/ACCEPTED)
EXECUTOR_SELECTION_HEAD:                           9a0c17417115740ffd5d4ff41b15e620559c71a6 (PASS/ACCEPTED)
EXECUTION_AUTHORIZATION_DECISION_HEAD:             632dc6248a6398b3e3b5825c83a0f5192e5b3fd0 (PASS/ACCEPTED)
MAIN (untouched):                                  2922cadccd248176e8a39d4c8d8c642f8aedadb7
```

## §2. Certified execution-preparation state

Carried forward unaltered:

```
TECHNICAL_EXECUTOR:                    CLAUDE_CODE_LOCAL_BOUNDED_EXECUTOR
EXECUTOR_SCOPE:                        THIS_POLICY7_EXECUTION_ROUND_ONLY
EXECUTION_AUTHORIZATION:               AUTHORIZED
EXECUTION_PREPARATION:                 PREPARED
EXECUTION_SESSION_STARTED:             NO
EXECUTION_START_AUTHORIZATION:         NOT_GRANTED_IN_THIS_ROUND
EXTERNAL_FACT_FINDING_EXECUTED:        NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED:    NO
PRODUCTION_DATABASE_ACCESS_PERFORMED:  NO
PRODUCTION_CREDENTIALS_USED:           NO
PRODUCTION_METADATA_COLLECTED:         NO
REAL_USER_DATA_ACCESSED:               NO
SECRET_VALUES_CAPTURED:                NO
```

## §3. Current SYS-1..SYS-5 readiness

```
SYS-1: NOT_READY                — no confirmed least-privilege provider/session path established
SYS-2: NOT_READY                — no confirmed metadata-only PostgreSQL role/session established
SYS-3: NOT_READY                — no confirmed read-only deployment/serverless session established
SYS-4: LOCAL_NO_AUTH_READY_ONLY — public/vendor documentation; no credential ever required
SYS-5: LOCAL_NO_AUTH_READY_ONLY — existing in-repo/internal document access only
```

None of SYS-1/2/3 is silently promoted by this round. SYS-4/5's readiness is
a distinct, narrower kind of "ready" — it never involves external contact or
credentials, and does not itself authorize SYS-1/2/3 session start.

## §4. Decision prerequisite matrix

| Field | SYS-1 | SYS-2 | SYS-3 | SYS-4 | SYS-5 |
|---|---|---|---|---|---|
| CURRENT_READINESS | NOT_READY | NOT_READY | NOT_READY | LOCAL_NO_AUTH_READY_ONLY | LOCAL_NO_AUTH_READY_ONLY |
| FACT_IDS_SERVED | F1, F2, F5 | F3, F4, F6(DB), F7(DB) | F8, F9, F10 | F1, F2, F5, F6 | F7, F10 |
| EXTERNAL_CONTACT_REQUIRED | YES | YES | YES | YES (public only) | NO |
| AUTH_PATH_REQUIRED | YES | YES | YES | NO | NO |
| AUTH_PATH_IDENTIFIED | NO — UNKNOWN whether interactive session or scoped token | NO — UNKNOWN whether via SYS-1 session or dedicated role | NO — UNKNOWN which provider/mechanism | N/A | N/A |
| AUTH_PATH_PROVEN_LEAST_PRIVILEGE | NOT_PROVEN | NOT_PROVEN | NOT_PROVEN | N/A | N/A |
| OWNER_ADMIN_REQUIRED | UNKNOWN — must be proven NO before start | UNKNOWN — must be proven NO before start | UNKNOWN — must be proven NO before start | NO | NO |
| SERVICE_ROLE_REQUIRED | NO (certified) | NO (certified) | NO (certified) | NO | NO |
| WRITE_PERMISSION_REQUIRED | NO (certified) | NO (certified) | NO (certified) | NO | NO |
| SECRET_VALUE_EXPOSURE_REQUIRED | NO (certified) | NO (certified) | NO (certified) | NO | NO |
| REAL_USER_ACCESS_REQUIRED | NO (certified) | NO (certified) | NO (certified) | NO | NO |
| STAFF_IDENTITY_ACCESS_REQUIRED | NO (certified) | N/A | N/A | NO | must be proven NO per-document (§12 of execution-authorization decision record) |
| HUMAN_INTERACTIVE_AUTH_REQUIRED | POSSIBLE — UNKNOWN | POSSIBLE — UNKNOWN | POSSIBLE — UNKNOWN | NO | NO |
| PROJECT_OWNER_ACTION_REQUIRED | YES — must supply/establish access and confirm proof | YES — must supply/establish access and confirm proof | YES — must supply/establish access and confirm proof | NO | NO |
| SESSION_START_ELIGIBILITY | BLOCKED | BLOCKED | BLOCKED | ELIGIBLE (no session needed) | ELIGIBLE (no session needed) |
| BLOCKING_REASON | Auth path not identified or proven least-privilege | Auth path not identified or proven least-privilege | Auth path not identified or proven least-privilege | none | none |
| EXPECTED_FAIL_CLOSED_RESULT | BLOCKED_PERMISSION (F1,F2,F5) if unresolved | BLOCKED_PERMISSION (F3,F4, DB-half F6/F7) if unresolved | BLOCKED_PERMISSION (F8,F9,F10; F9/F10 also BLOCKED by F8 dependency, prep doc §16) if unresolved | N/A | BLOCKED_PERMISSION (doc-half F7/F10) only if no relevant document exists |

`OWNER_ADMIN_REQUIRED`, `AUTH_PATH_IDENTIFIED`, and
`AUTH_PATH_PROVEN_LEAST_PRIVILEGE` are marked `UNKNOWN`/`NOT_PROVEN` rather
than `NO`/`YES` because no canonical source read across this Policy7 chain
establishes what Supabase's or the deployment provider's narrowest available
role actually is in this project — that must be checked against the real
provider at the time access is offered, not assumed here.

## §5. Auth-path proof requirements

Before any of SYS-1/2/3 may move from `BLOCKED` to `SESSION_START_ELIGIBLE`,
the auth path offered for it must be shown, in one or more of these
source-backed, non-secret forms:

```
ROLE_NAME_ONLY                  (e.g. "Viewer", "Read-only", a named DB role)
PERMISSION_SCOPE_DESCRIPTION    (a plain description of what the role can/cannot do)
PROVIDER_ROLE_METADATA          (the provider's own role/permission listing page)
READ_ONLY_ROLE_METADATA         (provider confirmation the role is read-only)
NON_SECRET_ACCOUNT_METADATA     (account/session identity without secret values)
HUMAN_VISIBLE_PERMISSION_SUMMARY (Project Owner's own plain-language summary)
```

None of the following may ever be recorded as proof, regardless of
convenience: password, token, JWT, private key, connection string,
environment-variable value, `service_role` key, session cookie, or a
secret-bearing screenshot. If the only available proof would require
capturing one of these, that system's eligibility stays `BLOCKED` and the
proof requirement is not waived.

## §6. SYS-1 session-start requirements

Before SYS-1 (Supabase project console) may become session-start eligible,
all of the following must be established and confirmed to the Project
Owner, per §5's proof categories:

```
- exact provider account/session class
- least-privilege read-only scope
- no Owner/Admin dependency
- no write capability required
- no secret-management capability required
- no user-management capability required
- no billing/deployment-management authority, unless separately and
  explicitly proven read-only and within scope
- no secret value exposure
```

```
SYS1_SESSION_START_ELIGIBILITY: BLOCKED
```

## §7. SYS-2 session-start requirements

Target ceiling: metadata/catalog inspection only. Allowed future surfaces
remain exactly: `pg_roles`, `information_schema.role_table_grants`,
`information_schema.routine_privileges`, `pg_proc`, `pg_namespace`,
`pg_class`, ACL metadata.

Before start, must establish:

```
- exact DB authentication class
- read-only/catalog-safe access
- no business-row access requirement
- no auth.users row requirement
- no DML
- no DDL
- no GRANT / REVOKE
- no ALTER ROLE
- no service_role-equivalent bypass
- no side-effect function execution
```

```
SYS2_SESSION_START_ELIGIBILITY: BLOCKED
```

No metadata-only role is created by this round; this document only defines
what would need to be true of one before it may be used.

## §8. SYS-3 session-start requirements

Target ceiling: deployment inventory, function inventory, cron/scheduled-job
metadata, build/deployment identifiers, environment-variable names/scopes
only. Must prove:

```
- read-only inventory access
- no deployment mutation
- no function deploy/update/delete
- no cron mutation
- no environment-variable value access
- no secret management
```

```
SYS3_SESSION_START_ELIGIBILITY: BLOCKED
```

## §9. SYS-4 / SYS-5 local readiness boundary

```
SYS-4: PUBLIC / LOCAL-NO-AUTH READY ONLY
SYS-5: LOCAL IN-REPO DOCUMENT READY ONLY
```

Neither state authorizes, contributes evidence toward, or substitutes for
SYS-1/2/3 session-start eligibility. They remain usable on their own terms
(no credential ever required) regardless of what the Project Owner later
decides about SYS-1/2/3.

## §10. Project Owner direct-present-confirmation package

Before asking for a session-start decision, a future round must show the
Project Owner, directly and at that time — not by reference to this or any
prior document alone:

```
1.  Exact systems proposed for this execution session.
2.  Current readiness for each (§3/§4 above, re-verified fresh, not assumed
    from this document if time has passed).
3.  Exact auth/access class actually being offered for each external system.
4.  Whether any human interactive login is needed for that specific access.
5.  Explicit confirmation: SERVICE_ROLE = NO
6.  Explicit confirmation: OWNER_ADMIN_REQUIRED = NO
7.  Explicit confirmation: WRITE_PERMISSION_REQUIRED = NO
8.  Explicit confirmation: SECRET_EXPOSURE_REQUIRED = NO
9.  Explicit confirmation: REAL_USER_ACCESS_REQUIRED = NO
10. Explicit confirmation: STAFF_IDENTITY_ACCESS_REQUIRED = NO
11. Exact scope: F1–F11 only.
12. Exact system scope: SYS-1..SYS-5 only.
13. Explicit statement that Policy7 remains unresolved.
14. Explicit statement that EV-H remains blocked.
15. Explicit statement that M8 remains LEGACY_AUTHORITY.
```

Only after all fifteen are shown may the Project Owner be asked to choose
from §11. No approval may be inferred, assumed, or carried over from any
earlier round in this chain — each of those authorized the *possibility* of
reaching this point, not the session-start decision itself.

## §11. Future decision options

```
OPTION A — APPROVE_SESSION_START
  Meaning: authorize bounded execution only for systems that have satisfied
  every certified least-privilege precondition (§5–§9) at that time.

OPTION B — DO_NOT_APPROVE_SESSION_START
  Meaning: no external contact of any kind occurs.

OPTION C — APPROVE_ONLY_READY_SYSTEMS
  Meaning: authorize execution for whichever systems are, at that time,
  proven session-start eligible, while every system still BLOCKED remains
  untouched and its dependent facts are marked BLOCKED_PERMISSION rather
  than collected by another means.
```

Option C is offered because it is source-supported — see §12.

## §12. Partial execution determination

```
PARTIAL_EXECUTION_MODEL: ALLOWED_BY_SOURCE
```

Basis: the accepted execution-authorization preparation document (commit
`5d2c7b17`, carried into the accepted authorization decision record at
`632dc624`) establishes in its own §16 ("Conditional authorization") that
"Authorization is composable, not all-or-nothing," and in its §25 ("Partial
authorization behavior") gives a worked example where one system is
authorized and another denied, with the facts depending on the denied
system marked `BLOCKED_PERMISSION` rather than inferred or substituted.
That same no-substitution, fact-by-fact model applies here to *readiness*
rather than *authorization*: a system that is authorized in principle but
not yet proven session-start eligible is treated identically to one the
Project Owner denied outright — its dependent facts stay `BLOCKED_
PERMISSION`, never collected via a different, less-verified path. Dependency
rules from that same document (F9/F10 depending on F8; documentation-half of
F7/F10 depending on SYS-5) apply unchanged if SYS-3 or SYS-5 remain blocked
under a partial approval.

## §13. Start-authorization state model

```
EXECUTION_START_AUTHORIZATION: NOT_GRANTED  (this round)
                                ->  may become AUTHORIZED only via a separate,
                                    future Project Owner decision round that
                                    actually completes §10's confirmation
                                    package and records a choice from §11.

EXECUTION_SESSION_STARTED:     NO  (this round, and unchanged even the instant
                                    EXECUTION_START_AUTHORIZATION becomes
                                    AUTHORIZED)
```

`EXECUTION_START_AUTHORIZATION: AUTHORIZED` and `EXECUTION_SESSION_STARTED:
YES` are distinct states and must never be set by the same act. Writing a
decision record that authorizes session start is not the same as the first
provider being contacted — that first contact is a separate, later,
independently observable event (the first actual network/API/DB call), and
only that event may ever set `EXECUTION_SESSION_STARTED: YES`. No canonical
source in this chain permits inferring one from the other.

## §14. Blocked-system handling

If any of SYS-1/2/3 remains `NOT_READY`/`BLOCKED` at the time a session-start
decision is made:

```
- No silent privilege escalation.
- No credential substitution (e.g. reaching for a broader role because the
  narrow one wasn't available).
- No service_role fallback.
- No Owner/Admin fallback.
- No broad token fallback.
- No secret-bearing workaround.
```

Required fail-closed outcome for each dependent fact:

```
BLOCKED_PERMISSION   — required access unavailable within ceiling
BLOCKED_SCOPE         — required action would exceed F1–F11/SYS-1..5 scope
INCONCLUSIVE          — evidence obtainable but insufficient to verify
CONFLICTING           — evidence obtained disagrees across sources
```

## §15. Prohibited authority expansion

Even a future full `APPROVE_SESSION_START` must never authorize:

```
service_role, Owner/Admin expansion, secret access, real-user rows,
staff identity collection, write/mutation, credential rotation,
GRANT, REVOKE, DDL, DML, deployment mutation, EV-H,
Policy7 mechanism selection, writer switch, target authority,
Stage6 production canary, production cutover, legacy retirement,
M8 advancement
```

## §16. Policy7 / EV-H / policy counts

```
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
POLICY7_DECISION_READINESS:     BLOCKED_BY_EXTERNAL_FACTS
EV_H:                           BLOCKED
EV_H_BLOCKER:                   POLICY7_MECHANISM_UNRESOLVED
POLICIES_APPROVED:              2 / 8
POLICIES_RESOLVED:              2 / 8
ITEM4_STATUS:                    NOT_READY
```

## §17. Production / M8

```
PRODUCTION_WIRING:                    ABSENT
WRITER_SWITCH:                        NONE
ACCOUNT_LIFECYCLE_M8:                 LEGACY_AUTHORITY
TARGET_AUTHORITY:                     NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:  NOT_AUTHORIZED
PRODUCTION_CUTOVER:                   NOT_AUTHORIZED
```

## §18. Historical Low ledger

Preserved exactly, unaltered, total 5:

**OPEN (3):** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED (2):** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

## §19. Non-ledger observations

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

## §20. Candidate-specific Low

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

Preserved separately, unrelated to this Policy7 execution session.

## §21. Blank Project Owner decision ballot

No box below is selected. Nothing in this document fills it in.

```
SESSION_START_DECISION:                        [UNSELECTED]
PROJECT_OWNER_PRESENT_CONFIRMATION:            [UNSELECTED]
SELECTED_SYSTEMS:                              [UNSELECTED]
SYS1_AUTH_PATH_ACCEPTED:                       [UNSELECTED]
SYS2_AUTH_PATH_ACCEPTED:                       [UNSELECTED]
SYS3_AUTH_PATH_ACCEPTED:                       [UNSELECTED]
SERVICE_ROLE_CONFIRMED_NO:                     [UNSELECTED]
OWNER_ADMIN_REQUIRED_CONFIRMED_NO:             [UNSELECTED]
WRITE_PERMISSION_REQUIRED_CONFIRMED_NO:        [UNSELECTED]
SECRET_EXPOSURE_REQUIRED_CONFIRMED_NO:         [UNSELECTED]
REAL_USER_ACCESS_REQUIRED_CONFIRMED_NO:        [UNSELECTED]
STAFF_IDENTITY_ACCESS_REQUIRED_CONFIRMED_NO:   [UNSELECTED]
F1_F11_SCOPE_CONFIRMED:                        [UNSELECTED]
SYS1_SYS5_SCOPE_CONFIRMED:                     [UNSELECTED]
POLICY7_REMAINS_UNRESOLVED_CONFIRMED:          [UNSELECTED]
EV_H_REMAINS_BLOCKED_CONFIRMED:                [UNSELECTED]
M8_REMAINS_LEGACY_AUTHORITY_CONFIRMED:         [UNSELECTED]
```

## §22. Next safe action

This document prepares the decision packet; it does not audit itself and
does not make the decision. The next safe category, in order, is:

```
NEXT_ACTION: STAGE6_POLICY_ITEM7_F1_F11_EXECUTION_SESSION_START_DECISION_PREPARATION_AUDIT
```

followed only after that audit certifies this packet, by:

```
PROJECT_OWNER_SESSION_START_DECISION
```

That decision round is the first point in this chain where the Project
Owner would fill in §21's ballot with real, present confirmation — including
naming the actual auth path being offered for each of SYS-1/2/3 at that
time, per §5's proof categories. This document does not skip to external
access, and no round in this chain may treat this document's existence as
that decision having already been made.
