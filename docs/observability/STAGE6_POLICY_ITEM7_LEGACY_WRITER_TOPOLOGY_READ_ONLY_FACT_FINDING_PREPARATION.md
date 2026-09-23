```
DOCUMENT_TYPE: SAFE_NON_CANONICAL_READ_ONLY_FACT_FINDING_PREPARATION
ARTIFACT_AUTHORITY: SAFE_NON_CANONICAL
POLICY_ITEM: 7
PURPOSE: LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_EXECUTION_PREPARATION_ONLY
SOURCE_ACCEPTED_HEAD: 46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb
PROJECT_OWNER_DECISION: NOT_MADE
POLICY7_MECHANISM_SELECTION: UNRESOLVED
EXTERNAL_FACT_FINDING_EXECUTED: NO
EXTERNAL_PROVIDER_ACCESS_PERFORMED: NO
PRODUCTION_DATABASE_ACCESS_PERFORMED: NO
EV_H_COLLECTED: NO
AI_DECISION_AUTHORITY: NONE
PRODUCTION_AUTHORITY: NONE
```

# Stage 6 — Policy Item 7 — Legacy Writer Topology — Read-Only External Fact-Finding — Execution Preparation

## §0. Authority and scope

This document is **preparation only**. It converts the accepted F1–F11
external fact inventory (`STAGE6_POLICY_ITEM7_LEGACY_WRITER_FENCING_
MECHANISM_DECISION_PREPARATION.md` §21) into a complete, safe,
executable-in-a-future-round read-only fact-finding runbook. It does
**not** execute fact-finding, does **not** access any external provider,
does **not** connect to Supabase, Vercel, or any production Postgres
instance, does **not** use production credentials, does **not** collect
`EV-H`, and does **not** select a writer-fencing mechanism. Its
authority is `SAFE_NON_CANONICAL` — it enters no canonical precedence
chain and modifies no canonical document.

## §1. Accepted lineage and current Policy Item 7 state

```
SOURCE_ACCEPTED_HEAD:                          46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb
PREVIOUS_DECISION_PREPARATION_HEAD:            46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb (PASS/CLOSED)
PREVIOUS_REMEDIATION_HEAD:                     46cfedb5c2cd4fc1d8abdb7bbfffa4c672abc3fb (PASS/CLOSED)
FAILED_HISTORICAL_CANDIDATE:                   17a865947d1484ca952126617267d7dc2576661e (NOT_ACCEPTED)
MAIN (untouched):                              2922cadccd248176e8a39d4c8d8c642f8aedadb7
PROJECT_OWNER_DECISION:                        NOT_MADE
POLICY7_MECHANISM_SELECTION:                   UNRESOLVED
POLICY7_APPROVED:                              NO
POLICY7_RESOLVED:                              NO
POLICY7_DECISION_READINESS:                    BLOCKED_BY_EXTERNAL_FACTS
LEGACY_WRITER_TOPOLOGY_STATUS:                 PARTIALLY_PROVEN
EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE:    YES
DASHBOARD_PATH_EXCLUSIVITY:                    NOT_PROVEN_EXCLUSIVE
EXTERNAL_FACT_GAP_COUNT:                       11
MINIMUM_DECISION_FACT_SET:                     F1–F11
EXTERNAL_FACT_FINDING_EXECUTED:                NO
EV_H:                                          BLOCKED
EV_H_BLOCKER:                                  POLICY7_MECHANISM_UNRESOLVED
WRITER_SWITCH:                                 NONE
ACCOUNT_LIFECYCLE_M8:                          LEGACY_AUTHORITY
TARGET_AUTHORITY:                              NOT_AUTHORIZED
```

**Certified option state (unaltered by this round):**

| # | Mechanism | Classification |
|---|---|---|
| 1 | Routing removal | POTENTIALLY_VIABLE_PENDING_FACTS |
| 2 | Feature / ownership switch | POTENTIALLY_VIABLE_PENDING_FACTS |
| 3 | DB role / write-privilege revocation | POTENTIALLY_VIABLE_PENDING_FACTS |
| 4 | Deployment-generation fencing | POTENTIALLY_VIABLE_PENDING_FACTS |
| 5 | Epoch fencing | POTENTIALLY_VIABLE_PENDING_FACTS |
| 6 | Command-owner generation | POTENTIALLY_VIABLE_PENDING_FACTS |
| 7 | Credential revocation | POTENTIALLY_VIABLE_PENDING_FACTS |
| 8 | Process drain + ownership lease | POTENTIALLY_VIABLE_PENDING_FACTS |
| 9 | Equivalent independently-verifiable mechanism | INSUFFICIENT_EVIDENCE / NO_EQUIVALENT_MECHANISM_IDENTIFIED |

These classifications are **not** altered, ranked, or scored by this
preparation round.

## §2. Preparation-only boundary

This round performs **zero** external actions. Every action described
in §8–§24 below is a **future**, separately authorized action. This
document contains no evidence, no collected fact, no provider response,
and no database query result — only the specification of what a future,
authorized round would do, and the safety rails that bind it. Per
`DEFERRED_EXTERNAL_GATES.md` §8, "provider authentication" is itself one
of the enumerated categories requiring mandatory human approval before
execution — this preparation cannot and does not substitute for that
approval.

## §3. Exact accepted F1–F11 inventory (imported verbatim, no renumbering, no merging)

Source: `STAGE6_POLICY_ITEM7_LEGACY_WRITER_FENCING_MECHANISM_DECISION_
PREPARATION.md` §21, read fresh this round and confirmed to contain
exactly eleven unique fact IDs (F1–F11), no duplicates, no gaps.

