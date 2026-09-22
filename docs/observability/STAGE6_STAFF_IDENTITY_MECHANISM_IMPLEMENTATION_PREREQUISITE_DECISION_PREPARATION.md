# Stage-6 Staff Identity Mechanism — Implementation Prerequisite Decision Preparation

```
DOCUMENT_TYPE:              SAFE_NON_CANONICAL_IMPLEMENTATION_PREREQUISITE_DECISION_PREPARATION
ARTIFACT_AUTHORITY:         SAFE_NON_CANONICAL
PURPOSE:                    OWNER_DECISION_PREPARATION_ONLY
DECISION_AUTHORITY:         PROJECT_OWNER
AI_DECISION_AUTHORITY:      NONE
MECHANISM_SELECTION:        CLOSED
SELECTED_OPTION:            A
SELECTED_STAFF_IDENTITY_MECHANISM:  Explicit managed allow-list keyed by canonical `sub` UUID
IMPLEMENTATION_AUTHORITY:   NONE
```

## §0. Authority / scope / prohibitions

This document is **not** a decision. It is **not** a packet awaiting a
mechanism choice (that choice is closed — `STAGE6_STAFF_IDENTITY_MECHANISM_PROJECT_OWNER_DECISION_RECORD.md`).
It does not reopen, re-compare, or re-score Options A–E. It does not
recommend, rank, default, or preselect anything. Every place this document
offers more than one neutral candidate, no candidate is marked best,
recommended, preferred, strongest, or ideal.

This round does not authorize, and this document does not perform:

```
IMPLEMENT_CODE:                             NONE
WRITE_SCHEMA:                               NONE
WRITE_MIGRATION:                            NONE
SELECT_PERSISTENCE:                         NONE
SELECT_TABLE_NAME:                          NONE
SELECT_DB_OWNER:                            NONE
SELECT_WRITE_AUTHORITY:                     NONE
SELECT_REVOCATION_MODEL:                    NONE
SELECT_CACHE_MODEL / TTL:                   NONE
SELECT_AUDIT_IMPLEMENTATION:                NONE
SELECT_SELF_MEMBERSHIP_ALTERNATE_APPROVER:  NONE
CREATE_ROSTER:                              NONE
CREATE_COHORT:                              NONE
ADD_MEMBER:                                 NONE
CHANGE_SUPABASE / CHANGE_JWT:               NONE
CHANGE_ITEM6 / CHANGE_POLICY_COUNTS / CHANGE_ITEM4:  NONE
COLLECT_EV_B / COLLECT_EV_J:                NONE
AUTHORIZE_EXTERNAL_EVIDENCE / CANARY / CUTOVER:  NONE
ADVANCE_M8:                                 NONE
MERGE / PUSH:                               NOT_AUTHORIZED
```

## §1. Certified current state (reproduced, not reinterpreted)

```
STAFF_IDENTITY_SELECTION:                     MADE
SELECTED_OPTION:                              A
SELECTED_STAFF_IDENTITY_MECHANISM:            Explicit managed allow-list keyed by canonical `sub` UUID
AUTHENTICATION_AUTHORITY:                     Supabase Auth
CANONICAL_USER_ID:                            JWT `sub` UUID
ROLE_CLAIM_AUTHORITY:                         DIAGNOSTIC_ONLY / NON-AUTHORITATIVE
STAFF_CLAIM_AUTHORITY:                        ABSENT
CURRENT_IMPLEMENTED_STAFF_IDENTITY_SOURCE:    ABSENT
CURRENT_COHORT_MEMBERSHIP_SOURCE:             ABSENT
MECHANISM_IMPLEMENTATION:                     NOT_PERFORMED
PERSISTENCE_MODEL:                            NOT_SELECTED
REAL_STAFF_ROSTER:                            NOT_CREATED
APPROVED_STAFF_COHORT:                        NOT_SELECTED

ITEM6_POLICY_DECISION:                        MADE
ITEM6_APPROVED:                               YES
ITEM6_RESOLVED:                               YES
POLICIES_APPROVED:                            2 / 8
POLICIES_RESOLVED:                            2 / 8
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER:    YES
SELF_APPROVAL:                                PROHIBITED
SELF_MEMBERSHIP_APPROVAL:                     NOT_PERFORMED
SELF_APPROVAL_EXCEPTION_PATH:                 UNDEFINED
ALTERNATE_APPROVAL_PATH:                      UNDEFINED
ITEM4_STATUS:                                 NOT_READY
ITEM4_EFFECT:                                 NONE
EV_B:                                         NOT_COLLECTED
EV_J:                                         NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:                 NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:          NOT_AUTHORIZED
PRODUCTION_CUTOVER:                           NOT_AUTHORIZED
WRITER_SWITCH:                                NONE
ACCOUNT_LIFECYCLE_M8:                         LEGACY_AUTHORITY
targetProvisioned:                            false
EXTERNAL_CERTIFIED:                           NO / DEFERRED
```

## §2. Option A fixed invariants — what must hold regardless of implementation technology

Reconstructed from `StaffCohortPort.java`, `StaffMembershipDecision.java`,
`Stage6AccountCommandService.java`, the accepted packet §5 "A", and
`PLATFORM_ARCHITECTURE.md` (§FTA6, §SEC22, §SEC26). Nothing below is
invented; each row is source-anchored.

