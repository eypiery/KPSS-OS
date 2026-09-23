```
DOCUMENT_TYPE: SAFE_NON_CANONICAL_EXECUTION_AUTHORIZATION_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL
POLICY_ITEM: 7
PURPOSE: LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_EXECUTION_AUTHORIZATION_PREPARATION_ONLY
SOURCE_ACCEPTED_HEAD: 8b3890e6dbdc5281c5882c387f52a5be8cefd583
PROJECT_OWNER_DECISION: NOT_MADE
EXECUTION_AUTHORIZATION: NOT_AUTHORIZED
EXTERNAL_FACT_FINDING_EXECUTED: NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED: NO
PRODUCTION_DATABASE_ACCESS_PERFORMED: NO
AI_DECISION_AUTHORITY: NONE
PRODUCTION_AUTHORITY: NONE
```

# Stage 6 — Policy Item 7 — Legacy Writer Topology — Read-Only External Fact-Finding — Execution Authorization Preparation

## §0. Authority and scope

This document is **preparation only**. It converts the accepted, certified
read-only fact-finding runbook (`STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_
READ_ONLY_FACT_FINDING_PREPARATION.md`) into a governance **authorization
packet** — the artifact a Project Owner would read to decide whether to
authorize a future, bounded, read-only execution round for facts F1–F11.

This round does **not**: execute external fact-finding; authenticate to any
provider; connect to any production database; use production credentials;
collect any F1–F11 fact; collect `EV-H`; select a writer-fencing mechanism;
make the Project Owner's decision on its behalf. Its authority is
`SAFE_NON_CANONICAL` — it enters no canonical precedence chain and modifies
no canonical document. Nothing in this document authorizes anything by
itself; it exists so that a Project Owner decision round has a complete,
source-grounded packet to decide against.

## §1. Accepted lineage and current Policy Item 7 state

```
OVERALL_LINEAGE_HEAD (accepted):                8b3890e6dbdc5281c5882c387f52a5be8cefd583
POLICY7_READ_ONLY_FACT_FINDING_PREP_HEAD:       8b3890e6dbdc5281c5882c387f52a5be8cefd583 (PASS/CLOSED)
POLICY7_DECISION_PREPARATION_HEAD:              46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb
POLICY7_DECISION_PREPARATION_REMEDIATION_HEAD:  46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb
FAILED_HISTORICAL_CANDIDATE:                    17a865947d1484ca952126617267d7dc2576661e (NOT_ACCEPTED)
EXPECTED_PARENT_FOR_THIS_ROUND:                 8b3890e6dbdc5281c5882c387f52a5be8cefd583
MAIN (untouched):                               2922cadccd248176e8a39d4c8d8c642f8aedadb7
PROJECT_OWNER_DECISION:                         NOT_MADE
POLICY7_MECHANISM_SELECTION:                    UNRESOLVED
POLICY7_APPROVED:                               NO
POLICY7_RESOLVED:                               NO
POLICY7_DECISION_READINESS:                     BLOCKED_BY_EXTERNAL_FACTS
EXTERNAL_FACT_GAP_COUNT:                        11
MINIMUM_DECISION_FACT_SET:                      F1,F2,F3,F4,F5,F6,F7,F8,F9,F10,F11
EXTERNAL_FACT_FINDING_EXECUTED:                 NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED:             NO
PRODUCTION_DATABASE_ACCESS_PERFORMED:           NO
PRODUCTION_CREDENTIALS_USED:                    NO
REAL_USER_DATA_ACCESSED:                        NO
SECRET_VALUES_CAPTURED:                         NO
EV_H:                                           BLOCKED
EV_H_BLOCKER:                                   POLICY7_MECHANISM_UNRESOLVED
WRITER_SWITCH:                                  NONE
ACCOUNT_LIFECYCLE_M8:                           LEGACY_AUTHORITY
TARGET_AUTHORITY:                               NOT_AUTHORIZED
```

I verified this state fresh this round, at HEAD `8b3890e`, against
`STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_
PREPARATION.md` §1 and `STAGE6_POLICY_APPROVAL_DOSSIERS.md` line 22
(`POLICIES RESOLVED: 2 / 8 (Item 5 + Item 6; Items 1–4, 7–8 unchanged)`).
Both agree with the numbers above; nothing here is asserted without a
source.