| FACT_ID | QUESTION | WHY_REQUIRED | WHICH_OPTIONS_DEPEND_ON_IT | SOURCE_SYSTEM_EXPECTED | RISK_IF_UNKNOWN | CAN_REPOSITORY_ANSWER |
|---|---|---|---|---|---|---|
| F1 | Is the Supabase Dashboard's suspend/reactivate action routed through any edge/path this repository's organization controls? | Determines Option 1 viability | 1 | Supabase project configuration / dashboard architecture | Selecting Option 1 without this could produce an unverifiable, non-fenced "fence" | NO |
| F2 | Does the Supabase Dashboard UI consult any application-level feature switch before writing? | Determines Option 2 viability | 2 | Supabase dashboard internals (vendor) | Same as F1 for Option 2 | NO |
| F3 | Which Postgres DB role does the Supabase Dashboard's suspend/reactivate write execute as? | Determines whether Option 3 can be scoped without collateral impact | 3 | Supabase-hosted Postgres instance | Revoking too broad a role could break unrelated (non-staff) legacy functionality | NO |
| F4 | Is that role (F3) shared with non-staff-cohort accounts' legitimate legacy writes? | Determines Option 3's scope-leakage risk | 3 | Same as F3 | A shared-role revocation could unintentionally fence non-staff accounts, violating the requirement that non-staff accounts remain mutable via legacy | NO |
| F5 | Can Supabase operator access be scoped per-account, or only revoked/granted at the project/operator level? | Determines Option 7 viability and blast radius | 7 | Supabase's own operator-access/IAM model | An operator-level-only revocation could remove legitimate operator access to non-staff accounts too | NO |
| F6 | Does the Supabase Dashboard's suspend/reactivate write path, or any other Policy Item 7-relevant legacy writer (per F8), pass through any shared database function, API endpoint, or command-handling layer capable of enforcing an epoch, version, or command-owner-generation check before the write commits? | Determines Option 5 and Option 6 viability | 5, 6 | Supabase product internals (vendor) / production application architecture | An epoch or command-owner-generation fence built on a non-existent or bypassable verification point would be an ambiguous, non-independently-verifiable fence | NO |
| F7 | Does any direct SQL/operator/provider-console path exist to mutate account standing outside the Supabase Dashboard UI itself, or outside any single proposed application-level fence point (routing, switch, DB role, generation/epoch check, or lease)? | Confirms whether W-LEGACY-1 is the sole legacy writer, or whether an undiscovered second writer or bypass path exists | All (1–8) | Supabase project operational practice / organizational process | If a second path exists, any fence scoped only to one proposed enforcement point would be incomplete, violating requirement A | NO |
| F8 | Does any production Policy Item 7-relevant writer exist as an independently deployed service, serverless function, scheduled job, or background worker outside this repository's visibility (i.e., besides the Supabase Dashboard UI itself)? | Establishes the base production topology fact that Options 4, 5, 6, and 8 each depend on | 4, 5, 6, 8 | Cloud/provider deployment inventory (Vercel, Supabase Edge Functions, any connected serverless/cron platform) | Selecting or ruling out Options 4/5/6/8 without this fact risks either a false `NOT_APPLICABLE` or a fence that misses a real writer | NO |
| F9 | If such a writer (F8) exists, does it possess, expose, or could it be made to carry a deployment-generation identity (e.g. a build/version/instance tag) that could be checked and enforced at an authoritative write boundary? | Determines Option 4 viability | 4 | Deployment manifests / runtime metadata of any discovered writer | Selecting Option 4 without this could produce an unverifiable, non-fenced "fence" | NO |
| F10 | Does any external background process, worker, or the Supabase Dashboard's own operator-session model hold long-lived writer authority, in-flight work, queue ownership, or lease-like ownership semantics that would require an explicit drain/handoff step? | Determines Option 8 viability | 8 | Background-worker/queue-consumer configuration and operational documentation | Selecting Option 8 without this could assume a "process" to drain that does not actually exist, or miss one that does | NO |
| F11 | If a generation/epoch/owner-verification enforcement point were introduced (per Options 4, 5, or 6), could the Supabase Dashboard's own manual/provider-managed writes bypass it entirely (i.e., write through a path that never reaches the new enforcement point)? | Determines whether Options 4, 5, 6, or 8 could be silently bypassed by the dashboard itself | 4, 5, 6, 8 | Supabase product architecture / production application architecture | An enforcement point the dashboard can bypass would produce exactly the ambiguous/non-independently-verifiable fence outcome the writer-fencing invariants forbid | NO |

```
IMPORT_VERIFICATION: EXACT_MATCH — 11 unique fact IDs, no renumbering, no merge, no deletion, no reinterpretation.
```

## §4. Fact-status taxonomy

Exactly six statuses are used for any future collected fact — no others:

```
NOT_COLLECTED
VERIFIED
INCONCLUSIVE
CONFLICTING
BLOCKED_PERMISSION
BLOCKED_SCOPE
```

No `PASS`/`FAIL` is ever assigned to a raw fact. Every fact in this
document currently carries `NOT_COLLECTED` (§8–§18).

## §5. Access-class taxonomy

Every future action is classified as exactly one of:

```
PUBLIC_DOCUMENTATION_READ
LOCAL_CONFIGURATION_READ
PROVIDER_METADATA_READ
DATABASE_METADATA_READ
ORGANIZATIONAL_PROCESS_READ
DEPLOYMENT_METADATA_READ
ARCHITECTURE_COMPARISON_READ
```

If a required action for any F1–F11 does not fit one of these seven
classes, this document's rule is: **STOP** — no mutation class is
invented anywhere below. No fact in §8–§18 required inventing an eighth
class.

## §6. Least-privilege model

For every external step, the **lowest** permission that makes read-only
inspection possible is specified (§8–§18, `REQUIRED_PERMISSION`). None
of the following is ever required by any step in this document:

```
Owner
Admin
service_role (Supabase Auth Admin API key)
DB superuser
write credentials
```

Where a step's `REQUIRED_PERMISSION` is broader than a plain viewer/
metadata-only role because the external system offers no finer-grained
read-only role, that step is explicitly flagged:

```
ELEVATED_ACCESS_REQUIRED: YES
EXECUTION_BLOCKED_PENDING_SEPARATE_AUTHORIZATION: YES
```

No step in §8–§18 currently requires this flag — every step's
`REQUIRED_PERMISSION` is a viewer/metadata-only role. If a future
authorized round discovers that a viewer role is in fact insufficient
for a given surface, that step reverts to `ELEVATED_ACCESS_REQUIRED:
YES` and stops pending separate authorization; the elevated permission
is never used in a preparation round.

## §7. External system inventory

| SYSTEM_ID | SYSTEM | WHY_NEEDED | FACT_IDS | MIN_PERMISSION | EXPECTED_SURFACE | REAL_DATA_EXPOSURE_RISK | SECRET_EXPOSURE_RISK | MUTATION_RISK | REQUIRED_REDACTION | EXECUTION_AUTHORIZATION_STATUS |
|---|---|---|---|---|---|---|---|---|---|---|
| SYS-1 | Supabase project console (configuration/dashboard/IAM) | Determine routing, switch-consultation, and operator-access-scoping facts for the Dashboard's own suspend/reactivate action | F1, F2, F5 | Supabase project viewer (read-only) | Project Settings, Auth configuration pages, Team/Members (IAM) page | LOW — configuration pages, not row data | NONE — no key/token displayed in configuration-only views | NONE — read-only navigation | Any account/member identifiers unrelated to the fact being checked | NOT_AUTHORIZED |
| SYS-2 | Supabase-hosted Postgres instance (metadata catalogs only) | Determine which DB role the Dashboard's writes execute as, its grant scope, and whether a shared verification point exists | F3, F4, F6 (DB half), F7 (DB half) | Postgres metadata-only role (read-only catalog access; SQL editor session scoped to `information_schema`/`pg_catalog`/`pg_roles`/`pg_proc` only) | `pg_roles`, `information_schema.role_table_grants`, `information_schema.routine_privileges`, `pg_proc`, `pg_namespace`, `pg_class` (metadata only) | NONE if scoped strictly to catalog/metadata tables — row-level `auth.users` access is explicitly out of scope | NONE — catalog metadata contains no secret values | NONE — `SELECT`-only against catalog views | Any role name that itself encodes a real identity (none expected in standard Supabase role naming) | NOT_AUTHORIZED |
| SYS-3 | Deployment/serverless/cron inventory (Vercel project console; Supabase Edge Functions list; any other connected serverless/cron/queue platform) | Enumerate whether any Policy Item 7-relevant writer exists outside repository visibility, and its generation/version metadata | F8, F9, F10 | Deployment-inventory viewer (read-only project/console viewer) | Project deployments list, Edge Functions list, scheduled-function/cron configuration list, environment-variable **name** listing | LOW — service/function names and metadata only | NONE — environment variable **values** are never read, only names/scope | NONE — list/inspect only, no redeploy, no config change | Any environment-variable value; any customer-identifying naming | NOT_AUTHORIZED |
| SYS-4 | Vendor public documentation / Supabase support channel | Cross-check F1, F2, F5, F6 against Supabase's own published architecture and IAM model | F1, F2, F5, F6 | None beyond existing public/support access | Supabase public docs; a read-only, informational support inquiry | NONE — public/vendor-facing only | NONE | NONE | N/A — no internal data shared with the vendor | NOT_AUTHORIZED |
| SYS-5 | Internal operational runbooks / process documentation (if any exist) | Determine whether any non-dashboard operator path exists, and whether any background process holds lease-like writer authority | F7, F10 | Existing internal document-viewer access | Existing runbook/process documents, if any | LOW — internal process documentation only | NONE | NONE — read-only document review | Real staff names beyond role titles | NOT_AUTHORIZED |

