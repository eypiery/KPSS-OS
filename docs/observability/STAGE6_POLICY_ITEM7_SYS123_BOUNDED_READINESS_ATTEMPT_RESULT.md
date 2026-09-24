```
DOCUMENT_TYPE: POLICY7_SYS123_BOUNDED_READINESS_ATTEMPT_RESULT
CATEGORY_STATUS: NON_CANONICAL_GOVERNANCE_EVIDENCE_RECORD
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL_PREPARATION_ONLY
SOURCE_ACCEPTED_HEAD: d0e375fd48151731a512bbfabf14eb08a68e891d
W2_EXT_STAGE6_CANARY_STATUS: UNCHANGED — DEFERRED (localStatus PASS, externalStatus not CLOSED/CERTIFIED)
SYS1_ACCESS_READY: NOT_ESTABLISHED
SYS2_ACCESS_READY: NOT_ESTABLISHED
SYS3_ACCESS_READY: NOT_ESTABLISHED
SESSION_START_DECISION: NOT_MADE
FACT_COLLECTION_PERFORMED: NO
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H: BLOCKED
ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY
```

# Stage 6 — Policy Item 7 — SYS-1/2/3 Bounded Readiness Attempt — Result

## §0. Scope and relationship to the canonical gate

This records the actual, real result of the bounded pre-session readiness
attempt authorized in `d0e375fd` — for SYS-1 (Supabase console), SYS-2
(Postgres), SYS-3 (deployment console). Per `docs/architecture/
DEFERRED_EXTERNAL_GATES.md` (§4.1's own stated model), real attempt/evidence
material belongs here, in `docs/observability/`, not in the canonical gate
ledger itself — the canonical `W2-EXT-STAGE6-CANARY` entry's overall status
has not changed and is not edited by this document. This is exactly the same
non-canonical, preparation-only relationship `STAGE6_EXTERNAL_EVIDENCE_
RUNBOOK.md` already has to that gate.

```
W2_EXT_STAGE6_CANARY (canonical, unchanged): localStatus PASS (commit 7b321f0), externalStatus DEFERRED/not certified
blockingForDevelopment: NO (unchanged)
blockingForProductionCutover: YES (unchanged)
```

## §1. SYS-1 result

```
SYS1_ACCESS_READY: NOT_ESTABLISHED
SYS1_PROVISIONING_TRIGGERED: YES
SYS1_BLOCKER: QUALIFYING_READ_ONLY_ROLE_UNAVAILABLE_ON_CURRENT_SUPABASE_PLAN
SYS1_READINESS_STATUS: BLOCKED_PERMISSION_PLATFORM_PLAN_LIMITATION
```
Observed: Supabase organization plan Free; available member roles Owner,
Administrator, Developer only — Developer retains mutation/delete rights, not
qualifying as read-only. No invite sent, no IAM change made. Project Owner
explicitly declined to substitute Owner/Admin/Developer plus behavioral
discipline, and declined to upgrade the plan solely to satisfy this gate.

## §2. SYS-3 result

```
SYS3_ACCESS_READY: NOT_ESTABLISHED
SYS3_PROVISIONING_TRIGGERED: YES
SYS3_BLOCKER: QUALIFYING_VIEWER_ACCESS_UNAVAILABLE_ON_CURRENT_HOBBY_PLAN
SYS3_READINESS_STATUS: BLOCKED_PERMISSION_PLATFORM_PLAN_LIMITATION
```
Observed: Vercel team "eypiery's projects", Hobby plan, Owner role; the
Members UI states invitations require Pro. No invite sent, no mutation, no
upgrade performed.

## §3. SYS-2 result

```
SYS2_SEPARATE_LOGIN_ROLE_CREATED: YES (kpss_policy7_readonly)
SYS2_SEPARATE_LOGIN_AUTHENTICATION: VERIFIED (session_user = current_user = kpss_policy7_readonly, independent of postgres/superuser session)
SYS2_ROLE_ATTRIBUTE_BASELINE: VERIFIED — rolsuper/rolcreaterole/rolcreatedb/rolreplication/rolbypassrls all false; rolcanlogin true
SYS2_BUSINESS_TABLE_ACCESS: NONE_OBSERVED
SYS2_TABLE_MUTATION_PRIVILEGES: NONE_OBSERVED
SYS2_DATABASE_CREATE: FALSE
SYS2_DATABASE_TEMP: TRUE (PUBLIC-derived)
SYS2_METADATA_ONLY: NOT_ESTABLISHED
SYS2_ACCESS_READY: NOT_ESTABLISHED
SYS2_BLOCKER: PUBLIC_DATABASE_TEMP_PRIVILEGE_CANNOT_BE_DENIED_PER_ROLE_UNDER_POSTGRESQL_ACL_MODEL
```
Basis: PostgreSQL ACLs are additive with no per-role deny entry — a
role-specific `REVOKE TEMP` cannot override a `PUBLIC` grant, which still
applies to every role including this one. Removing `TEMP` for this role alone
would require revoking it from `PUBLIC` and re-granting to every other role
that needs it — a global ACL change explicitly out of scope for this narrow
exercise, and not performed.

```
kpss_policy7_readonly EXISTS as a real LOGIN role with a human-held password
not exposed to the AI at any point. It is NOT dropped, altered, or reused.
Its disposition (retain vs. revoke) awaits a separate explicit Project Owner
decision — not made by this record.
```

## §4. What remains unauthorized (unchanged)

```
SESSION_START_DECISION: NOT_MADE
SESSION_START_AUTHORIZED: NO
F1_F11_FACT_COLLECTION: NOT_PERFORMED
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EV_H: BLOCKED
WRITER_SWITCH: NONE
ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY
TARGET_AUTHORITY: NOT_AUTHORIZED
```
No fact source is upgraded to `VERIFIED` by this attempt. F1, F2, F5 (SYS-1
dependent), F3, F4, F6/F7 DB-halves (SYS-2 dependent), F8, F9, F10 (SYS-3
dependent) all remain `BLOCKED_PERMISSION` under the platform-limitation
blockers recorded above — not from any governance gap, from real,
independently-verified technical constraints.

## §5. Historical ledgers (unchanged)

Historical Low ledger (5: 3 open, 2 closed), non-ledger observations (6),
and `STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT` (`OPEN_NON_BLOCKING`)
are preserved exactly as in every prior record in this chain.

## §6. Next safe action

The bounded readiness phase has concluded with all three systems
`NOT_ESTABLISHED`, each for a distinct, real, verified reason. No further
readiness-collection action is pending. The next decision belongs to the
Project Owner: whether to accept these platform limitations as a durable
stop for the SYS-1/2/3 evidence path (leaving F1/F2/F5/F3/F4/F6/F7-DB/F8/F9/F10
`BLOCKED_PERMISSION` indefinitely), pursue a plan upgrade on one or both
platforms, or decide the `kpss_policy7_readonly` role's disposition. This
record does not select among those options.