## §2. Certified fact-finding runbook reference

The operational basis for this packet is
`docs/observability/STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_
FACT_FINDING_PREPARATION.md`, read fresh this round in full. This document
does **not** alter, renumber, re-score, or reinterpret any of the following,
which remain exactly as certified there:

- the F1–F11 fact inventory and each fact's collection specification
  (§8–§18 of the certified runbook);
- the fact-status taxonomy (`NOT_COLLECTED`, `VERIFIED`, `INCONCLUSIVE`,
  `CONFLICTING`, `BLOCKED_PERMISSION`, `BLOCKED_SCOPE`);
- the access-class taxonomy (`PUBLIC_DOCUMENTATION_READ`,
  `LOCAL_CONFIGURATION_READ`, `PROVIDER_METADATA_READ`,
  `DATABASE_METADATA_READ`, `ORGANIZATIONAL_PROCESS_READ`,
  `DEPLOYMENT_METADATA_READ`, `ARCHITECTURE_COMPARISON_READ`);
- the SYS-1..SYS-5 external system inventory (certified runbook §7);
- the least-privilege model (§6);
- the evidence package schema (§28);
- the redaction rules (§29);
- the collection order and early-exit rules (§25–§26);
- the conflict-handling rules (§27);
- the stop conditions (§31);
- the `EV-H` separation (§33).

This packet's only job is to define the **governance authorization** a
future executor would need in order to be permitted to carry out that
already-defined plan — nothing about the plan itself changes here.

## §3. Authorization object

```
AUTHORIZATION_SUBJECT:                              POLICY7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_EXECUTION
AUTHORIZATION_TYPE:                                 BOUNDED_READ_ONLY_EXTERNAL_METADATA_ACCESS
AUTHORIZATION_SCOPE:                                F1_THROUGH_F11_ONLY
AUTHORIZATION_EFFECT:                               PERMISSION_TO_EXECUTE_ACCEPTED_READ_ONLY_FACT_FINDING_RUNBOOK_ONLY
AUTHORIZATION_DOES_NOT_TRANSFER_POLICY_AUTHORITY:   YES
AUTHORIZATION_DOES_NOT_SELECT_POLICY7_MECHANISM:    YES
AUTHORIZATION_DOES_NOT_ADVANCE_M8:                  YES
```

An authorization granted under this object, if and when granted, is a
narrow permission slip to run the certified runbook's read-only steps —
nothing broader. It is not a policy decision, not a mechanism selection,
and not a production-authority change.

## §4. External systems requiring authorization

Imported verbatim from the certified runbook §7 — no system added, no
system removed, no system re-scoped:

| SYSTEM_ID | SYSTEM | FACT_IDS |
|---|---|---|
| SYS-1 | Supabase project console (configuration/dashboard/IAM) | F1, F2, F5 |
| SYS-2 | Supabase-hosted Postgres instance (metadata catalogs only) | F3, F4, F6 (DB half), F7 (DB half) |
| SYS-3 | Deployment/serverless/cron inventory (Vercel project console; Supabase Edge Functions list; any other connected serverless/cron/queue platform) | F8, F9, F10 |
| SYS-4 | Vendor public documentation / Supabase support channel | F1, F2, F5, F6 |
| SYS-5 | Internal operational runbooks / process documentation (if any exist) | F7, F10 |

Per the certified runbook's own note (§7): "No system outside SYS-1
through SYS-5 is source-backed for F1–F11; none is added." This packet
preserves that — it does **not** assume Vercel specifically (the certified
inventory names it only as one example of "any other connected
serverless/cron/queue platform"; SYS-3's actual provider set is whatever
this organization's repository-observed deployment tree (`services/*`,
`scripts/migrate-service-db.ts`) is cross-checked against per the
certified runbook's F8 `CROSS_CHECK_SOURCE`), and it does not add a
provider the certified inventory does not name.

## §5. Per-system authorization matrix