No system outside SYS-1 through SYS-5 is source-backed for F1–F11; none
is added.

## §8. Fact F1 — collection specification

```
FACT_ID:                       F1
EXACT_ACCEPTED_QUESTION:       Is the Supabase Dashboard's suspend/reactivate action routed through any edge/path this repository's organization controls?
DEPENDENT_OPTIONS:             1
SOURCE_SYSTEM:                 SYS-1 (Supabase project console) + SYS-4 (vendor documentation)
SOURCE_OBJECT:                 Project API/Auth configuration pages; any configured webhook/edge-function hooks on Auth Admin actions
ACCESS_CLASS:                  PROVIDER_METADATA_READ (primary); PUBLIC_DOCUMENTATION_READ (cross-check)
REQUIRED_PERMISSION:           Supabase project viewer (read-only)
READ_ONLY_ACTION:              Inspect the project's Auth/API configuration pages for any custom routing, webhook, or edge-function interposition on the Dashboard's Auth Admin suspend/ban action; read Supabase's published architecture documentation for whether Dashboard actions call the Auth Admin API directly with no interposable customer-controlled edge.
EXPECTED_EVIDENCE:             A description of the Dashboard's suspend-action call path (direct-to-vendor-API vs. any customer-configurable intermediary) with a citation to the configuration page or documentation observed.
EVIDENCE_CAPTURE_FORMAT:       Redacted screenshot or text excerpt of the configuration page + documentation citation (URL, section).
REDACTION_RULE:                Redact any API key, project ref beyond what is needed for traceability, and any unrelated project member identity visible in the same view.
PROHIBITED_DATA:                Secret values; any `auth.users` row content; any real user identity.
VERIFIED_CRITERIA:             The configuration page and vendor documentation agree, unambiguously, that the Dashboard's suspend action either does or does not pass through a customer-controlled edge.
INCONCLUSIVE_CRITERIA:         Configuration page shows no explicit setting and vendor documentation does not address the question directly.
STOP_CRITERIA:                 Any indication that answering this requires triggering a real suspend action, or accessing anything beyond configuration/documentation.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must represent the same external configuration state used for the later Project Owner decision; re-verify if the project's Auth/API configuration changes before that decision.
CROSS_CHECK_SOURCE:            Vendor documentation (SYS-4) cross-checked against the live configuration page (SYS-1).
DEPENDENCY_ON_OTHER_FACTS:     None.
MAY_BATCH_WITH:                F2, F5 (same SYS-1 console session).
DO_NOT_BATCH_WITH:              F3, F4, F6, F7 (different access class — DB metadata; would broaden a single session's permission scope unnecessarily).
```

## §9. Fact F2 — collection specification

```
FACT_ID:                       F2
EXACT_ACCEPTED_QUESTION:       Does the Supabase Dashboard UI consult any application-level feature switch before writing?
DEPENDENT_OPTIONS:             2
SOURCE_SYSTEM:                 SYS-1 (Supabase project console) + SYS-4 (vendor documentation / support)
SOURCE_OBJECT:                 Project configuration pages (feature-flag/remote-config integrations, if any); vendor documentation on Dashboard write internals
ACCESS_CLASS:                  PROVIDER_METADATA_READ (primary); PUBLIC_DOCUMENTATION_READ (cross-check)
REQUIRED_PERMISSION:           Supabase project viewer (read-only); no elevated access for the documentation/support half
READ_ONLY_ACTION:              Inspect project configuration for any connected feature-flag/remote-config integration reachable by the Dashboard's Auth Admin write path; submit a read-only, informational vendor support inquiry asking whether the Dashboard UI consults any customer-configurable switch before executing a suspend/ban mutation.
EXPECTED_EVIDENCE:             A definitive statement (from configuration inspection and/or vendor confirmation) on whether any switch-consultation point exists.
EVIDENCE_CAPTURE_FORMAT:       Redacted configuration excerpt; vendor response text (redacted of any account-specific identifiers).
REDACTION_RULE:                Redact API keys, project refs beyond traceability needs, and any support-ticket requester PII beyond what is organizationally necessary.
PROHIBITED_DATA:                Secret values; real user data; real staff identity beyond the requester's own organizational role.
VERIFIED_CRITERIA:             Vendor confirms (or configuration unambiguously shows) presence or absence of a switch-consultation point.
INCONCLUSIVE_CRITERIA:         Vendor response is non-committal or configuration inspection is inconclusive.
STOP_CRITERIA:                 Any requirement to toggle a real switch, or to test the Dashboard's behavior against a real account to observe the answer.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must represent the same external configuration state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            Vendor support response (SYS-4) cross-checked against project configuration (SYS-1).
DEPENDENCY_ON_OTHER_FACTS:     None.
MAY_BATCH_WITH:                F1, F5 (same SYS-1 console session).
DO_NOT_BATCH_WITH:              F3, F4, F6, F7 (DB metadata access class).
```

## §10. Fact F3 — collection specification