| Invariant | Classification | Source |
|---|---|---|
| `IDENTITY_KEY`: canonical JWT `sub` UUID | FIXED | `StaffCohortPort#resolve(UUID)`; packet §3 `CANONICAL_USER_ID` |
| `CLIENT_SELF_ASSERTION`: PROHIBITED | FIXED | `StaffCohortPort` javadoc: "never accepts or trusts a client-supplied claim" |
| `SELF_ENROLLMENT`: PROHIBITED | FIXED | Same; `DEFERRED_EXTERNAL_GATES.md` §4.1 category B/J, reaffirmed packet §8 |
| `AMBIGUOUS_IDENTITY_RESULT`: FAIL_CLOSED (→ `INDETERMINATE`, never `STAFF`) | FIXED | `StaffCohortPort` javadoc; `StaffMembershipDecision` javadoc; §SEC26 "fail safe on uncertainty" |
| `ROLE_CLAIM_AS_STAFF_AUTHORITY`: PROHIBITED / NON-AUTHORITATIVE | FIXED | `JwksUserVerifier.java:86-88`; `AuthProbeController.me()` exposes `role` only behind a non-production probe condition, diagnostically |
| `USER_METADATA_AS_STAFF_AUTHORITY`: PROHIBITED (no accepted source establishes otherwise) | FIXED | Repository-wide search this round for `app_metadata`/`user_metadata` in relation to staff/cohort: no match tying either to staff authority |
| `REAL_STAFF_STANDING_SOURCE`: NOT_IMPLEMENTED_YET | FIXED (current fact) | §1 above |
| `PROVIDER_NEUTRAL_RUNTIME_PORT`: `StaffCohortPort` | FIXED | The interface itself — no Supabase/JWT/email-domain name anywhere in it |
| `CURRENT_RUNTIME_MEMBERSHIP_RESULT`: `StaffMembershipDecision` (`STAFF` / `NON_STAFF` / `INDETERMINATE`) | FIXED | `StaffMembershipDecision.java` — deliberately three-valued, never boolean |
| `REVOCATION`: must be enforceable and independently confirmable | FIXED | `W2-EXT-STAGE6-CANARY-EV-B` PASS condition #3/#4; independent-reviewer requirement |
| `AUDITABILITY`: required for add/remove/revoke | FIXED | `EV-B` "Exact action to perform later" #3; `EV-B` FAIL condition: "governance has no audit trail" |
| Stage-6 command surface is currently `composition-absent` in production | FIXED (current fact) | `Stage6AccountCommandService` javadoc; proved by `Stage6NoProductionActivationTest` |

No stronger requirement than the above is asserted anywhere in this
document.

## §3. Current runtime/source truth (read-only inspection this round)

| File | Role | What it fixes | What it leaves open |
|---|---|---|---|
| `StaffCohortPort.java` | Provider-neutral port | Contract: `resolve(UUID) -> StaffMembershipDecision`; server-side only; no self-enrollment; caller-side fail-closed on throw | Which adapter implements it |
| `StaffMembershipDecision.java` | Result type | Three-valued, `INDETERMINATE` distinct from `NON_STAFF`; ties to `MIGRATION_ROADMAP.md` §M12.4 Stage 6 "authoritative for a staff-only cohort" | — |
| `InMemoryStaffCohortPort.java` | Test double | Proves the port's shape is implementable and testable | Explicitly not a real adapter; lives under `src/test/` only |
| `Stage6AccountCommandService.java` | Local admin command surface | Reuses the ACCEPTED W2-B `AccountStandingRepository#applyTransition` (CAS + audit) unmodified; every non-success path is a no-op on durable state; never Spring-wired, never reachable from `platform-app` | Does not itself decide the allow-list's own persistence, ownership, or write authority — it only *consumes* a `StaffCohortPort` result |
| `JwksUserVerifier.java` / `UserPrincipal.java` | Identity verification | `sub` is verified server-side, always a UUID, never a caller-supplied value (§SEC12) | — |
| `AuthProbeController.java` | Non-production probe | `role` is exposed only via `/probe/me`, gated by `ProbeEnabledCondition` (non-production allowlist only) | — |

## §4. Prerequisite inventory (P1–P15)

Reconstructed per the required list; none assumed to require a governance
decision merely by being listed. See §5 for the classification of each.

## §5. Prerequisite classification matrix