| Field | SYS-1 | SYS-2 | SYS-3 | SYS-4 | SYS-5 |
|---|---|---|---|---|---|
| SYSTEM | Supabase project console | Supabase-hosted Postgres (metadata catalogs only) | Deployment/serverless/cron inventory | Vendor public documentation / support | Internal operational documentation |
| FACT_IDS | F1, F2, F5 | F3, F4, F6(DB), F7(DB) | F8, F9, F10 | F1, F2, F5, F6 | F7, F10 |
| WHY_ACCESS_REQUIRED | Determine routing, switch-consultation, and operator-access-scoping facts for the Dashboard's own suspend/reactivate action | Determine which DB role the Dashboard's writes execute as, its grant scope, and whether a shared verification point exists | Enumerate whether any Policy Item 7-relevant writer exists outside repository visibility, and its generation/version metadata | Cross-check F1, F2, F5, F6 against Supabase's own published architecture and IAM model | Determine whether any non-dashboard operator path exists, and whether any background process holds lease-like writer authority |
| MINIMUM_PERMISSION | Supabase project viewer (read-only) | Postgres metadata-only role (catalog access scoped to `information_schema`/`pg_catalog`/`pg_roles`/`pg_proc`; no `auth.users` row access) | Deployment-inventory viewer (read-only project/console viewer) | None beyond existing public/support access | Existing internal document-viewer access |
| APPROVED_ACCESS_CLASS | PROVIDER_METADATA_READ | DATABASE_METADATA_READ | DEPLOYMENT_METADATA_READ | PUBLIC_DOCUMENTATION_READ | ORGANIZATIONAL_PROCESS_READ |
| ALLOWED_SURFACES | Project Settings, Auth configuration pages, Team/Members (IAM) page | `pg_roles`, `information_schema.role_table_grants`, `information_schema.routine_privileges`, `pg_proc`, `pg_namespace`, `pg_class` (metadata only) | Deployments list, Edge Functions list, scheduled-function/cron configuration list, environment-variable **name** listing | Supabase public docs; a read-only, informational support inquiry | Existing runbook/process documents, if any |
| ALLOWED_ACTIONS | View/read configuration pages only | `SELECT` against catalog/metadata views only | List/inspect deployed workloads and env-var names only | Read published docs; submit one read-only informational inquiry | Read existing documents only |
| PROHIBITED_SURFACES | Any account/member identifier unrelated to the fact being checked; billing pages | `auth.users` and any other business-data table/row | Environment-variable **values**; deployed source code contents; connection strings | Any internal, non-public repository data shared with the vendor | Real staff identity beyond role titles; customer data |
| PROHIBITED_ACTIONS | Any mutation, toggle, invite, or role change | `INSERT`/`UPDATE`/`DELETE`/`GRANT`/`REVOKE`/`ALTER ROLE`/function execution | Redeploy, invoke, or reconfigure any listed workload | Any request that discloses internal secrets or non-public architecture beyond the question asked | Any edit to the reviewed document |
| SECRET_ACCESS_ALLOWED | NO | NO | NO | NO | NO |
| REAL_USER_DATA_ACCESS_ALLOWED | NO | NO | NO | NO | NO |
| WRITE_ACCESS_ALLOWED | NO | NO | NO | NO | NO |
| AUTHORITY_AFFECTING_ACTION_ALLOWED | NO | NO | NO | NO | NO |
| CREDENTIAL_ROTATION_ALLOWED | NO | NO | NO | NO | NO |
| EV_H_ALLOWED | NO | NO | NO | NO | NO |
| EXECUTION_STATUS | NOT_AUTHORIZED_PENDING_PROJECT_OWNER_DECISION | NOT_AUTHORIZED_PENDING_PROJECT_OWNER_DECISION | NOT_AUTHORIZED_PENDING_PROJECT_OWNER_DECISION | NOT_AUTHORIZED_PENDING_PROJECT_OWNER_DECISION | NOT_AUTHORIZED_PENDING_PROJECT_OWNER_DECISION |

## §6. Provider authentication boundary

`AUTHENTICATION` and `AUTHORIZATION SCOPE` are kept explicitly distinct:

- **Authentication** is the act of establishing an identity with a
  provider (logging into Supabase, logging into a deployment console).
  Per `DEFERRED_EXTERNAL_GATES.md` §8, "provider authentication" is
  itself one of the enumerated categories requiring mandatory human
  approval — independent of how narrow the resulting permission is.
- **Authorization scope** is what that authenticated identity is then
  permitted to do. This packet's authorization scope, if granted, permits
  authentication **only** to the minimum read-only surfaces named in §5
  above, for the sole purpose of the certified F1–F11 runbook.

A future authorization under this packet must **not** imply, and does
not imply:

```
Owner permissions
Admin permissions
write permissions
billing permissions
deployment-management permissions
user-management permissions
secret-management permissions
```

If a provider offers no role narrower than one of the above for a
required read, the certified runbook's own rule applies (its §6):
`ELEVATED_ACCESS_REQUIRED: YES` and `EXECUTION_BLOCKED_PENDING_SEPARATE_
AUTHORIZATION: YES` — no step in the certified F1–F11 specification
currently requires this flag, and this packet does not authorize any
step that would.

## §7. Credential model

No credential is obtained, requested, or invented in this round. This is
the set of credential **classes** a future authorized executor might need
— determined from the certified runbook's own system inventory, not
assumed beyond it.

| CREDENTIAL_CLASS | SYSTEM | PURPOSE | MIN_PERMISSION | SECRET_VALUE_REQUIRED_FOR_EXECUTION | CAN_USE_INTERACTIVE_READ_ONLY_LOGIN | CAN_USE_TEMPORARY_LEAST_PRIVILEGE_ACCESS |
|---|---|---|---|---|---|---|
| CRED-1 — Supabase project viewer session | SYS-1 | Authenticate to view project configuration/Auth/IAM pages (F1, F2, F5) | Project viewer / read-only role | UNKNOWN — not established whether Supabase's dashboard requires only an interactive human session (no portable secret) or supports a scoped read-only access token | UNKNOWN — plausible, not confirmed by any canonical source read this round | UNKNOWN |
| CRED-2 — Postgres metadata-only role credential | SYS-2 | Run catalog-only `SELECT` queries (F3, F4, F6-DB, F7-DB) | Dedicated metadata-only DB role, no `auth.users` row grant | UNKNOWN — not established whether this is reachable via an already-authenticated Supabase SQL Editor session or requires a separate DB role/password to be provisioned | UNKNOWN | UNKNOWN |
| CRED-3 — Deployment/serverless console viewer session | SYS-3 | Authenticate to list deployments/functions/cron jobs and env-var names (F8, F9, F10) | Deployment-inventory viewer / read-only console role | UNKNOWN — depends on the specific connected provider(s), not enumerated by name in the certified runbook beyond "Vercel project console; Supabase Edge Functions list; any other connected serverless/cron/queue platform" | UNKNOWN | UNKNOWN |
| CRED-4 — none | SYS-4 | Read public/vendor documentation; submit one informational support inquiry | None beyond existing public/support access | NO | N/A | N/A |
| CRED-5 — none (reuse of existing access) | SYS-5 | Read existing internal runbooks/process documents | Existing internal document-viewer access already held | NO | N/A | N/A |

```
MUST_NOT_BE_RETAINED_IN_EVIDENCE: YES
MUST_NOT_BE_COMMITTED:            YES
MUST_NOT_BE_LOGGED:               YES
```

Where necessity is marked `UNKNOWN` above, it stays `UNKNOWN`. No
credential class is invented, and no credential value of any kind is
obtained, requested, or referenced beyond its class and purpose.

## §8. Service-role prohibition

```
SERVICE_ROLE_REQUIRED:                 NO
SERVICE_ROLE_USE_AUTHORIZED:           NO
SERVICE_ROLE_SECRET_ACCESS_AUTHORIZED: NO
```

The certified runbook does not require `service_role` (Supabase Auth
Admin API key) for any of F1–F11 — every required permission in its §6
and §8–§18 is a viewer/metadata-only role. This packet preserves that
finding and authorizes nothing beyond it. If a future execution round
unexpectedly finds that a viewer/metadata-only role is insufficient and
`service_role` (or any other elevated role) appears necessary to answer
a fact, that is a **STOP** (§20 below) and a `BLOCKED_SCOPE` outcome for
the affected fact — it requires a separate governance round, not an
escalation inside this authorization.

## §9. Database metadata authorization

Authorization, if granted, is scoped to metadata-only PostgreSQL
inspection, per the certified runbook §20:

**Potential allowed metadata:**

```
pg_roles
information_schema.role_table_grants
information_schema.routine_privileges
pg_proc metadata
pg_namespace metadata
pg_class metadata
ACL/grant metadata
```

**Prohibited:**

```
auth.users row content
account rows
staff rows
business data
INSERT
UPDATE
DELETE
GRANT
REVOKE
ALTER ROLE
function invocation with side effects
SECURITY DEFINER mutation invocation
```