```
FACT_ID:                       F3
EXACT_ACCEPTED_QUESTION:       Which Postgres DB role does the Supabase Dashboard's suspend/reactivate write execute as?
DEPENDENT_OPTIONS:             3
SOURCE_SYSTEM:                 SYS-2 (Supabase-hosted Postgres, metadata catalogs only)
SOURCE_OBJECT:                 `pg_roles`; `information_schema.role_table_grants` filtered to `table_schema = 'auth'`, `table_name = 'users'`
ACCESS_CLASS:                  DATABASE_METADATA_READ
REQUIRED_PERMISSION:           Postgres metadata-only role (read-only catalog access; no row-level `auth.users` access)
READ_ONLY_ACTION:              `SELECT rolname FROM pg_roles;` and `SELECT grantee, privilege_type FROM information_schema.role_table_grants WHERE table_schema = 'auth' AND table_name = 'users';` — metadata-only, no row selected from `auth.users` itself.
EXPECTED_EVIDENCE:             The set of Postgres roles holding `UPDATE`/`INSERT` privilege on `auth.users`, cross-referenced against Supabase's documented architecture (e.g. its dedicated Auth-service role) to identify which one the Dashboard's write plausibly executes as.
EVIDENCE_CAPTURE_FORMAT:       Redacted query result set (role names + privilege types only).
REDACTION_RULE:                None of the standard catalog output requires redaction if scoped to role/grant metadata only; if any row unexpectedly surfaces non-metadata content, redact it and treat as `STOP` (§31).
PROHIBITED_DATA:                Any row from `auth.users` itself; any other business-data table.
VERIFIED_CRITERIA:             Exactly one role is identified as holding the relevant write privilege, and it is corroborated by Supabase's documented service-role architecture.
INCONCLUSIVE_CRITERIA:         Multiple roles hold the relevant privilege with no way to disambiguate which one the Dashboard specifically uses from metadata alone.
STOP_CRITERIA:                 Any query would need to touch `auth.users` row content, or any role's credential/secret would need to be read.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must represent the same role/grant state used for the later Project Owner decision; re-verify if roles/grants change before that decision.
CROSS_CHECK_SOURCE:            Supabase's published architecture documentation (SYS-4) on its Auth service's dedicated Postgres role.
DEPENDENCY_ON_OTHER_FACTS:     None.
MAY_BATCH_WITH:                F4 (same catalog query session), F6 (DB half), F7 (DB half).
DO_NOT_BATCH_WITH:              F1, F2, F5, F8, F9, F10 (different access class).
```

## §11. Fact F4 — collection specification

```
FACT_ID:                       F4
EXACT_ACCEPTED_QUESTION:       Is that role (F3) shared with non-staff-cohort accounts' legitimate legacy writes?
DEPENDENT_OPTIONS:             3
SOURCE_SYSTEM:                 SYS-2 (Supabase-hosted Postgres, metadata catalogs only)
SOURCE_OBJECT:                 `information_schema.role_table_grants` (full grant list for the role identified in F3, across all tables it can write)
ACCESS_CLASS:                  DATABASE_METADATA_READ
REQUIRED_PERMISSION:           Postgres metadata-only role (same as F3)
READ_ONLY_ACTION:              `SELECT table_schema, table_name, privilege_type FROM information_schema.role_table_grants WHERE grantee = '<role from F3>';` — metadata-only, enumerating every table the F3 role can write, not only `auth.users`.
EXPECTED_EVIDENCE:             Confirmation of whether the F3 role's write privileges are scoped narrowly (e.g. only Auth-service-owned tables) or broadly shared with tables that also serve non-staff account writes.
EVIDENCE_CAPTURE_FORMAT:       Redacted query result set (table/privilege metadata only).
REDACTION_RULE:                None expected beyond standard catalog scope; any unexpected non-metadata row triggers `STOP` (§31).
PROHIBITED_DATA:                Any row content from a business-data table; any `auth.users` row.
VERIFIED_CRITERIA:             The F3 role's full grant scope is enumerable and unambiguously either isolated to Auth-service tables or shared with tables serving non-staff writes.
INCONCLUSIVE_CRITERIA:         The role's grant scope is enumerable but its practical blast radius (which real tables/accounts it would affect) cannot be determined from metadata alone.
STOP_CRITERIA:                 Any requirement to read row content to determine "sharing" empirically rather than from grant metadata.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same grant state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            F3's own role-identification result; Supabase documented architecture (SYS-4).
DEPENDENCY_ON_OTHER_FACTS:     Depends on F3 (the role must be identified first).
MAY_BATCH_WITH:                F3 (same catalog query session), F6 (DB half), F7 (DB half).
DO_NOT_BATCH_WITH:              F1, F2, F5, F8, F9, F10.
```

## §12. Fact F5 — collection specification

```
FACT_ID:                       F5
EXACT_ACCEPTED_QUESTION:       Can Supabase operator access be scoped per-account, or only revoked/granted at the project/operator level?
DEPENDENT_OPTIONS:             7
SOURCE_SYSTEM:                 SYS-1 (Supabase project console — Team/Members/IAM page) + SYS-4 (vendor IAM documentation)
SOURCE_OBJECT:                 Project Team/Members page; role-based access control settings; vendor IAM/RBAC documentation
ACCESS_CLASS:                  PROVIDER_METADATA_READ (primary); PUBLIC_DOCUMENTATION_READ (cross-check)
REQUIRED_PERMISSION:           Supabase project viewer / IAM viewer (read-only)
READ_ONLY_ACTION:              Inspect the project's Team/Members and role-based access settings for whether any resource- or record-level scoping exists beyond project-level roles; read Supabase's published IAM/RBAC documentation for the same question.
EXPECTED_EVIDENCE:             A definitive statement on whether Supabase's operator-access model supports per-account scoping, or only project/operator-level grants.
EVIDENCE_CAPTURE_FORMAT:       Redacted configuration excerpt (role names/types only, no member PII); documentation citation.
REDACTION_RULE:                Redact all real member names/emails visible on the Team/Members page; retain only role/permission structure.
PROHIBITED_DATA:                Real staff/operator identities; email addresses; any credential.
VERIFIED_CRITERIA:             Vendor documentation and live console settings agree on the scoping model (project-level-only vs. resource-scoped).
INCONCLUSIVE_CRITERIA:         Console settings show only project-level roles and documentation does not clarify whether finer scoping exists via another mechanism.
STOP_CRITERIA:                 Any requirement to view a real member's personal details beyond role/permission type, or to modify any member's access.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same IAM configuration state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            Vendor IAM documentation (SYS-4) cross-checked against the live Team/Members page (SYS-1).
DEPENDENCY_ON_OTHER_FACTS:     None.
MAY_BATCH_WITH:                F1, F2 (same SYS-1 console session).
DO_NOT_BATCH_WITH:              F3, F4, F6, F7, F8, F9, F10 (different access class).
```

## §13. Fact F6 — collection specification