| ID | Prerequisite | Classification | WHY | SOURCE | ALREADY FIXED | REMAINS OPEN | UNSAFE TO ASSUME |
|---|---|---|---|---|---|---|---|
| P1 | Persistence form / storage model | `PROJECT_OWNER_DECISION_REQUIRED` | No accepted source selects DB-backed vs. config-backed vs. another representation; the choice has real operational-mutation and coupling consequences (§7) | Packet §5 "A" `WRITE_AUTHORITY`/`AUTHORITATIVE_SOURCE` rows: "not decided"; prep doc §8 | Identity binding is direct (keyed by `sub` UUID); no provider dependency | Which storage technology/representation | That a database table is automatically implied — the accepted mechanism name says "allow-list", not "database table" |
| P2 | Logical data owner / bounded-context ownership | `PROJECT_OWNER_DECISION_REQUIRED` | `PLATFORM_ARCHITECTURE.md` §FTA6 explicitly lists what Account Lifecycle does **not** own (fine-grained permissions/relationships stay with "the owning domain") and states *"a future centralized owner **may** be defined for platform/security account-level capabilities"* — an explicitly open architecture question, not resolved by this or any prior round | §FTA6 "Account Lifecycle does NOT own", §FTA7 (three owners: Identity / Account standing / Resource authorization — staff standing fits none of the three cleanly) | Not "Identity" (Supabase Auth); not literally "Account standing" (`active`/`suspended`/etc.); provider-neutral at the port level today | Which bounded context (Account Lifecycle extension, a new capability context, or remains decentralized under `platform-account/stage6`) is the logical owner | That file location (`dev.kpssos.platform.account.stage6`) already settles ownership — the task and `PLATFORM_ARCHITECTURE.md` both warn logical ownership ≠ physical/file placement |
| P3a | Policy approval authority | `ALREADY_DECIDED` | Item 6 fully resolved | `STAGE6_POLICY_ITEM6_FULL_PROJECT_OWNER_APPROVAL_DECISION_RECORD.md` | `SINGLE_NAMED_APPROVER`, `PROJECT_OWNER` (`CURRENT_PROJECT_OWNER_HOLDER_AT_DECISION_TIME`) | — | That policy approval authority also means technical write execution authority (task §9 explicitly forbids equating these) |
| P3b | Technical write execution authority | `PROJECT_OWNER_DECISION_REQUIRED` | No source names who/what actually invokes an add/remove/revoke mutation; §9 below | — | — | Whether the Project Owner personally executes writes, or a delegated role/service does | That `PROJECT_OWNER` (policy role) automatically becomes a production DB writer — task explicitly forbids this assumption |
| P3c | Runtime read authority | `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` | Any deployed instance reads through its own `StaffCohortPort` adapter wiring — an ordinary dependency-injection concern once P1/P2 are set | `StaffCohortPort` contract | Port shape fixed | Concrete adapter wiring | — |
| P3d | Database/config credential authority | `DOWNSTREAM_ONLY_NOT_IMPLEMENTATION_BLOCKER` | Explicitly deferred to provisioning time | `EV-D` (Credentials/secrets): *"the staff-identity-source credential name is chosen at provisioning time per `EV-B`"* | — | Actual credential identity | That a credential model must be fixed before any code is written |
| P4 | Membership approval → write execution boundary | `ALREADY_DECIDED` (sequence shape) / `PROJECT_OWNER_DECISION_REQUIRED` (role binding, = P3b) | `EV-J`'s own expected artifact keeps `approvedBy` structurally separate from execution; the conceptual sequence is source-backed even though the role filling each step is not | `EV-J` expected artifact fields; `Stage6AccountCommandService`'s CAS+audit reuse pattern | approve/execute/effective/audit are structurally distinct steps | Who fills "execute" (see P3b) | That approver and executor must be the same role, or must be different — neither is stated |
| P5 | Revocation operation | `ALREADY_DECIDED` (requirement) / `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` (mechanics, once P1/P3b set) | Must exist, be audited, fail-closed on ambiguity — fixed; the concrete removal mechanics are ordinary engineering once storage/authority are set | `EV-B` PASS condition; §2 above | Requirement to exist | Concrete mechanics | Numeric SLAs — none exist anywhere in source, none invented here |
| P6 | Audit trail | `ALREADY_DECIDED` (pattern) / `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` (wiring) | `PLATFORM_ARCHITECTURE.md` §O44 locks Observability ≠ Analytics ≠ Security Audit as three separate systems; a central, append-only, tamper-evident Security/Audit capability with a local-outbox-intent pattern already exists and already names an analogous "Staff Capability Granted" event | §O44; domain-event table row "Staff Capability Granted \| Platform Admin \| Yes (Atomic Outbox)" | The audit *system* and its delivery pattern | Wiring this specific allow-list's mutations into it | Treating `Stage6CanaryTelemetry` (observability) as satisfying the audit requirement — §O44 forbids conflating them |
| P7 | Runtime adapter / `StaffCohortPort` binding | `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` | The interface is already a stable, provider-neutral, single-method functional interface | `StaffCohortPort.java` | Contract | Concrete adapter class (does not exist; none is named here) | Naming a production adapter class — none is source-established |
| P8 | Cache / freshness model | `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` | A correct, safe implementation is possible with no cache at all (direct read on every call), which requires no additional freshness-tolerance ruling; adding a cache later is an additive, reversible optimization | Packet §5 "A" `PROPAGATION_LATENCY`: "Effectively immediate at the source of truth (subject to cache)"; §14 below | `NO_CACHE` needs no owner ruling | Whether/how to cache, if ever | That caching is required — it is not; nor that it is forbidden |
| P9 | Failure / unavailable-source behavior | `ALREADY_DECIDED` (behavior) / `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` (numeric bounds) | Every scenario in `EV-C`'s verification matrix (C1–C11) already specifies the required outcome, independent of which persistence form is chosen | `EV-C` matrix, §15 below | Required outcome per scenario | Concrete timeout/backoff numbers (none specified anywhere, none invented here) | Inventing a numeric SLA |
| P10 | Bootstrap / initial allow-list population | `DOWNSTREAM_ONLY_NOT_IMPLEMENTATION_BLOCKER` | `EV-B`'s own STOP condition prohibits adding real staff during mechanism verification; the mechanism can be implemented and even `EV-B`-verified with zero real entries | `EV-B` STOP condition | Mechanism ≠ real roster (§16) | When/how first real entries are added — gated separately by `EV-J`/Item 6 execution | Conflating "mechanism exists" with "someone is staff" |
| P11 | Project Owner self-membership alternate approval path | `PROJECT_OWNER_DECISION_REQUIRED` (not gating empty-mechanism implementation) | Genuinely open; explicitly **not** required to implement a mechanism with zero real entries (§17) | Packet §10; this record's own §13; `EV-J` `approvedBy` self-approval prohibition | `SELF_APPROVAL: PROHIBITED` | Who/what approves if the Project Owner is a candidate | That implementation is blocked on this — it is not (§17) |
| P12 | Transfer-of-project-ownership implications | `ALREADY_DECIDED` (constraint on P3b) | Role-based authority, no hardcoded personal identity, is the established pattern across this entire governance lineage | `STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md` (`CURRENT_ROLE_HOLDER`, `TRANSFER_EFFECT: NEW_PROJECT_OWNER_BECOMES_ROLE_HOLDER`) | No personal identity may be hardcoded as write authority | How P3b's chosen role model concretely supports transfer (§18) | Hardcoding the current human Project Owner's identifier anywhere in the mechanism |
| P13 | Deletion / deactivation semantics | `ALREADY_DECIDED` (requirement, = P5) / `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` (soft vs. hard removal) | Overlaps P5; no separate decision invented | Same as P5 | Must exist, audited | Soft-delete vs. hard-delete mechanics | Treating this as a distinct owner decision from P5 |
| P14 | Environment separation: local / hosted non-prod / production | `ALREADY_DECIDED` | `Stage6AccountCommandService` is proven composition-absent in production; `DEFERRED_EXTERNAL_GATES.md`'s evidence apparatus (`EV-A`…`EV-J`) already defines the local-vs-hosted-vs-production boundary and its gates | `Stage6NoProductionActivationTest`; `EV-A`…`EV-J` structure | Local implementation work is already within existing, already-authorized boundaries | — | Treating local implementation as requiring a fresh production-boundary ruling — it does not |
| P15 | Evidence requirements before `EV-B` / `EV-J` become collectible | `DOWNSTREAM_ONLY_NOT_IMPLEMENTATION_BLOCKER` (for starting implementation) / `EXTERNAL_FACT_REQUIRED` (for `EV-C`-class real-provider proof) | Fully mapped in §20 below | `EV-A`…`EV-J` runbook entries | Sequence and PASS/FAIL/STOP conditions | Real evidence itself | Claiming any evidence PASS — none is collected here |