## §10. Provider metadata authorization

Allowed future metadata, per the certified runbook §19/§21, is limited
to source-backed, non-secret configuration and inventory surfaces:

**Allowed:**

```
project configuration metadata
deployment inventory
function inventory
cron/scheduled-job metadata
build/deployment identifiers
environment-variable NAMES
scope assignments
credential assignment metadata without values
```

**Prohibited:**

```
secret values
token plaintext
passwords
connection strings
JWTs
private keys
API bearer tokens
real-user data
```

## §11. Internal documentation authorization

For SYS-5 (internal runbooks / operator-process documentation), a future
authorized read is limited to information required to answer F7 and F10.
It does **not** authorize collecting:

```
real staff identity
personal data
unrelated operational secrets
customer data
```

If a reviewed source document contains unrelated sensitive material, the
certified runbook's redaction rule (§29) applies: extract only the
minimal metadata needed for F7/F10, and redact the rest. This is
unchanged by this packet.

## §12. Technical executor model

Two distinct roles are defined, and this packet does not conflate them:

```
PROJECT_OWNER:      policy authorization authority (this packet's decisions, §15/§26)
TECHNICAL_EXECUTOR:  bounded operational read-only executor of an already-authorized runbook step
```

`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` §5 establishes, as
accepted governance, that **Stage-6 approval authority** — the authority
to approve, resolve, or decide a policy item — carries
`DEFAULT_DELEGATION: NOT_ALLOWED` and `TEMPORARY_DELEGATION: NOT_ALLOWED_
BY_DEFAULT`, with no override or emergency-proxy provision created by
that record, and any change to that model requiring "a new, equally
explicit owner governance decision" (§15 of that document).