```
FACT_ID:                       F6
EXACT_ACCEPTED_QUESTION:       Does the Supabase Dashboard's suspend/reactivate write path, or any other Policy Item 7-relevant legacy writer (per F8), pass through any shared database function, API endpoint, or command-handling layer capable of enforcing an epoch, version, or command-owner-generation check before the write commits?
DEPENDENT_OPTIONS:             5, 6
SOURCE_SYSTEM:                 SYS-2 (Postgres metadata) + SYS-4 (vendor documentation) — synthesized via SYS-1's architecture-comparison read
SOURCE_OBJECT:                 `pg_proc` / `pg_namespace` (function inventory on tables the F3 role can write); any documented API/RPC layer between the Dashboard and `auth.users`
ACCESS_CLASS:                  DATABASE_METADATA_READ (primary); ARCHITECTURE_COMPARISON_READ (synthesis)
REQUIRED_PERMISSION:           Postgres metadata-only role (same as F3/F4); no elevated access for the architecture-comparison half
READ_ONLY_ACTION:              `SELECT proname, pronamespace FROM pg_proc WHERE ...` (functions in schemas relevant to the F3 role's writable tables) to inventory any SECURITY DEFINER function/trigger interposed between a write and `auth.users`; compare that inventory against vendor documentation of the Auth Admin API's own internal call path.
EXPECTED_EVIDENCE:             A determination of whether any shared, enforceable verification point exists on the write path, and if so, its identifier (function/trigger/endpoint name).
EVIDENCE_CAPTURE_FORMAT:       Redacted function/trigger inventory; architecture-comparison note citing F3/F4/F8 findings and vendor documentation.
REDACTION_RULE:                None expected beyond standard catalog scope.
PROHIBITED_DATA:                Function body content beyond what is needed to confirm its existence and role (no need to read/execute function internals); any row content.
VERIFIED_CRITERIA:             A specific, shared, enforceable verification point is identified and confirmed to sit on every relevant write path (per F7's completeness check).
INCONCLUSIVE_CRITERIA:         No such point is confirmed to exist, but its absence cannot be proven either (vendor internals remain opaque).
STOP_CRITERIA:                 Any requirement to execute or modify a function to test this, or to add a new enforcement point (forbidden — analysis only, per §16 of the governing prompt).
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same function/architecture state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            F3, F4 (role/grant findings), F8 (writer inventory), vendor documentation (SYS-4).
DEPENDENCY_ON_OTHER_FACTS:     Depends on F3, F4 (DB role/grant context) and, for completeness, F8 (whether other writers also need to pass through the same point).
MAY_BATCH_WITH:                F3, F4, F7 (DB half) — same catalog-query session.
DO_NOT_BATCH_WITH:              F1, F2, F5, F8, F9, F10 (different access class); finalize only after F8 is available.
```

## §14. Fact F7 — collection specification

```
FACT_ID:                       F7
EXACT_ACCEPTED_QUESTION:       Does any direct SQL/operator/provider-console path exist to mutate account standing outside the Supabase Dashboard UI itself, or outside any single proposed application-level fence point (routing, switch, DB role, generation/epoch check, or lease)?
DEPENDENT_OPTIONS:             All (1–8)
SOURCE_SYSTEM:                 SYS-5 (internal runbooks/process documentation) + SYS-2 (Postgres metadata, cross-check)
SOURCE_OBJECT:                 Existing internal runbooks/process documents (if any); `pg_roles` login-capable role list with relevant table privileges (cross-check against F3/F4)
ACCESS_CLASS:                  ORGANIZATIONAL_PROCESS_READ (primary); DATABASE_METADATA_READ (cross-check)
REQUIRED_PERMISSION:           Existing internal document-viewer access; Postgres metadata-only role (same as F3/F4) for the cross-check half
READ_ONLY_ACTION:              Review existing internal runbooks/process documentation for any documented direct-SQL or provider-console operator path; cross-check by listing (`SELECT rolname, rolcanlogin FROM pg_roles WHERE rolcanlogin;`) every login-capable role holding privileges on `auth.users` or Policy-7-relevant tables, beyond the role identified in F3.
EXPECTED_EVIDENCE:             A determination of whether the Dashboard UI (via the F3 role) is the sole path, or whether an additional documented or role-evidenced path exists.
EVIDENCE_CAPTURE_FORMAT:       Redacted excerpt of internal documentation; redacted role-list query result.
REDACTION_RULE:                Redact real staff names beyond role titles in any internal documentation reviewed.
PROHIBITED_DATA:                Real staff identities; any row content; any credential value for a discovered login-capable role.
VERIFIED_CRITERIA:             Internal documentation and the login-capable-role list agree that no additional path exists, or both agree an additional path does exist and it is identified.
INCONCLUSIVE_CRITERIA:         No internal documentation exists to confirm either way, and the role list alone cannot distinguish an unused-but-privileged role from an actively-used second path.
STOP_CRITERIA:                 Any requirement to test a suspected second path by actually using it, or to read a discovered role's credential.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same operational-practice and role state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            F3/F4's role/grant findings (SYS-2) cross-checked against internal documentation (SYS-5).
DEPENDENCY_ON_OTHER_FACTS:     Benefits from F3/F4 being collected first (provides the baseline role to compare against).
MAY_BATCH_WITH:                F3, F4, F6 (DB half, same catalog session); independent for the documentation half.
DO_NOT_BATCH_WITH:              F1, F2, F5, F8, F9, F10 (different access class).
```

## §15. Fact F8 — collection specification