## §6. Minimum owner decision set

Two prerequisites cannot be resolved by implementation-detail engineering
judgment or by canonical architecture as it stands today, and both gate
writing the mechanism's *write* path safely. All other open items either
require no decision (`IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE`), require a
decision but do not block implementing an empty mechanism (P11), or are
downstream of implementation entirely (P10, P15).

```
MINIMUM_PRE_IMPLEMENTATION_PROJECT_OWNER_DECISIONS:   2
```

- `DECISION-1` — Persistence form & logical data ownership (resolves P1 + P2 together — the two are two facets of the same underlying choice: where the list lives and which context runs that store)
- `DECISION-2` — Administration / technical write execution authority (resolves P3b, and thereby the role-binding half of P4 and the "who revokes" half of P5/P13)

`P11` (self-membership alternate approval) is a genuine, real, currently
unresolved Project Owner decision — but it is not in this minimum set
because it does not block implementing a mechanism with zero real entries
(§17, §27).

## §7. Persistence-form decision preparation

```
PERSISTENCE_MODEL:   NOT_SELECTED
```

Three neutral candidate families, compatible with the accepted Option A
wording ("a server-side list/table this repository — or its operators —
directly control", packet §5 "A"). Distinct from, and not reusing, the
previously invalid "Option C — Platform Database Roster Table" label; these
are persistence candidates, not a re-run of the A–E mechanism comparison.

| Dimension | `PERSIST-1`: platform-owned database-backed managed allow-list | `PERSIST-2`: controlled deploy/config-backed managed allow-list | `PERSIST-3`: another independently auditable platform-controlled allow-list representation |
|---|---|---|---|
| Authority | A database table inside a platform-owned datastore; mutation via application code path | A versioned configuration artifact shipped/updated through the deployment pipeline | Open by definition — any equivalent, independently auditable, platform-controlled representation not yet named |
| Operational mutation path | Application-level write (API/admin command), independent of deploys | A deploy or config-push; mutation is coupled to the deployment pipeline | Depends entirely on the specific proposal |
| Revocation agility | Immediate at the data layer, subject to any cache | Bound to deploy/config-push cadence unless a hot-reload path exists | Depends |
| Auditability | Straightforward if writes go through an audited application path | Depends on whether the deployment pipeline itself produces an audit trail (commit history is not the same as a governed, actor-attributed audit record) | Depends |
| Deployment coupling | Low — mutation does not require a redeploy | High — every membership change is a deploy/config-push event | Depends |
| Horizontal scaling | Ordinary database read scaling | Every instance needs the current config; propagation-on-scale-out is a concern | Depends |
| Sale/ownership-transfer implications | Data lives in a platform-owned store, independent of any individual's deploy credentials | Whoever can push config/deploy effectively controls membership — ties administration to deploy access, not to a role explicitly modeled as transferable | Depends |
| Provider coupling | None (matches Option A's own `DEPENDENCY_ON_PROVIDER: None`) | None, but couples to the deployment/config-management tooling in use | Depends |
| Runtime lookup implications | A local, in-process/DB lookup — no external network call (matches Option A's own `READ_PATH`) | A local file/config-map read, typically in-memory after load | Depends |
| Failure mode | Must fail closed if the store is unreachable (§2 above) | Must fail closed if config is missing/malformed | Must fail closed regardless of mechanism (§2 above) |
| Schema/config operational overhead | Schema + migration discipline | Config-schema + deploy-pipeline discipline | Depends |

No score. No rank. No preferred choice. `PERSIST-3` exists only to avoid
falsely presenting `PERSIST-1`/`PERSIST-2` as the only two possibilities —
it is not itself a concrete proposal.

## §8. Logical data ownership analysis

```
CANONICAL_ARCHITECTURE_ASSIGNS_OWNER:   NO
CLASSIFICATION:                         PROJECT_OWNER_DECISION_REQUIRED
```

`PLATFORM_ARCHITECTURE.md` §FTA6 ("Account Lifecycle — Final Decision")
explicitly enumerates what Account Lifecycle owns (authoritative account
standing: `active`/`suspended`/`pending_deletion`/`terminated`, global
account-security restrictions, the deletion workflow) and explicitly states
what it does **not** own: "fine-grained permissions or relationships
belonging to other contexts... these stay with the owning domain." Its own
example table (Preparation ownership, Knowledge Engine reviewer assignment,
Question Bank reviewer assignment, Assessment admin capability, Social
moderation, Game reward-mutation authority) lists concrete precedents but
does **not** include staff/privileged-access standing.

§FTA6 then states, verbatim: *"A shared authorization vocabulary / schema
(capability names, the RBAC / ABAC / ReBAC term set) **may** exist as a
cross-cutting contract (§SEC15), and a future centralized owner **may** be
defined for platform / security account-level capabilities — but
fine-grained authoritative grants remain decentralized with the resource
owner."*

§FTA7 ("Identity vs Account Lifecycle vs Authorization") draws exactly
three owner categories — Authentication/Identity (Supabase Auth), Account
standing/lifecycle (Account Lifecycle), Resource authorization (the
resource-owning context) — and staff/privileged standing fits cleanly into
none of the three: it is not authentication, it is not one of the four
named standing states, and it is not "may this principal act on this
specific resource" in the ordinary per-domain sense.

This is an explicitly **open** architecture question in the canonical
document itself ("may be defined" — future, undecided), not merely an
unstated implementation detail. Because it determines which bounded
context's datastore rules, deployment boundary, and write-authority model
govern the mechanism (with real security and operational consequences), it
is classified `PROJECT_OWNER_DECISION_REQUIRED` rather than
`IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` — consistent with how §FTA6 itself
was previously "deferred" across two phases before being resolved as a
named "FINAL DECISION."

No ownership is chosen here. `PERSIST-1`/`PERSIST-2`/`PERSIST-3` (§7) each
carry a different plausible owner shape; `DECISION-1` (§6) resolves both
together.

## §9. Administration / write-authority analysis

Four authorities, kept explicitly separate per task instruction:

| Authority | Status | Classification |
|---|---|---|
| **Policy approval authority** — who may approve that a mechanism/cohort model is used at all | `PROJECT_OWNER` (`SINGLE_NAMED_APPROVER`) | `ALREADY_DECIDED` — Item 6 |
| **Technical write execution authority** — who/what actually invokes an add/remove/revoke mutation | Undecided | `PROJECT_OWNER_DECISION_REQUIRED` (`DECISION-2`) |
| **Runtime read authority** — what reads the list at request time | Whatever runtime holds the deployed `StaffCohortPort` adapter | `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` |
| **Database/config credential authority** — who holds the actual secret/credential | Deferred to provisioning | `DOWNSTREAM_ONLY_NOT_IMPLEMENTATION_BLOCKER` (`EV-D`) |

`PROJECT_OWNER` is **not** automatically the production database writer by
virtue of Item 6 approval authority — the task's own prohibition is
observed literally: Item 6 answered *who may approve a cohort-selection
model*, not *who holds write credentials to a datastore*. Two neutral
models exist, unranked:

| Model | Shape |
|---|---|
| **Direct-owner-executed** | The Project Owner (or their held role) personally performs the write, through whatever interface is built |
| **Delegated technical execution** | A separate operational/service role or automated path performs the write, under a policy the Project Owner approved but does not personally execute |

Neither is selected here.

## §10. Membership approval → technical execution boundary

Conceptual sequence, source-backed rather than invented — `EV-J`'s own
expected artifact shape already keeps these steps structurally distinct:
`{ memberRef, reasonForInclusion, effectiveAt, approvedBy, revocationProcedureRef,
emergencyRemovalProcedureRef }`.

```
candidate proposed
 → governance membership approval        (approvedBy — Item 6's resolved authority)
 → authorized technical mutation          (P3b / DECISION-2 — not yet resolved)
 → standing becomes effective              (effectiveAt)
 → auditable confirmation                  (§12 — audit trail)
```

This shape is not claimed to be exhaustive or final if a future accepted
source contradicts it — it is reproduced from what `EV-J`'s own expected
artifact already structurally implies, not invented fresh here.

```
WHO_APPROVES:                 RESOLVED (PROJECT_OWNER, Item 6)
WHO_EXECUTES:                 UNRESOLVED (= DECISION-2)
SAME_ROLE_PERMITTED:          UNDETERMINED — no source requires or forbids approver/executor being the same role
SEPARATION_REQUIRED:          UNDETERMINED — not decided by any accepted source
```

Nothing here invents a two-person rule, a separation-of-duties requirement,
or its absence — the accepted sources are silent on this specific question
beyond the unrelated self-approval prohibition (§14, §17).

## §11. Revocation decision preparation

```
GOVERNANCE_DECISION_TO_REVOKE:        maps to DECISION-2 (who may authorize a revoke)
TECHNICAL_REMOVAL:                    IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE, once P1/DECISION-1 set
CACHE_INVALIDATION_IF_APPLICABLE:     only relevant if a cache is later introduced (§14) — not required for a NO_CACHE implementation
RUNTIME_DENIAL_CONFIRMATION:          FIXED requirement — EV-B PASS condition #4; EV-C row C9 ("revoked membership -> NON_STAFF within the bounded revalidation window")
AUDIT_RECORD:                         FIXED requirement — §12
FAIL_CLOSED_BEHAVIOR:                 FIXED — ambiguous/unreachable/malformed never resolves to STAFF (§2)
```

No numeric TTL, no SLA, and no bounded-revalidation-window value is
selected or invented here — "bounded" is the accepted source's own word
(`EV-C` C9), with no number attached anywhere in the repository.

## §12. Audit trail model

`PLATFORM_ARCHITECTURE.md` §O44 locks a three-way separation: **Observability
≠ Analytics ≠ Security Audit** — three separate systems, not to be
conflated. Applied here:

| System | What it is | Relevance to this mechanism |
|---|---|---|
| **Observability telemetry** | `Stage6CanaryTelemetry.cohortDecision()` / `.routeDecision()` / `.commandOutcome()` — operational signal, sampled/aggregated | Already exists in `Stage6AccountCommandService`; proves the command path is observable, does **not** by itself satisfy `EV-B`'s audit requirement |
| **Operational logs** | Structured application logs | Diagnostic only, not the governed record |
| **Governance decision records** | Documents like this one and the Item 6 lineage | Record *that a mechanism/policy decision was made*, not *that a specific grant/revoke occurred* |
| **Security audit truth** | The canonical, central, append-only, tamper-evident Security/Audit capability (§O44; domain-event table: "Security audit record \| Security / Audit capability \| ... \| append-only, tamper-evident, immutable") | What `EV-B`'s "add/remove/revoke produces an audited record" requirement actually points to |

The canonical architecture already names an analogous precedent event —
"Staff Capability Granted \| Platform Admin \| Yes (Atomic Outbox)" — in its
domain-event/audit table, following the same local-transactional-outbox →
central-audit-store pattern `Stage6AccountCommandService` already reuses
for standing transitions (via the accepted W2-B `applyTransition`
primitive). Wiring this allow-list's own grant/revoke events into that same
established pattern is therefore classified `IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE`,
not a fresh owner decision — the *system* to write into is already decided;
only the wiring is open.

## §13. Runtime adapter implications

`StaffCohortPort` is a `@FunctionalInterface` with exactly one method,
`resolve(UUID) -> StaffMembershipDecision`. It already:

- accepts no provider-specific type anywhere in its signature;
- requires the caller (`Stage6AccountCommandService`) to treat any thrown
  exception as `INDETERMINATE`, so an adapter **may** throw on failure
  instead of resolving `INDETERMINATE` itself;
- has exactly one existing implementation, `InMemoryStaffCohortPort`, under
  `src/test/` only.

What is **implementation detail** (not governance): the concrete adapter
class, its constructor dependencies, its query shape, its package
placement once `DECISION-1`/`DECISION-2` are made. No adapter class is
named here — none exists in accepted source, and naming one would be
implementation, forbidden this round.

What is **not** implementation detail: which datastore/config source the
adapter reads from (`DECISION-1`) and under what write-authority model its
mutating counterpart operates (`DECISION-2`) — both remain open per §6–§9.

## §14. Cache / freshness analysis

```
CLASSIFICATION:   IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE
```

Justification: a correct, source-compliant implementation is achievable
with `NO_CACHE` (direct read on every `resolve()` call) — this requires no
additional owner-level freshness-tolerance ruling, because it introduces no
staleness window beyond the persistence layer's own consistency. Option A's
own accepted field values already describe the *lowest* staleness-risk
profile among the five candidates ("Lowest — no intermediate directory to
desynchronize from," packet §5 "A" `Stale membership risk` row, prep doc
§4). Introducing a cache later is additive and reversible, not a
precondition to correct initial implementation.

Neutral families, for completeness, not selection:

| Family | Shape |
|---|---|
| `NO_CACHE` | Every `resolve()` call reads the current source directly |
| `BOUNDED_CACHE` | A cache with an unspecified bound is introduced; would require the owner to accept a specific staleness window (none proposed here) |
| `EVENT_INVALIDATED_CACHE` | A cache invalidated by a change event; would require building the event-plumbing described in §12 before it could be trusted |

No duration, TTL, or bound is proposed. If a future round determines caching
is operationally necessary, that determination — not this document —
would need to establish whether it then becomes owner-decision-required.

## §15. Failure model

Source-backed, not invented — reproduced from `EV-C`'s verification matrix
(the same matrix a real adapter must satisfy under `EV-C`, itself gated
behind `EV-B` PASS) plus the invariants in §2:

| Scenario | Required outcome | Source |
|---|---|---|
| Source unavailable / outage | `INDETERMINATE`, fails closed (§FTA6: "an Account Lifecycle outage never grants access") | `EV-C` C6 |
| Lookup timeout | `INDETERMINATE`, bounded (no hang) | `EV-C` C5 |
| Unknown user | `NON_STAFF` (confirmed non-member) or `INDETERMINATE` if unresolvable — distinguished, never collapsed | `StaffMembershipDecision` javadoc; `EV-C` C2/C3 |
| Malformed UUID | `INDETERMINATE` (reject, do not guess) | `EV-C` C4 |
| Revoked membership | `NON_STAFF` within the bounded revalidation window | `EV-C` C9 |
| Conflicting source | Not separately specified beyond "never guess" — no accepted source names a specific conflicting-source scenario beyond malformed/ambiguous handling | `EV-C` C4 by extension; not invented further here |
| Stale cache | Only relevant if a cache exists (§14); no accepted source specifies behavior for a cache this document does not select |
| Duplicate entries | Not specified by any accepted source; not invented here — would fall to whichever persistence form's own uniqueness constraints apply (`DECISION-1`) |

No provider fact is invented for any row. Rows without a source-backed
answer are marked as such rather than filled in.

## §16. Bootstrap / first-real-entry boundary

Four distinct operations, explicitly not the same:

```
1. MECHANISM_IMPLEMENTATION       — building the adapter + write path; zero real entries required or permitted (EV-B STOP condition)
2. REAL_ROSTER_POPULATION         — REAL_STAFF_ROSTER: NOT_CREATED; gated separately, never performed by implementation alone
3. APPROVED_COHORT_MEMBERSHIP     — APPROVED_STAFF_COHORT: NOT_SELECTED; Item 6's own downstream execution, not this mechanism
4. EV-J_COHORT_EVIDENCE           — the governed, reviewed cohort-approval package; requires EV-B PASS + Item 6 resolved (already true) + real governance execution never performed in any preparation round
```

No real person identifiers appear anywhere in this document, consistent
with `EV-J`'s own rule: "no real staff names appear in this repository."

## §17. Project Owner self-membership — unresolved path

```
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER:   YES   (unchanged)
SELF_APPROVAL:                               PROHIBITED   (unchanged)
SELF_MEMBERSHIP_APPROVAL:                    NOT_PERFORMED   (unchanged)
SELF_APPROVAL_EXCEPTION_PATH:                UNDEFINED   (unchanged)
ALTERNATE_APPROVAL_PATH:                     UNDEFINED   (unchanged)
```

Per §16's three-way separation:

| Path | Requires self-approval path resolved first? |
|---|---|
| **A. Implement mechanism with zero real entries** | **NO** — `EV-B`'s own STOP condition requires synthetic/test identities only; the self-approval question is not evaluated at all during mechanism verification |
| **B. Populate unrelated approved members (not the Project Owner)** | Requires `DECISION-1`/`DECISION-2` implemented, Item 6's ordinary (non-self) approval path (already resolved), and `EV-J` execution — but **not** the self-approval exception path, since no self-approval is involved |
| **C. Add the Project Owner themselves as a real member** | **YES** — `SELF_APPROVAL: PROHIBITED` categorically blocks this until a valid non-self approval path exists; `EV-J`'s own STOP condition treats a trusted-without-governance self-addition as a halt condition |

```
SELF_MEMBERSHIP_PATH_REQUIRED_FOR_EMPTY_MECHANISM_IMPLEMENTATION:   NO
PROJECT_OWNER_SELF_MEMBERSHIP_ALLOWED_NOW:                          NO
```

This document does not solve the self-approval problem, propose a backup
approver, a two-person rule, a committee, a delegation, or a recusal
process. It states only that the problem does not block path A.

## §18. Ownership-transfer compatibility

Accepted governance (`STAGE6_GOVERNANCE_AUTHORITY_ESTABLISHMENT.md`):
authority is role-based; `PROJECT_OWNER` transfers on explicit project
ownership transfer; outgoing authority ends, incoming authority begins, no
overlap/gap.

What the eventual implementation must support so a later ownership transfer
does not hardcode the current human owner (constraint on `DECISION-2`, not
a new decision):

- write-execution authority must resolve to a **role or capability**, never
  a hardcoded personal user ID, email, or credential belonging to the
  current Project Owner;
- any "who approved this grant" audit field (§12) must record a role
  reference or a resolvable identity, not an assumption that today's
  Project Owner is permanent;
- whichever persistence form (`DECISION-1`) is chosen must not encode the
  current owner's personal identifier as a schema-level constant, default,
  or seed value.

No implementation choice is made here; this is a constraint that
`DECISION-1`/`DECISION-2`'s eventual resolution must satisfy, not a third
decision.

## §19. Environment / production boundaries

Safe to implement locally now, within already-existing authorization
(no new authorization granted by this document):

```
LOCAL_ADAPTER_IMPLEMENTATION (synthetic/test identities only):   WITHIN EXISTING BOUNDARY
LOCAL_UNIT/INTEGRATION_TESTS:                                     WITHIN EXISTING BOUNDARY
LOCAL_CONTRACT_TEST_AGAINST_A_REAL_ADAPTER_SHAPE:                 WITHIN EXISTING BOUNDARY (per EV-B's own "re-verify Stage6StaffIdentityAdapterContractTest against the REAL adapter" — a LOCAL verification step)
```

Remain explicitly `NOT_AUTHORIZED` by this document and unaffected by it:

```
external evidence authorization:      NOT_AUTHORIZED
real staff roster:                    NOT_CREATED
production canary:                    NOT_AUTHORIZED
EV-B:                                 NOT_COLLECTED
EV-J:                                 NOT_COLLECTED
external certification:               NO / DEFERRED
REAL_STAGE6_PRODUCTION_STAFF_CANARY:  NOT_AUTHORIZED
PRODUCTION_CUTOVER:                   NOT_AUTHORIZED
WRITER_SWITCH:                        NONE
ACCOUNT_LIFECYCLE_M8:                 LEGACY_AUTHORITY
targetProvisioned:                    false
```

`Stage6AccountCommandService`'s own `composition-absent` design (never a
Spring bean, never reachable from `platform-app`, proved by
`Stage6NoProductionActivationTest`) already enforces this boundary
structurally — a fact, not an authorization granted here.

## §20. EV-B / EV-J dependency map

```
EV_B:                            NOT_COLLECTED
EV_J:                             NOT_COLLECTED
EXTERNAL_EVIDENCE_COLLECTION:    NOT_AUTHORIZED
```

`EV-B` ("Real staff identity source") prerequisites, before it can even
become collectible:

1. `EV-A` PASS (a real deployed target must exist — a separate, unrelated
   evidence category, not addressed by this document).
2. The mechanism decided — **satisfied**: Option A selected.
3. `DECISION-1` and `DECISION-2` (§6) resolved, since `EV-B`'s "exact
   action to perform later" requires a real adapter implementing the
   DECIDED mechanism with real add/remove/revoke governance to test against.
4. The real adapter actually implemented (`MECHANISM_IMPLEMENTATION` still
   `NOT_PERFORMED`) and re-verified against `Stage6StaffIdentityAdapterContractTest`.
5. Credential/provisioning process for the real environment (`EV-D`,
   `DOWNSTREAM_ONLY`, per §5 P3d).
6. Human approval (provider-authentication-class action, per
   `DEFERRED_EXTERNAL_GATES.md` §8) and an independent reviewer — both
   explicitly required by `EV-B`'s own fields, neither performed here.

`EV-B` itself requires **zero** real staff members — its own STOP condition
prohibits adding any; synthetic/test identities only.

`EV-J` ("Staff cohort governance") prerequisite: `EV-B` PASS **and** Policy
Decision item 6 (§4) resolved. The Item 6 clause is **already satisfied**
(closed in a prior round); the `EV-B` clause is not. `EV-J` additionally
requires real governance execution (named approvers, real reasons, real
effective dates) that is explicitly never performed in any preparation
round, including this one.

Neither `EV-B` nor `EV-J` is collected, advanced, or claimed PASS by this
document.

## §21. Item 4 relationship

```
ITEM4_STATUS:   NOT_READY
ITEM4_EFFECT:   NONE
```

Item 4's formula (`DEFERRED_EXTERNAL_GATES.md` §5 row 4): **the approved
cohort size (Item 6) × expected command frequency for that cohort**.
Implementing Option A — even fully, including `DECISION-1`/`DECISION-2` and
a real adapter — supplies neither term: cohort *size* requires
`APPROVED_STAFF_COHORT` to be selected (`EV-J`/Item-6-execution territory,
§16), and *expected command frequency* is an operational fact requiring a
real, populated cohort to observe. Verified fresh this round: no accepted
source ties Item 4 readiness to mechanism implementation itself.

```
ITEM4_ADVANCED_BY_THIS_DOCUMENT:              NO
ITEM4_ADVANCED_BY_FUTURE_MECHANISM_IMPLEMENTATION_ALONE:   NO (verified from source, §21 above)
```

## §22. Low ledger (reference, unchanged, exact 5)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

## §23. Non-ledger observations (reference, unchanged, exact 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

## §24. Project Owner decision packet

Only decisions proved genuinely required before implementation. `P11`
(self-membership) is deliberately excluded here — see §17: it does not gate
implementing an empty mechanism.

---

**`DECISION-1`**

```
QUESTION:   Which persistence form (and, together with it, which logical
            bounded-context/operational owner) should the Option A
            allow-list use?
```

`WHY_REQUIRED`: No accepted source selects a persistence form (packet §5
"A" leaves `WRITE_AUTHORITY`/`AUTHORITATIVE_SOURCE` "not decided"); no
accepted source assigns a logical owner (`PLATFORM_ARCHITECTURE.md` §FTA6
explicitly leaves "a future centralized owner" for platform/security
capabilities undefined). Writing a real adapter (`StaffCohortPort`
implementation) requires knowing what it reads from and whose datastore
rules govern it.

`WHAT_IS_ALREADY_FIXED`: Identity binding is direct (canonical `sub` UUID);
no provider dependency (`DEPENDENCY_ON_PROVIDER: None`); must fail closed
if unreachable; server-side only, no client self-assertion.

`OPTION_SET`:

| ID | Candidate |
|---|---|
| `PERSIST-1` | Platform-owned database-backed managed allow-list |
| `PERSIST-2` | Controlled deploy/config-backed managed allow-list |
| `PERSIST-3` | Another independently auditable platform-controlled allow-list representation |

`EFFECT_OF_EACH_OPTION`: see the full neutral comparison table in §7
(authority, operational mutation path, revocation agility, auditability,
deployment coupling, horizontal scaling, transfer implications, provider
coupling, runtime lookup implications, failure mode, schema/config
overhead). No option is scored or ranked.

`NOT_AUTHORIZED_BY_THIS_DECISION`: a specific table name, schema, column
set, index, RLS policy, migration number, specific config file path, or
any code.

```
OWNER_SELECTION:    BLANK
OWNER_RATIONALE:    BLANK
OWNER_TIMESTAMP:    BLANK
```

---

**`DECISION-2`**

```
QUESTION:   Who/what holds technical write execution authority to add,
            remove, or revoke an allow-list entry?
```

`WHY_REQUIRED`: Item 6 resolved *policy approval* authority
(`PROJECT_OWNER`), not *technical write execution* authority — the task
explicitly forbids equating the two, and no accepted source names a
technical executor. Building the mutation path safely requires knowing who
it authorizes before that authorization guard can be written correctly.

`WHAT_IS_ALREADY_FIXED`: Policy approval authority is `PROJECT_OWNER`
(Item 6, closed); no client-controlled field may grant standing; no
self-enrollment; write-execution authority must resolve to a role/capability,
never a hardcoded personal identifier (§18, ownership-transfer
compatibility).

`OPTION_SET`:

| ID | Model |
|---|---|
| `WRITE-1` | Direct-owner-executed — the Project Owner (or their held role) personally performs writes |
| `WRITE-2` | Delegated technical execution — a separate operational/service role or automated path performs writes under an owner-approved policy |

`EFFECT_OF_EACH_OPTION`: `WRITE-1` ties every mutation to the Project
Owner's own access; `WRITE-2` separates policy approval from execution,
introducing an additional role/credential surface (whose provisioning is
itself downstream, `EV-D`, §5 P3d). Neither model is scored.

`NOT_AUTHORIZED_BY_THIS_DECISION`: naming a specific person, granting any
real credential, creating any account, or resolving the self-approval
exception path (§17 — a separate, unresolved question this decision does
not touch).

```
OWNER_SELECTION:    BLANK
OWNER_RATIONALE:    BLANK
OWNER_TIMESTAMP:    BLANK
```

---

No other decision is included. Cache/freshness (§14), audit wiring (§12),
runtime adapter class (§13), and revocation mechanics (§11) are
`IMPLEMENTATION_DETAIL_AFTER_GOVERNANCE` once `DECISION-1`/`DECISION-2` are
made, and are not repeated here as owner decisions.

## §25. Explicit non-authorizations

```
AI_RECORDS_PREPARATION:                YES
AI_DECISION_AUTHORITY:                 NONE
IMPLEMENTATION_AUTHORITY:              NONE

MECHANISM_RESELECTION:                 NONE
PERSISTENCE_SELECTION:                 NONE
TABLE_NAME_SELECTION:                  NONE
SCHEMA_WRITE:                          NONE
MIGRATION_WRITE:                       NONE
SOURCE_CODE_CHANGE:                    NONE
ADAPTER_CREATION:                      NONE
REAL_ROSTER_CREATION:                  NONE
COHORT_CREATION:                       NONE
MEMBER_ADDITION:                       NONE
PROJECT_OWNER_SELF_MEMBERSHIP_APPROVAL: NONE
SELF_APPROVAL_EXCEPTION_DEFINITION:    NONE
SUPABASE_AUTH_CHANGE:                  NONE
JWT_CLAIM_CHANGE:                      NONE
ITEM6_CHANGE:                          NONE
POLICY_COUNT_CHANGE:                   NONE
ITEM4_CHANGE:                          NONE
EV_B_COLLECTION:                       NONE
EV_J_COLLECTION:                       NONE
EXTERNAL_EVIDENCE_AUTHORIZATION:       NONE
CANARY_AUTHORIZATION:                  NONE
CUTOVER_AUTHORIZATION:                 NONE
M8_ADVANCEMENT:                        NONE

MERGE:                                 NOT_AUTHORIZED
PUSH:                                  NOT_AUTHORIZED
```

## §26. Next safe actions by decision outcome

This section describes possible future sequencing **only**; it authorizes
none of it.

| If the Project Owner... | Then a future, separately authorized round could... |
|---|---|
| Resolves `DECISION-1` and `DECISION-2` | Begin local implementation of a real `StaffCohortPort` adapter and its write path, entirely with synthetic/test identities, within the existing local/non-production boundary (§19) |
| Does not yet resolve `DECISION-1`/`DECISION-2` | No implementation round may safely begin the write path; read-only scaffolding against an undecided store would risk `DECISION-1` being made *by* code rather than *before* it |
| Resolves `DECISION-1`/`DECISION-2` but not the self-approval path (§17) | Implementation and `EV-B` evidence collection may still proceed (path A, §17) — real cohort population naming the Project Owner still may not |
| Never resolves the self-approval path | Implementation, `EV-B`, and non-self cohort population (path B, §17) remain unaffected; only path C (Project Owner as a real member) stays blocked indefinitely |
| Wants to advance toward `EV-B` | Would still need `EV-A` PASS, human approval, and an independent reviewer — none supplied by this document |

Nothing above authorizes any of these future rounds; each would require its
own explicit, separately scoped mandate.