That established constraint governs **decision-making authority** — who
may approve or resolve Policy Item 7. It does not, on its own, speak to
whether a distinct, non-deciding, mechanically-bounded act (performing
the already-defined read-only steps of an already-approved runbook, with
no discretion over what is collected or how it is interpreted) may be
carried out by someone other than the Project Owner. No canonical or
certified document read this round explicitly authorizes such a
delegated-execution model either — the phrase "delegated technical
execution" and the concept of a bounded technical-executor role do not
appear as an already-settled precedent in any source document read this
round (`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`,
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`, the certified F1–F11 runbook, or
the Policy Item 5/6 decision records).

Accordingly, this packet does **not** assert that delegated technical
execution is already permitted. It presents the distinction between the
two roles as a model for the Project Owner to rule on, and leaves that
ruling to Decision F (§15/§26). The Project Owner does not need to
personally hold production read credentials or be the literal hands-on
executor in order to retain full approval authority — but whether anyone
else may be authorized to execute is itself an open decision, not a
settled fact.

```
TECHNICAL_EXECUTOR_SELECTION: NOT_MADE
```

No specific human is named, implied, or assigned anywhere in this
document.

## §13. Executor capability ceiling

The maximum permitted capability set for any future technical executor,
if the Project Owner authorizes delegated execution (Decision F):

**Permitted:**

```
provider read-only metadata viewer
deployment inventory viewer
database metadata reader
internal-documentation reader
local repository reader
```

**Forbidden, under all circumstances:**

```
write
admin
owner
billing
secret-management
user-management
deployment mutation
credential rotation
DB mutation
```

## §14. Executor session boundary

A future execution session, if authorized, must satisfy every one of the
following before it begins and throughout its run:

```
isolated session
purpose limited to Policy7 F1–F11
no unrelated exploration
no persistence of secrets
no copy of credentials into repository
no credential output into chat/logs/evidence
only redacted evidence retained
STOP on scope expansion
```

These mirror the certified runbook's own stop conditions (§31) and
evidence/redaction schema (§28–§29); this packet adds no new technical
requirement beyond restating them as session-entry conditions for a
future executor.

## §15. Project Owner authorization decisions

The following decisions require Project Owner approval. None is made or
implied here; every box below is unchecked in the source document.

```
DECISION A — AUTHORIZE EXECUTION?
[ ] YES — authorize bounded read-only Policy7 F1–F11 topology fact-finding
[ ] NO  — do not authorize execution

DECISION B — PROVIDER AUTHENTICATION?
[ ] YES — permit authentication only to explicitly approved read-only provider surfaces
[ ] NO

DECISION C — DATABASE METADATA ACCESS?
[ ] YES — permit metadata-only PostgreSQL catalog access
[ ] NO

DECISION D — DEPLOYMENT / SERVERLESS INVENTORY ACCESS?
[ ] YES — permit read-only deployment/serverless inventory access
[ ] NO

DECISION E — INTERNAL OPERATIONAL DOCUMENTATION?
[ ] YES — permit minimal read-only operational-process document review
[ ] NO

DECISION F — DELEGATED TECHNICAL EXECUTOR?
[ ] YES — permit a separately identified bounded technical executor
[ ] NO
```

## §16. Conditional authorization

Authorization is composable, not all-or-nothing:

- If the Project Owner authorizes **B** (provider authentication) but
  **not C** (database metadata access), execution may collect only the
  facts answerable without SYS-2: F1, F2, F5 (fully), plus whatever
  portion of F8/F9/F10 is reachable via SYS-3 under Decision D. F3, F4,
  and the DB-half of F6/F7 become `BLOCKED_PERMISSION`.
- If the Project Owner denies **D**, F8/F9/F10 become `BLOCKED_
  PERMISSION`, and — because F9, F10, and F11 all strictly depend on F8
  per the certified runbook's dependency rules (§16–§18, §26) — F9 and
  F10 cannot be marked `VERIFIED` or resolved `INCONCLUSIVE` by vacuity;
  they remain `BLOCKED_PERMISSION` rather than being inferred.
- If the Project Owner denies **E**, the documentation half of F7 and
  F10 becomes `BLOCKED_PERMISSION`; the DB-metadata half of F7 (under
  Decision C) may still proceed independently if C is granted.
- **No substitution rule exists.** If a system is denied, execution does
  not reach for a more-privileged or different source to answer the same
  fact. The fact is marked `BLOCKED_PERMISSION` and left there.
- No escalation is ever implied by a partial `YES` — each decision is
  independent and does not expand any other.

## §17. Authorization manifest schema

The schema a future, real authorization record would populate. No
instance of this schema is populated in this round.

```
AUTHORIZATION_ID
POLICY_ITEM
APPROVING_ROLE
APPROVAL_STATUS
APPROVED_FACT_IDS
APPROVED_SYSTEM_IDS
APPROVED_ACCESS_CLASSES
APPROVED_PERMISSION_CEILINGS
APPROVED_EXECUTOR_ROLE
AUTHORIZATION_TIMESTAMP
SOURCE_ACCEPTED_HEAD
EXPIRATION / FRESHNESS_MODEL
PROHIBITED_ACTIONS
STOP_CONDITIONS
EV_H_ALLOWED
WRITER_SWITCH_ALLOWED
M8_CHANGE_ALLOWED
```

## §18. Authorization status taxonomy

Exactly six statuses, no others:

```
NOT_REQUESTED
PREPARED_FOR_PROJECT_OWNER
AUTHORIZED
PARTIALLY_AUTHORIZED
DENIED
BLOCKED
```

Current state of this round's authorization object:

```
AUTHORIZATION_STATUS: PREPARED_FOR_PROJECT_OWNER
```

`AUTHORIZED` is never set by this round, regardless of how complete the
packet is — only a genuine Project Owner decision round may set it.

## §19. Authorization scope ceiling

A hard ceiling that even a future full `YES` authorization can never
exceed without a separate governance round:

```
READ_ONLY
METADATA_ONLY
F1–F11_ONLY
NO_REAL_USER_DATA
NO_SECRET_CAPTURE
NO_MUTATION
NO_EV_H
NO_WRITER_SWITCH
NO_M8_ADVANCE
```

## §20. Stop conditions

All stop conditions certified in the F1–F11 runbook (§31) are preserved
unaltered and apply in full to any future execution. This packet adds
the following **authorization-specific** stop conditions, which apply
before or during any future execution regardless of runbook-level state:

```
authorization absent
authorization expired/stale, if source defines such a state (none currently does — see §23)
system not explicitly approved
fact ID not explicitly in approved scope
required permission exceeds approved ceiling
technical executor not authorized
authentication requires a stronger role than approved
provider exposes a secret value unexpectedly
real-user data becomes unavoidable
metadata-only query proves insufficient and a write test appears necessary
conflicting evidence requires scope expansion
```

Any of these halts execution for the affected fact, or the whole round
if systemic, and is reported — never silently worked around, retried
with broader access, or treated as a pass.

## §21. Authorization vs fact status

These two states are tracked independently and never inferred from one
another:

- `Fact: NOT_COLLECTED` with `Authorization: AUTHORIZED` is a valid,
  expected state before collection begins.
- `Fact: BLOCKED_PERMISSION` does **not** cause authorization to expand
  — it is a terminal state for that fact under the current authorization,
  not a trigger for broader access.
- `Fact: CONFLICTING` does **not** trigger broader access — conflicts are
  reconciled per the certified runbook §27, never by escalating
  permission.

## §22. Evidence retention / storage

Any future execution's evidence follows the certified runbook's evidence
package schema (§28) and redaction rules (§29) exactly — this packet
creates no new evidence and no new schema.

What may be retained: the populated evidence-package fields
(`FACT_ID`, `COLLECTION_TIMESTAMP`, `SOURCE_SYSTEM`, `SOURCE_SURFACE`,
`ACCESS_CLASS`, `IDENTIFIER/OBJECT NAME`, `OBSERVED_METADATA`,
`REDACTED_FIELDS`, `VERIFICATION_METHOD`, `CROSS_CHECK`, `FACT_STATUS`,
`AUDITOR_NOTES`) — consistent with how prior Stage-6 external-evidence
items in `STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.md` record retention
("Attached to this runbook's evidence log").

What must be redacted before retention, per the certified runbook §29:

```
tokens
passwords
secret values
private keys
JWTs
connection strings
real user emails
real user names
real user UUIDs (unless canonical governance specifically requires one, in a later, separately authorized package)
```

```
EVIDENCE_RETENTION_DURATION: UNDEFINED
```

No canonical source read this round (the certified F1–F11 runbook, the
external evidence runbook, or `DEFERRED_EXTERNAL_GATES.md`) defines a
numeric retention duration for this evidence class. Retention must be
limited to governance need and must never contain secrets or real-user
data. No duration is invented here.

## §23. Freshness / authorization validity

```
AUTHORIZATION_NUMERIC_VALIDITY_WINDOW: UNDEFINED
```

No canonical source defines a numeric timeout for this authorization
class. Instead, authorization must correspond to the same relevant
provider/configuration state used during execution — this mirrors the
certified runbook's own per-fact `FRESHNESS_REQUIREMENT: NUMERIC_
FRESHNESS_WINDOW: UNDEFINED` pattern (§8–§18 of that document). If
material provider configuration, deployment inventory, or DB role/grant
state changes between a Project Owner's authorization decision and
actual execution, the authorization scope for the affected system must
be revalidated before that execution proceeds.

## §24. Revocation semantics

```
The Project Owner may revoke a future authorization before or during execution.
```

If revoked:

```
STOP immediately
no further provider calls
preserve only already-valid redacted evidence
mark remaining facts: BLOCKED_SCOPE
```

No technical revocation mechanism (kill switch, credential-expiry
automation, session-termination tooling) is implemented by this round —
only the governance semantics are defined here, for a future round to
implement if and when execution is actually authorized.

## §25. Partial authorization behavior

Example (illustrative only — no real approval state):

```
Supabase console (SYS-1):        AUTHORIZED
Postgres metadata (SYS-2):       DENIED
Deployment inventory (SYS-3):    AUTHORIZED
```

Under such a state, a future executor proceeds only with the authorized
systems (SYS-1, SYS-3). Facts requiring the denied system (F3, F4, the
DB-half of F6/F7) become `BLOCKED_PERMISSION`. They are never inferred
from the authorized systems' findings, and no substitute, more-privileged
source is used to answer them instead. This mirrors §16 above and the
certified runbook's own no-escalation rule (§26).

## §26. Project Owner blank decision form

```
POLICY ITEM 7 — READ-ONLY FACT-FINDING EXECUTION AUTHORIZATION

PROJECT_OWNER_DECISION:      NOT_MADE
EXECUTION_AUTHORIZATION:     NOT_AUTHORIZED

[ ] AUTHORIZE bounded F1–F11 read-only fact-finding execution
[ ] DENY execution

Provider / system scopes:

[ ] Supabase read-only configuration / metadata access
[ ] PostgreSQL metadata-only catalog access
[ ] Deployment / serverless inventory read access
[ ] Vendor public documentation review
[ ] Internal operational-documentation review

Delegated technical executor:

[ ] Permit bounded delegated technical executor
[ ] Do not permit delegated executor

Hard boundaries:

- no real-user data
- no staff identity collection
- no secret capture
- no service_role
- no writes
- no mutation
- no EV-H
- no writer switch
- no M8 advancement
```

No box above is pre-checked.

## §27. What authorization would authorize

If the Project Owner later approves some or all of §15/§26's decisions,
that approval would authorize, and only:

```
the explicitly selected read-only scopes
F1–F11 only
the accepted access classes (§5 above / certified runbook §5)
the approved minimum permission ceilings (§5, §19 above)
execution strictly under the accepted stop/redaction rules (certified runbook §26–§31; §20–§22 above)
```

## §28. What authorization would NOT authorize

Even a full future `YES` across every decision in §15/§26 would **not**
authorize any of the following. Each requires its own, separate
governance round:

```
Policy7 fencing mechanism selection
Policy7 approval/resolution
EV-H
credential rotation
credential revocation
DB GRANT/REVOKE
routing removal
feature switch mutation
deployment mutation
epoch implementation
command-owner implementation
process drain
writer switch
TARGET_AUTHORITY
Stage6 canary
production cutover
legacy read-only
legacy retirement
M8 advancement
```

## §29. EV-H separation

```
EV_H:          BLOCKED
EV_H_BLOCKER:  POLICY7_MECHANISM_UNRESOLVED
```

This packet's subject — authorization for topology fact-finding
execution — is explicitly **not** `EV-H` authorization. Per the
certified runbook §33, `EV-H` requires both (a) a Policy Item 7 mechanism
selected by the Project Owner, and (b) a separate `EV-H` execution
authorization. Nothing in this packet advances, blends into, or
substitutes for either.

## §30. Policy state

Preserved exactly, verified fresh this round against
`STAGE6_POLICY_APPROVAL_DOSSIERS.md`:

```
POLICIES_APPROVED:              2 / 8
POLICIES_RESOLVED:              2 / 8
POLICY7_APPROVED:               NO
POLICY7_RESOLVED:               NO
POLICY7_MECHANISM_SELECTION:    UNRESOLVED
POLICY7_DECISION_READINESS:     BLOCKED_BY_EXTERNAL_FACTS
ITEM4_STATUS:                   NOT_READY
```

## §31. Production / M8 state

Preserved exactly:

```
PRODUCTION_WIRING:                          ABSENT
WRITER_SWITCH:                              NONE
ACCOUNT_LIFECYCLE_M8:                       LEGACY_AUTHORITY
TARGET_AUTHORITY:                           NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:        NOT_AUTHORIZED
PRODUCTION_CUTOVER:                         NOT_AUTHORIZED
```

## §32. Historical Low ledger

Preserved exactly, unaltered, total 5:

**OPEN (3):**
1. `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`
2. `W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`
3. `W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`

**CLOSED (2):**
4. `W2_D_CANARY_GAP_PREMATURE_RECOVERY`
5. `W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`

```
HISTORICAL_LOW_LEDGER_COUNT: 5
```

## §33. Non-ledger observations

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

No observation above is closed, narrowed, or reclassified by this round.

## §34. Candidate-specific Low

Preserved separately, unmixed with Policy Item 7 authorization
preparation:

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

Concerns the V008 staff-identity local reconciler's self-restoration
behavior — a target-side, local-only implementation concern, not the
legacy production writer topology this packet prepares an authorization
decision for.

## §35. Next safe action

```
POLICY7_DECISION_READINESS: BLOCKED_BY_EXTERNAL_FACTS
```

This round does not request, and cannot substitute for, the Project
Owner's decision. After this artifact is independently audited and
final-certified, the single next safe category is:

```
NEXT_ACTION: STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_PROJECT_OWNER_EXECUTION_AUTHORIZATION_DECISION
```

That later round may ask the Project Owner to explicitly approve or deny
the scopes defined in §15/§26 above. It still must not automatically
execute external fact-finding — only an explicit `AUTHORIZED` or
`PARTIALLY_AUTHORIZED` outcome from that round, followed by a further
separate execution round, could ever result in real access.