```
FACT_ID:                       F8
EXACT_ACCEPTED_QUESTION:       Does any production Policy Item 7-relevant writer exist as an independently deployed service, serverless function, scheduled job, or background worker outside this repository's visibility (i.e., besides the Supabase Dashboard UI itself)?
DEPENDENT_OPTIONS:             4, 5, 6, 8
SOURCE_SYSTEM:                 SYS-3 (deployment/serverless/cron inventory)
SOURCE_OBJECT:                 Vercel project deployments list; Supabase Edge Functions list; any other connected serverless/cron/queue platform's job list; environment-variable **name** listing per workload
ACCESS_CLASS:                  DEPLOYMENT_METADATA_READ
REQUIRED_PERMISSION:           Deployment-inventory viewer (read-only project/console viewer) on each connected provider
READ_ONLY_ACTION:              Enumerate every deployed service/function/scheduled job across all connected providers (read-only list views only); for each, read its environment-variable **names** (never values) to identify any that plausibly reference account/auth/staff mutation capability (e.g. a name suggesting a service-role or admin credential is assigned to that workload).
EXPECTED_EVIDENCE:             A complete inventory of deployed workloads, flagged for whether each plausibly participates in account-standing mutation, based on name/scope/assigned-credential-name evidence only.
EVIDENCE_CAPTURE_FORMAT:       Redacted inventory table (service name, provider, trigger type, flagged relevance, environment-variable **names** only).
REDACTION_RULE:                Never capture any environment-variable **value**; never capture a connection string.
PROHIBITED_DATA:                Secret values; token values; connection-string contents; any real user data.
VERIFIED_CRITERIA:             The full inventory across all connected providers is enumerable and every entry's relevance to Policy Item 7 is determinable from name/scope/metadata alone.
INCONCLUSIVE_CRITERIA:         The inventory is enumerable but a given workload's relevance cannot be determined without inspecting its code or secret values (which is out of scope for this fact — flag `INCONCLUSIVE`, do not escalate).
STOP_CRITERIA:                 Any requirement to read an environment-variable value, inspect deployed source code, or invoke a listed workload.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same deployment-inventory state used for the later Project Owner decision; re-verify if new deployments occur before that decision.
CROSS_CHECK_SOURCE:            Cross-check the inventory against this repository's own `services/*` tree and `scripts/migrate-service-db.ts` runner list (already-established `OBSERVED_REPOSITORY_FACT` from the decision-preparation round) — any provider-side workload with no repository counterpart is the specific signal this fact exists to surface.
DEPENDENCY_ON_OTHER_FACTS:     None (foundational — F9 and F10 depend on this).
MAY_BATCH_WITH:                None of F1–F7 (different access class); internally, all providers under SYS-3 may be enumerated together.
DO_NOT_BATCH_WITH:              F1, F2, F3, F4, F5, F6, F7 (different access class/system).
```

## §16. Fact F9 — collection specification

```
FACT_ID:                       F9
EXACT_ACCEPTED_QUESTION:       If such a writer (F8) exists, does it possess, expose, or could it be made to carry a deployment-generation identity (e.g. a build/version/instance tag) that could be checked and enforced at an authoritative write boundary?
DEPENDENT_OPTIONS:             4
SOURCE_SYSTEM:                 SYS-3 (deployment/serverless inventory — same providers as F8)
SOURCE_OBJECT:                 Deployment manifest / build metadata / instance identifiers for any writer discovered in F8
ACCESS_CLASS:                  DEPLOYMENT_METADATA_READ
REQUIRED_PERMISSION:           Deployment-inventory viewer (same as F8)
READ_ONLY_ACTION:              For each writer discovered in F8, inspect its deployment manifest / build metadata (read-only) for an existing version/build/instance identifier, and note whether the platform exposes a mechanism to check such an identifier at request time.
EXPECTED_EVIDENCE:             For each discovered writer: whether a generation identity already exists, and whether the platform supports checking it at an enforcement boundary.
EVIDENCE_CAPTURE_FORMAT:       Redacted deployment-metadata excerpt (build/version identifiers, platform capability notes).
REDACTION_RULE:                None expected beyond standard deployment-metadata scope; no secret values.
PROHIBITED_DATA:                Secret values; source code contents beyond what a manifest/build-metadata view already exposes.
VERIFIED_CRITERIA:             A generation identity's existence and checkability is confirmed or definitively absent from platform documentation/metadata.
INCONCLUSIVE_CRITERIA:         No writer was found in F8 (this fact is then `INCONCLUSIVE` by vacuity — not `VERIFIED`, since Option 4's dependency is on the absence being *proven*, not merely unobserved) or a found writer's platform does not clearly document generation-identity support.
STOP_CRITERIA:                 Any requirement to redeploy, tag, or modify a writer to test generation-identity behavior.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same deployment state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            Platform vendor documentation (SYS-4) on generation/version-identity support for the specific deployment type found.
DEPENDENCY_ON_OTHER_FACTS:     Strictly depends on F8 (cannot be evaluated until F8 establishes whether a writer exists to inspect).
MAY_BATCH_WITH:                F10 (same SYS-3 session, once F8 is complete).
DO_NOT_BATCH_WITH:              F1–F7 (different access class); must not run before F8.
```

## §17. Fact F10 — collection specification

```
FACT_ID:                       F10
EXACT_ACCEPTED_QUESTION:       Does any external background process, worker, or the Supabase Dashboard's own operator-session model hold long-lived writer authority, in-flight work, queue ownership, or lease-like ownership semantics that would require an explicit drain/handoff step?
DEPENDENT_OPTIONS:             8
SOURCE_SYSTEM:                 SYS-3 (deployment/serverless inventory) + SYS-5 (internal runbooks/process documentation)
SOURCE_OBJECT:                 Configuration/documentation of any background worker or queue consumer discovered in F8; documented operator-session lifecycle for the Dashboard itself
ACCESS_CLASS:                  DEPLOYMENT_METADATA_READ (primary); ORGANIZATIONAL_PROCESS_READ (cross-check)
REQUIRED_PERMISSION:           Deployment-inventory viewer (same as F8/F9); existing internal document-viewer access
READ_ONLY_ACTION:              For each writer discovered in F8 (if any), review its existing configuration/runbook documentation for queue-ownership, lease, heartbeat, or drain semantics; separately review whether Supabase documents any session/lease model for its own Dashboard operator sessions.
EXPECTED_EVIDENCE:             A determination of whether long-lived writer authority or lease-like semantics exist anywhere in the topology relevant to Policy Item 7.
EVIDENCE_CAPTURE_FORMAT:       Redacted configuration/documentation excerpt.
REDACTION_RULE:                Redact real staff names beyond role titles in any internal documentation.
PROHIBITED_DATA:                Real staff identities; any in-flight job's real payload/business data.
VERIFIED_CRITERIA:             Documentation/configuration unambiguously confirms presence or absence of lease-like semantics for every writer in scope.
INCONCLUSIVE_CRITERIA:         No writer was found in F8 and no documentation exists for the Dashboard's own session model, or existing documentation does not address lease/ownership semantics.
STOP_CRITERIA:                 Any requirement to observe a real in-flight job, acquire a lease, or interact with a live queue to answer this.
FRESHNESS_REQUIREMENT:         NUMERIC_FRESHNESS_WINDOW: UNDEFINED — must reflect the same configuration/documentation state used for the later Project Owner decision.
CROSS_CHECK_SOURCE:            F8's writer inventory; internal documentation (SYS-5).
DEPENDENCY_ON_OTHER_FACTS:     Strictly depends on F8.
MAY_BATCH_WITH:                F9 (same SYS-3 session, once F8 is complete).
DO_NOT_BATCH_WITH:              F1–F7; must not run before F8.
```

## §18. Fact F11 — collection specification

```
FACT_ID:                       F11
EXACT_ACCEPTED_QUESTION:       If a generation/epoch/owner-verification enforcement point were introduced (per Options 4, 5, or 6), could the Supabase Dashboard's own manual/provider-managed writes bypass it entirely (i.e., write through a path that never reaches the new enforcement point)?
DEPENDENT_OPTIONS:             4, 5, 6, 8
SOURCE_SYSTEM:                 Desk synthesis only — no new external access
SOURCE_OBJECT:                 The collected findings of F1, F3, F4, F6, F7, F8, F9, F10
ACCESS_CLASS:                  ARCHITECTURE_COMPARISON_READ
REQUIRED_PERMISSION:           None — this is a comparison of already-collected evidence, not a new external action
READ_ONLY_ACTION:              Compare the enforcement point(s) identified in F6 against every writer path enumerated by F1, F7, and F8, to determine whether the Dashboard (via the F3/F4 role) or any other discovered writer has an alternate route that does not pass through the F6 enforcement point.
EXPECTED_EVIDENCE:             A determination of whether a bypass is architecturally possible, grounded strictly in the already-collected F1/F3/F4/F6/F7/F8/F9/F10 evidence.
EVIDENCE_CAPTURE_FORMAT:       A written synthesis note citing each input fact by ID.
REDACTION_RULE:                Inherits the redaction already applied to its input facts; no new data is captured.
PROHIBITED_DATA:                None beyond what its inputs already prohibit.
VERIFIED_CRITERIA:             Every writer path identified across F1/F7/F8 is confirmed to pass through (or definitively not pass through) the F6 enforcement point.
INCONCLUSIVE_CRITERIA:         Any input fact (F6, F7, or F8) is itself `INCONCLUSIVE` or `NOT_COLLECTED`, making a definitive bypass determination impossible.
STOP_CRITERIA:                 Any temptation to resolve this by attempting a real write against a real or synthetic enforcement point rather than by architectural comparison of already-collected metadata (forbidden — analysis only).
FRESHNESS_REQUIREMENT:         Inherits the freshness of its latest-collected input fact; must be re-synthesized if any input fact is re-verified.
CROSS_CHECK_SOURCE:            All of F1, F3, F4, F6, F7, F8, F9, F10 serve as mutual cross-checks for this synthesis.
DEPENDENCY_ON_OTHER_FACTS:     Depends on F1, F3, F4, F6, F7, F8, F9, F10 all being collected first — this is deliberately the last fact synthesized.
MAY_BATCH_WITH:                N/A — no external access to batch; performed as a final desk step.
DO_NOT_BATCH_WITH:              Must not be performed concurrently with, or substituted for, any live-access step above.
```

## §19. Provider-specific safety boundaries (Supabase)

Prepared future read-only Supabase inspection is limited to:

- project configuration metadata (F1, F2)
- Auth configuration metadata (F1, F2, F3, F4, F6)
- operator/admin workflow documentation (F5, F7)
- Edge Function inventory (F8, F9)
- scheduled function / cron metadata (F8, F9, F10)
- database connection / role metadata (F3, F4, F6, F7)
- API configuration metadata (F1, F2, F6)
- provider documentation (F1, F2, F5, F6, F9)

**Never inspected:** real user rows, real user emails, JWTs, refresh
tokens, password hashes, session data, `auth.users` content, real staff
identities.

**Never invoked:** admin mutation API, `deleteUser`, `updateUser`, ban/
suspend mutation, RPC mutation, SQL mutation.

## §20. Postgres metadata-only boundary

Allowed future query classes (F3, F4, F6, F7 only):

```
pg_roles
information_schema.role_table_grants
information_schema.routine_privileges
pg_proc metadata
pg_namespace metadata
pg_class metadata
ACL/grant metadata
```

**Never queried:** business row contents; `auth.users` rows; account
standing rows; staff allow-list rows; real customer/profile rows —
unless a later, separately authorized round explicitly requires it (not
this round, and not implied by anything in this document).

**Never issued:** `INSERT`, `UPDATE`, `DELETE`, `GRANT`, `REVOKE`,
`ALTER ROLE`, or any `SECURITY DEFINER` function execution.

## §21. Deployment / serverless inventory boundary

For F8, F9, F10: read-only inspection of deployed services, serverless
functions, edge functions, cron jobs, scheduled jobs, background
workers, queue consumers, and deployment generations/versions only.

For environment variables, capture **only**:

```
variable name
scope
assigned workload
environment
last-updated metadata (if safely available)
```

**Never captured:** token value, password, connection-string contents,
secret plaintext.

## §22. Credential metadata safety

Where Policy Item 7 requires understanding a credential without
exposing it (F3, F4, F5, F7), allowed evidence is limited to:

```
credential TYPE
credential OWNER / workload
scope
dedicated vs shared
creation / rotation metadata (if available)
which workload references its identifier/name
whether revocation can be scoped independently
```

**Forbidden evidence:** secret value, private key, JWT, `service_role`
token, password, connection-string secret, API bearer token. No fact
specification in §8–§18 requires any forbidden item.

## §23. Operator / dashboard path investigation

For F1, F2, F5, F7, the future method is limited to determining:

- what operational surface performs suspend/reactivate (documentation/
  configuration only);
- whether it is purely manual (documentation/configuration only);
- whether an API/RPC/function is called underneath (F3/F4/F6 DB
  metadata, plus vendor documentation);
- whether the path is exclusive (F1/F2/F5/F7 synthesis);
- whether another operator/direct-SQL path exists (F7).

**Never performed:** executing a real suspend/reactivate action;
creating a test staff member; mutating a synthetic production account.
Metadata and documentation only.

## §24. Bypass analysis

F11 is the designated bypass-analysis fact. It is explicitly
**architectural comparison only** — it never attempts to prove a bypass
by actually issuing a write. Its inputs (F1, F3, F4, F6, F7, F8, F9,
F10) are themselves collected read-only per §8–§17; F11 adds no new
external access of its own (§18).

## §25. Collection order

A single source-backed order, minimizing access and privilege escalation:

```
PHASE A — Public/vendor documentation only (no login, no console access):
  Preliminary read of Supabase's published architecture and IAM/RBAC
  documentation (informs F1, F2, F5, F6, F9 before any console access).

PHASE B — Least-privilege provider console access (viewer roles only):
  F1, F2, F5  (SYS-1: Supabase project console — single session)
  F8          (SYS-3: deployment/serverless/cron inventory — single session)

PHASE C — Database metadata-only access, only if Phase A/B left gaps:
  F3, F4      (SYS-2: Postgres catalog metadata — single session)
  F6 (DB half), F7 (DB half)  (same SYS-2 session, after F3/F4)

PHASE D — Deployment/runtime metadata for any writer found in Phase B (F8):
  F9, F10     (SYS-3, same providers as F8 — only executes if F8 found
              a writer to inspect; otherwise both resolve INCONCLUSIVE
              by vacuity per §16/§17)

PHASE E — Cross-source reconciliation and desk synthesis (no new access):
  Finalize F6 and F7 against all collected evidence; synthesize F11 last.
```

This order defers the two most sensitive access tiers (Postgres
metadata credentials in Phase C, and any deployment-metadata inspection
contingent on a discovered writer in Phase D) until after the
least-privileged console/documentation tiers (Phases A–B) have been
exhausted, and performs the zero-new-access synthesis fact (F11) last.

## §26. Early-exit / short-circuit rules

- If a fact becomes `VERIFIED` from two independent read-only sources
  (e.g. vendor documentation + live console configuration for F1/F2/F5),
  a future round does **not** access a more privileged source merely for
  redundancy.
- If provider metadata is insufficient to resolve a fact, it is marked
  `INCONCLUSIVE` rather than automatically escalating to a broader
  permission or a different system.
- If the required permission for any step is broader than what this
  preparation round authorized (i.e., anything beyond the viewer/
  metadata-only roles in §8–§18), execution **STOPs** for that step.
- If a source's scope would include real user content, execution
  **STOPs**.
- If any step would mutate anything, execution **STOPs**.
- If answering a fact would require revealing a credential value,
  execution **STOPs**.
- F9 and F10 are never attempted before F8 completes (§25, Phase D
  dependency) — attempting them first would risk inspecting the wrong
  surface or inventing a writer that was never established to exist.
- F11 is never attempted before F1, F3, F4, F6, F7, F8, F9, and F10 are
  each at least attempted (§18 dependency) — it is a synthesis step, not
  an independent collection step.

## §27. Conflicting-evidence handling

```
FACT_STATUS taxonomy includes: CONFLICTING
```

Resolution rules (source-backed, per this round's governing prompt and
consistent with §21's `EXTERNAL_UNINSPECTED_WRITER_PATHS_POSSIBLE: YES`
finding):

- If repository evidence says no writer exists (as `STAGE6_WRITER_
  FENCING_MECHANISM_PREPARATION.md` and the decision-preparation
  document's W-2/W-3/W-4 rows already establish for in-repository code)
  but provider inventory (F8) shows a writer exists in production, the
  **provider evidence wins** for production-topology purposes — the
  repository's absence finding remains true for in-repository code, but
  does not override a positively observed production writer.
- If documentation says the legacy path is dashboard-only but deployment
  metadata (F8/F9/F10) shows an automated writer exists,
  `DASHBOARD_PATH_EXCLUSIVITY` becomes **false** (updates from
  `NOT_PROVEN_EXCLUSIVE` toward a disproven state, not toward proven).
- Where any two collected sources disagree and neither is a repository-
  vs-provider pairing covered above, the fact is marked:

```
FACT_STATUS: CONFLICTING
```

  and Project Owner decision readiness remains `BLOCKED_BY_EXTERNAL_
  FACTS` (or downgrades further, never resolves) until the conflict is
  independently reconciled in a later round. Conflicts are never
  resolved by guessing, inference, or majority-vote among sources.

## §28. Evidence package schema

For each F1–F11, a future evidence package records exactly:

```
FACT_ID
COLLECTION_TIMESTAMP
SOURCE_SYSTEM
SOURCE_SURFACE
ACCESS_CLASS
IDENTIFIER / OBJECT NAME
OBSERVED_METADATA
REDACTED_FIELDS
VERIFICATION_METHOD
CROSS_CHECK
FACT_STATUS
AUDITOR_NOTES
```

No secret values and no real staff/user identities are ever recorded in
any field of this schema. This document defines the schema only — it
contains zero populated instances of it (no fact has been collected).

## §29. Privacy / redaction

Hard redaction rules for any future evidence:

**Always redact:**

```
tokens
passwords
secret values
private keys
JWTs
connection strings
real user emails
real user names
real user UUIDs (unless canonical governance specifically requires one
  in a later, separately authorized evidence package)
```

Any raw screenshot must be cropped/redacted before retention if it
exposes unrelated data (e.g. other project members, unrelated
configuration values, or any business data visible in the same view).

## §30. Freshness

Canonical sources read this round (`STAGE6_EXTERNAL_EVIDENCE_RUNBOOK.
md`, `DEFERRED_EXTERNAL_GATES.md`, `MIGRATION_ROADMAP.md`) do not define
a numeric freshness duration for this class of configuration-state
evidence:

```
NUMERIC_FRESHNESS_WINDOW: UNDEFINED
```

Instead, each fact's evidence must represent the same external
configuration state used for the later Project Owner decision. If the
relevant provider configuration, deployment inventory, or DB role/grant
state changes between collection and the Project Owner's actual
decision, the affected fact(s) must be re-verified before that decision
is treated as informed by current evidence.

## §31. Stop conditions

A future execution round **must STOP** if it encounters:

- a real-user row access requirement;
- a real staff identity requirement;
- a secret-plaintext requirement;
- a `service_role` secret requirement;
- a write-capable provider action;
- a DB mutation requirement;
- a credential-rotation requirement;
- a `GRANT`/`REVOKE` requirement;
- a deployment-mutation requirement;
- a routing-mutation requirement;
- a real-account-mutation requirement;
- a need to invoke a mutation RPC;
- provider access beyond the authorized read-only scope (§6, §19–§23);
- an unexpected production writer requiring new governance review
  (beyond what F8 is already designed to surface);
- conflicting evidence affecting option viability (§27);
- evidence showing the F1–F11 model itself is incomplete (i.e. a
  discovered fact that does not map to any of F1–F11 and materially
  affects Policy Item 7).

Any `STOP` halts collection for that fact (or the whole round, if
systemic) and is reported — never silently worked around, retried with
broader access, or treated as a pass.

## §32. Execution authorization gate

```
THIS PREPARATION DOES NOT AUTHORIZE EXECUTION.
```

Future real read-only fact-finding requires a **separate, explicit
governance / execution authorization round**. Before that round occurs:

- no provider login;
- no remote API call;
- no remote DB connection;
- no credentials of any kind;
- no billing action;
- no production metadata retrieval.

This is grounded in `DEFERRED_EXTERNAL_GATES.md` §8's canonical
human-approval category list, which explicitly names **"provider
authentication"** as mandatory-human-approval — every step in §8–§18
above that touches SYS-1, SYS-2, or SYS-3 requires provider
authentication of some (viewer-level) kind, and is therefore
categorically gated by §8 regardless of how low-privilege the requested
role is.

## §33. EV-H separation

```
EV_H: BLOCKED
EV_H_BLOCKER: POLICY7_MECHANISM_UNRESOLVED
```

Read-only topology fact-finding (this document, and its eventual
execution) is **not** `EV-H`. `EV-H` comes only after: (a) a Policy Item
7 mechanism is selected by the Project Owner, and (b) a separate `EV-H`
execution authorization is granted. This document does not blend
topology evidence into `EV-H`, and does not advance `EV-H`'s status.

## §34. Project Owner decision boundary

After a future round actually collects F1–F11, the results may inform
the Project Owner. This preparation — and the future collection it
specifies — does **not**:

- choose an option;
- rank an option;
- recommend an option;
- score an option;
- pre-approve an option.

The future output presented to the Project Owner must be factual and
neutral, structured per the evidence-package schema (§28), with no
synthesis beyond what F11's architectural-comparison scope already
allows (§18, §24).

## §35. Historical Low ledger (exact, unchanged, count 5)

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

## §36. Non-ledger observations (exact, unchanged, count 6)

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

No observation above is closed, narrowed, or reclassified by this round.

## §37. Candidate-specific Low separation

```
STAGE6_RECONCILER_CONTAINMENT_REVOCATION_CONSTRAINT
STATUS: OPEN_NON_BLOCKING
```

Preserved separately, unmixed with Policy Item 7 fact-finding
preparation. It concerns the V008 staff-identity local reconciler's
self-restoration behavior — a target-side, local-only implementation
concern — not the legacy production writer topology this document
prepares to investigate.

## §38. Governance / production boundary

```
POLICIES_APPROVED:              2 / 8
POLICIES_RESOLVED:               2 / 8
ITEM4_STATUS:                    NOT_READY
PROJECT_OWNER_DECISION:          NOT_MADE
POLICY7_MECHANISM_SELECTION:     UNRESOLVED
POLICY7_DECISION_READINESS:      BLOCKED_BY_EXTERNAL_FACTS
EXTERNAL_FACT_FINDING_EXECUTED:  NO
EV_H:                            BLOCKED
EXTERNAL_EVIDENCE_COLLECTION:    NOT_AUTHORIZED
PRODUCTION_WIRING:                ABSENT
WRITER_SWITCH:                    NONE
ACCOUNT_LIFECYCLE_M8:             LEGACY_AUTHORITY
TARGET_AUTHORITY:                 NOT_AUTHORIZED
```

## §39. Next safe action

```
POLICY7_DECISION_READINESS: BLOCKED_BY_EXTERNAL_FACTS
```

This round does not authorize real fact-finding. After this preparation
is independently audited and final-certified, the single next safe
category — per `DEFERRED_EXTERNAL_GATES.md` §8's mandatory human-approval
requirement for provider authentication (§32 above) — is:

```
NEXT_ACTION: STAGE6_POLICY_ITEM7_LEGACY_WRITER_TOPOLOGY_READ_ONLY_FACT_FINDING_EXECUTION_AUTHORIZATION_PREPARATION
```

This is a request/preparation for the required separate governance
authorization, not the authorization itself and not real execution. No
execution authorization is invented by this document.
