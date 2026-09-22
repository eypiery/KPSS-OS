# Stage-6 Staff Identity Mechanism — Local Empty-Mechanism Implementation Preparation

```
DOCUMENT_TYPE:                    SAFE_NON_CANONICAL_LOCAL_IMPLEMENTATION_PREPARATION
ARTIFACT_AUTHORITY:               SAFE_NON_CANONICAL
PURPOSE:                          LOCAL_EMPTY_MECHANISM_ENGINEERING_PREPARATION_ONLY
AI_DECISION_AUTHORITY:            NONE
IMPLEMENTATION_STATUS:            NOT_STARTED
IMPLEMENTATION_AUTHORITY_SCOPE:   LOCAL_NON_PRODUCTION_EMPTY_MECHANISM_ONLY
SOURCE_ACCEPTED_HEAD:             f460e400ac5e45d448fe338df12fe27a15c50849
REMEDIATION_OF:                   eb64d86357bead25d1902bbc55b093edc7134663 (NOT_ACCEPTED — 3 Medium, 3 Low findings; see §4/§13/§15 below)
```

## §0. Authority / scope / prohibitions

This document is an engineering preparation artifact, not an implementation.
It writes no code, no SQL, no migration file. It creates no table, schema,
role, credential, service principal, roster, cohort, or membership. It does
not collect `EV-B`/`EV-J`, authorize external evidence, a canary, a
cutover, or M8 advancement. Every concrete name in this document (schema,
table, class, role) is a **proposal** for a future implementation round —
labeled `IMPLEMENTATION_DETAIL_PROPOSAL` — never a governance selection and
never created here.

**Remediation note:** an earlier candidate (`eb64d863`) proposed a
standalone `staff_identity` schema with no canonical owning context, a
correspondingly unmapped `kpss_staff_identity_app` role, and treated a
transactional outbox as deferrable. All three were rejected on independent
audit (Medium findings 1–3 below) and are **superseded** by §4/§7/§13 of
this corrected version. They are mentioned in this document only where
useful to explain what changed and why.

```
IMPLEMENT_JAVA:           NONE
WRITE_SQL_MIGRATION:      NONE
CREATE_TABLE:             NONE
CREATE_SCHEMA:            NONE
CREATE_DB_ROLE:           NONE
CREATE_CREDENTIAL:        NONE
CREATE_SERVICE_PRINCIPAL: NONE
CREATE_REAL_ROSTER:       NONE
CREATE_REAL_COHORT:       NONE
ADD_REAL_USER:            NONE
APPROVE_MEMBERSHIP:       NONE
APPROVE_SELF_MEMBERSHIP:  NONE
COLLECT_EV_B / EV_J:      NONE
AUTHORIZE_EXTERNAL_EVIDENCE / CANARY / CUTOVER:  NONE
ADVANCE_M8:               NONE
MERGE / PUSH:             NOT_AUTHORIZED
```

## §1. Certified accepted state (reproduced, not reinterpreted)

```
STAFF_IDENTITY_SELECTION:                  MADE
SELECTED_OPTION:                           A
SELECTED_STAFF_IDENTITY_MECHANISM:         Explicit managed allow-list keyed by canonical `sub` UUID
DECISION1: MADE  → PERSISTENCE_MODEL: Platform-owned database-backed managed allow-list
                  → LOGICAL_DATA_OWNERSHIP: platform-owned
DECISION2: MADE  → TECHNICAL_WRITE_EXECUTION_MODEL: Delegated technical execution
                  → PROJECT_OWNER_POLICY_APPROVAL_AUTHORITY: PRESERVED
                  → PROJECT_OWNER_DIRECT_PRODUCTION_WRITER: NO
                  → CONCRETE_DELEGATED_ROLE_NAME: NOT_SELECTED (provisioning-time)
OWNER_PREREQUISITES_COMPLETE:              YES
LOCAL_IMPLEMENTATION_ROUND_ELIGIBLE:       YES

CURRENT_IMPLEMENTED_STAFF_IDENTITY_SOURCE: ABSENT
CURRENT_COHORT_MEMBERSHIP_SOURCE:          ABSENT
MECHANISM_IMPLEMENTATION:                  NOT_PERFORMED
REAL_STAFF_ROSTER:                         NOT_CREATED
APPROVED_STAFF_COHORT:                     NOT_SELECTED

AUTHENTICATION_AUTHORITY:                  Supabase Auth
CANONICAL_USER_ID:                         JWT `sub` UUID
ROLE_CLAIM_AUTHORITY:                      DIAGNOSTIC_ONLY / NON-AUTHORITATIVE
STAFF_CLAIM_AUTHORITY:                     ABSENT

ITEM6_POLICY_DECISION: MADE  ITEM6_APPROVED: YES  ITEM6_RESOLVED: YES
POLICIES_APPROVED: 2 / 8     POLICIES_RESOLVED: 2 / 8
PROJECT_OWNER_INTENDS_TO_BE_COHORT_MEMBER: YES
SELF_APPROVAL: PROHIBITED    SELF_MEMBERSHIP_APPROVAL: NOT_PERFORMED
SELF_APPROVAL_EXCEPTION_PATH: UNDEFINED   ALTERNATE_APPROVAL_PATH: UNDEFINED
ITEM4_STATUS: NOT_READY
EV_B: NOT_COLLECTED   EV_J: NOT_COLLECTED   EXTERNAL_EVIDENCE_COLLECTION: NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY: NOT_AUTHORIZED   PRODUCTION_CUTOVER: NOT_AUTHORIZED
WRITER_SWITCH: NONE   ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY   targetProvisioned: false
EXTERNAL_CERTIFIED: NO / DEFERRED
TARGET_AUTHORITY: NOT_AUTHORIZED  LEGACY_READ_ONLY: NOT_AUTHORIZED  LEGACY_RETIRED: NOT_AUTHORIZED
```

## §2. Fixed identity/security invariants

No implementation step below may alter any of these:

```
IDENTITY_KEY:                   canonical JWT `sub` UUID — no email, no mutable display name, no provider-local surrogate
CLIENT_SELF_ASSERTION:          PROHIBITED
SELF_ENROLLMENT:                PROHIBITED
AMBIGUOUS_RESULT:                FAIL_CLOSED → INDETERMINATE, never STAFF
ROLE_CLAIM_AS_STAFF_AUTHORITY:  PROHIBITED
APP_METADATA_AS_STAFF_AUTHORITY: PROHIBITED (no accepted source establishes otherwise)
PROVIDER_NEUTRAL_PORT:          StaffCohortPort (unchanged, not modified by this plan)
RESULT_TYPE:                    StaffMembershipDecision (STAFF / NON_STAFF / INDETERMINATE, unchanged)
PROJECT_OWNER_DIRECT_PRODUCTION_WRITER: NO
```

## §3. Existing implementation inventory (read-only, this round)

| File | Confirms |
|---|---|
| `StaffCohortPort.java` | `@FunctionalInterface resolve(UUID) -> StaffMembershipDecision`; server-side only; caller treats thrown exceptions as `INDETERMINATE` |
| `StaffMembershipDecision.java` | Three-valued; ties to `MIGRATION_ROADMAP.md` §M12.4 Stage 6 "authoritative for a staff-only cohort" |
| `InMemoryStaffCohortPort.java` | Test double: fixed in-memory `Set<UUID>`, `indeterminate` set, `simulateResolverFailure()`/`restore()`; `src/test` only |
| `Stage6AccountCommandService.java` | Composition-absent (never a Spring bean, never reachable from `platform-app`, proved by `Stage6NoProductionActivationTest`); reuses `AccountStandingRepository#applyTransition` (CAS + audit) unmodified; fail-closed on every non-success path. **Pattern precedent**: it is a Stage6-scoped *consumer* of a reusable, non-Stage6-named Account Lifecycle capability (`AccountStandingRepository`) — the exact split this remediation applies (§7, §15) |
| `AccountStandingRepository.java` | Lives at `dev.kpssos.platform.account` (root package, **not** `.stage6`) — the exact CAS persistence-port shape to mirror: narrow interface, `findByUserId`, an anti-resurrection baseline insert (`bootstrapActive`), an expected-version `applyTransition` (one local transaction: version check → new row state → immutable transition-history row), `transitionsFor` history read |
| `V003__provision_account_lifecycle.sql` (platform-foundation) | Schema-per-context convention (`CREATE SCHEMA account_lifecycle`); `user_id UUID PRIMARY KEY` with **no FK** to Supabase Auth; an immutable, trigger-enforced append-only transition/audit table; a single schema-scoped runtime role (`kpss_account_lifecycle_app`) granted per-table, conditionally (`IF EXISTS ... GRANT`) |
| `V006__account_lifecycle_registration_shadow.sql` | **Critical finding**: its own comment states the shared foundation idempotency/work-queue/outbox tables live in `public`, "which the Account Lifecycle runtime role is **fenced out of** (W2-B / §M28)" — confirming Account Lifecycle cannot write to `platform_outbox` directly and, if it ever needs outbox behavior, must own its own schema-scoped table. Also confirms the naming convention `V00N__account_lifecycle_<thing>.sql` for every schema-scoped migration after `V003` |
| `AccountLifecyclePrivilegeIT.java` | **Concretely enumerates** every allowed/forbidden SQL operation for `kpss_account_lifecycle_app` against `account_standing`/`account_standing_transition` by name (e.g. explicit `assertThatThrownBy` for `DELETE FROM account_lifecycle.account_standing`). Adding new tables to this schema under the same role requires **extending this exact test file** (§26) |
| `platform-account/README.md` | Documents `kpss_account_lifecycle_app` provisioning and its per-table grant shape in prose, referenced directly by `V003`'s own migration comment — a real file that documents-of-record for this role (§26) |
| `OutboxStore.java` / `OutboxEnvelope`/`OutboxRecord` (platform-foundation) | A real, reusable transactional-outbox **pattern class** already exists (`platform_outbox` table in `public`, envelope validation, `FOR UPDATE SKIP LOCKED` claim, idempotent `markProcessed`). Its own javadoc: *"This foundation registers no producer... A future outbox-bearing context owns its OWN outbox table + relay."* — confirms the pattern is meant to be re-instantiated per owning context, not shared |
| `JwksUserVerifier.java` / `UserPrincipal.java` | `sub` verified server-side, always a UUID, never caller-supplied |
| `AuthProbeController.java` | `role` exposed only via a non-production-gated probe; irrelevant to staff authority |
| `PLATFORM_ARCHITECTURE.md` §FTA6 | Account Lifecycle owns authoritative account standing; does **not** own fine-grained permissions belonging to *other* contexts; "a future centralized owner **may** be defined for platform/security account-level capabilities" (still undecided in general) |
| `PLATFORM_ARCHITECTURE.md` §FTA7 | Three owner categories: Authentication (Supabase Auth), Account standing (Account Lifecycle), **Resource authorization: the resource-owning bounded context** — "may this authenticated, in-good-standing principal perform this action on this resource?" |
| Module layout (`services/spring-platform/`) | Exactly three modules: `platform-foundation` (shared: auth, outbox pattern, migrations, errors), `platform-account` (domain logic, root package + `.stage6` subpackage), `platform-app` (composition root). **One Flyway history**, owned by `platform-foundation`, currently at `V007`. §M28: "one SCHEMA + one ROLE per bounded context; no grant on other schemas" |

No mutation performed. This table is the factual basis for §4 onward.

## §4. Proposed implementation placement — REMEDIATED

**Prior candidate's error (Medium finding 1, `ORPHAN_STAFF_IDENTITY_SCHEMA`):**
proposed a brand-new `staff_identity` schema with `PROPOSED_SCHEMA_OWNER_CONTEXT: NONE`.
Canonical architecture requires every data store to belong to an explicit
canonical bounded context; an owner-less schema is not a valid proposal
regardless of how carefully it is isolated.

**Fresh determination, this round:** the platform-owned staff allow-list
**can** be implemented inside an existing canonical bounded context —
**Account Lifecycle** — without inventing a context and without revising
`LOGICAL_DATA_OWNERSHIP: platform-owned`.

```
CANONICAL_BOUNDED_CONTEXT_OWNER:      Account Lifecycle
PROPOSED_SCHEMA:                      account_lifecycle (existing)
PROPOSED_SCHEMA_OWNER_CONTEXT:        Account Lifecycle
IMPLEMENTATION_BOUNDED_CONTEXT_MODEL: FAITHFUL_EXISTING_CONTEXT
IMPLEMENTATION_PLACEMENT:
  Java (reusable capability):   dev.kpssos.platform.account (root package) —
                                 sibling of AccountStandingRepository, NOT
                                 nested under .stage6.
  Java (Stage6-specific port):  dev.kpssos.platform.account.stage6 —
                                 unchanged package, already home to
                                 StaffCohortPort / Stage6AccountCommandService.
  Schema:                       account_lifecycle (existing, reused).
CLASSIFICATION: ARCHITECTURE_IMPLEMENTATION_DETAIL
```

**Why Account Lifecycle, and why this does not revise governance:**

- §FTA6's exclusion ("Account Lifecycle does NOT own fine-grained
  permissions or relationships **belonging to other contexts**") lists
  concrete examples — Preparation ownership, Knowledge Engine reviewer
  assignment, Question Bank reviewer assignment, Assessment admin
  capability, Social moderation, Game reward-mutation authority. Every one
  of those is authorization over **another domain's own resource**. The
  staff allow-list this round builds is different in kind: its entire
  reason for existing, per `MIGRATION_ROADMAP.md` §M12.4 and
  `StaffMembershipDecision`'s own javadoc, is to gate **who may invoke
  Account Lifecycle's own commands** (`SuspendAccount`/`ReactivateAccount`
  via `Stage6AccountCommandService`) during the canary stage of Account
  Lifecycle's own authority-transfer migration. §FTA7's own three-way split
  assigns exactly this case — *"may this authenticated, in-good-standing
  principal perform this action on this resource?"* — to **"the
  resource-owning bounded context."** The resource here is Account
  Lifecycle's own standing-mutation command surface, so Account Lifecycle
  is the resource-owning context for *this specific* authorization
  question. This is narrower than, and does not contradict, §FTA6's
  exclusion of *other* domains' fine-grained permissions.
- `LOGICAL_DATA_OWNERSHIP: platform-owned` was certified as the governance
  abstraction level distinguishing this mechanism from a provider-external
  one (Options B/C/D in the original A–E comparison all depend on a
  third-party directory/IdP). Account Lifecycle — an internal Spring
  bounded context with no external provider dependency — satisfies
  "platform-owned" exactly. Placing the data there is a **concrete
  implementation** of "platform-owned," not a narrowing of it: "platform-owned"
  was never a claim that a *new* bounded context must be invented, only
  that the data must not depend on an external identity/directory provider.
- §M28 ("one schema + one role per bounded context; no grant on other
  schemas") is satisfied by construction: this remains the **same**
  bounded context, so reusing its **existing** schema and role is the
  correct application of M28 — not a violation of it. The prior candidate's
  error was treating "platform-owned" as requiring a *different* schema
  from Account Lifecycle's own; nothing in governance requires that, and
  §FTA6/§FTA7 read together point the other way for this specific
  authorization question.
- No new Project Owner governance decision is required: the certified
  `LOGICAL_DATA_OWNERSHIP: platform-owned` value is unchanged, unrevised,
  and unreinterpreted. This is a bounded-context **placement** finding
  within that already-certified abstraction, exactly as §4 of the original
  task instructions anticipated.

```
SCHEMA_ROLE_ISOLATION_MODEL: COMPLIANT
```

No new, unmapped application role is proposed. `kpss_account_lifecycle_app`
(existing) is reused, with additional per-table grants only (§17). No
cross-schema grant of any kind is introduced.

## §5. Database representation design

```
canonical staff identity key = JWT `sub` UUID   (no email, no role-claim, no display name, no provider-local surrogate)
```

| Concern | Design |
|---|---|
| Logical table purpose | One row per canonical UUID that currently holds allow-list standing — mirrors `account_standing`'s "one row per account" shape |
| Canonical UUID key | `user_id UUID PRIMARY KEY` — **no foreign key** to Supabase Auth, and **no foreign key to `account_standing`** either (a distinct aggregate in the same schema, not a child row) — identical no-FK invariant to `account_standing.user_id` (§D2.1/§SEC4/§FTA6) |
| Minimum fields | `user_id`, a status/standing column, a monotonic version counter (CAS, mirrors `status_version`), `created_at`, `updated_at` |
| Status model | Two states are sufficient for the allow-list itself: `active` (currently granted) and `revoked` (no longer granted) — mirrors the two-state shape already proven safe for `account_standing`'s CAS pattern, without inventing a broader state machine than the mechanism needs |
| Timestamps | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` |
| Revocation representation | A status transition (`active` → `revoked`) on the same row, recorded via the same CAS `applyTransition`-style method, **not** a physical `DELETE` — preserves the row so "who was ever granted, and when revoked" remains queryable, consistent with the anti-resurrection / never-silently-recreated discipline already used for `account_standing` |
| Audit correlation | The domain transition table (§6) plus the mandatory transactional outbox row (§13) together carry `added_by`/`revoked_by`-equivalent actor references — matching `EV-B`'s own expected artifact shape (`governanceRecordSample: {addedBy, addedAt, revokedBy?, revokedAt?}`) |
| Uniqueness | `user_id` as primary key is itself the uniqueness constraint — one standing row per identity, no duplicates possible by construction |
| Indexes | None beyond the primary key needed for the entry table itself; the transition/history table gets an index on `(user_id, status_version)`, mirroring `idx_account_standing_transition_user` |
| Foreign-key policy | **None** — no FK to `auth.users`, no FK to `account_standing`, and no FK to any other schema (§M28 "no grant on other schemas"; matches `account_standing`'s own "no FK, no cascade" invariant) |
| RLS relevance | Not applicable in the same sense as user-facing Supabase-RLS-governed tables — this is a Spring-owned OLTP table reached only through the application's own JDBC role, not through PostgREST/Supabase client access; access control is enforced by the schema-scoped runtime role grant (§17), not by RLS policy |
| Transaction boundaries | One local PostgreSQL transaction per grant/revoke: entry-row CAS update + transition-history insert + **mandatory transactional outbox append** (§13) — no distributed transaction, no 2PC (§14) |

Not overdesigned: no soft-delete flag beyond the two-state model, no extra
metadata columns beyond what `EV-B`'s own expected artifact already names.

## §6. Proposed table/migration model

```
PROPOSED_SCHEMA_NAME:        account_lifecycle (existing, reused — §4)
PROPOSED_TABLE_NAME:         account_lifecycle.staff_allowlist_entry
PROPOSED_COMPANION_TABLE:    account_lifecycle.staff_allowlist_transition   (append-only domain history — NOT itself Security Audit truth, §9)
PROPOSED_OUTBOX_TABLE:       account_lifecycle.outbox   (mandatory, §13)
TABLE_NAME_AUTHORITY:        IMPLEMENTATION_DETAIL_PROPOSAL
```

`staff_allowlist_entry` (not `staff_membership` or `staff_roster`) is
proposed specifically because it mirrors the certified mechanism's own
name — "Explicit managed **allow-list**" — without borrowing the separate
"cohort **membership**" vocabulary that `EV-J`/Item 6 use for the distinct,
not-yet-authorized real-cohort-approval concern (§20, §22 below keep these
two concepts apart deliberately).

Proposed shape (design only, no DDL executed):

```
account_lifecycle.staff_allowlist_entry
  user_id          UUID PRIMARY KEY            -- canonical sub, no FK
  standing         TEXT NOT NULL CHECK (standing IN ('active','revoked'))
  status_version   BIGINT NOT NULL DEFAULT 0 CHECK (status_version >= 0)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()

account_lifecycle.staff_allowlist_transition   -- append-only DOMAIN HISTORY (§9), immutable (BEFORE UPDATE/DELETE trigger, mirrors V003)
  transition_id      UUID PRIMARY KEY DEFAULT gen_random_uuid()
  user_id            UUID NOT NULL              -- no FK, survives independently (mirrors account_standing_transition)
  previous_standing  TEXT
  new_standing       TEXT NOT NULL CHECK (new_standing IN ('active','revoked'))
  status_version     BIGINT NOT NULL CHECK (status_version >= 0)
  actor_reference    TEXT NOT NULL              -- who executed the write (§16, §17)
  reason             TEXT NOT NULL
  occurred_at        TIMESTAMPTZ NOT NULL DEFAULT now()

account_lifecycle.outbox   -- MANDATORY transactional outbox (§13), schema-owned, same shape class as OutboxEnvelope/OutboxRecord
  event_id           UUID PRIMARY KEY
  event_type         TEXT NOT NULL
  contract_version   TEXT NOT NULL
  aggregate_type     TEXT NOT NULL              -- 'staff_allowlist_entry'
  aggregate_id       TEXT NOT NULL              -- user_id as text
  envelope           JSONB NOT NULL
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
  processed_at       TIMESTAMPTZ                -- NULL until a future relay processes it (§13, §14)
  attempt_count      INT NOT NULL DEFAULT 0
  last_error         TEXT
```

```
PROPOSED_MIGRATION:   V008__account_lifecycle_staff_allowlist.sql
```

`V008` follows directly from the current `V007` head; at implementation
time this number must be re-verified (another round could land `V008`
first), so it is a proposal, not a reservation. The name follows the
established `V00N__account_lifecycle_<thing>.sql` convention exactly
(`V004__account_lifecycle_mutation_boundary.sql`,
`V006__account_lifecycle_registration_shadow.sql`, etc.) — it is **not**
`provision_account_lifecycle` again, since the schema already exists; this
migration only adds tables to it.

Migration plan (not written):

1. All three tables (§6) created inside the **existing** `account_lifecycle`
   schema — no `CREATE SCHEMA` statement, since it already exists (`V003`).
2. The transition table's immutability trigger reuses the same pattern as
   `V003`'s `reject_transition_history_mutation()` — a schema-scoped
   function, already present in this schema, either reused directly or
   mirrored for the new table.
3. The outbox table needs no immutability trigger (rows are mutated exactly
   once, by a future relay, to set `processed_at` — §13/§14) but does need
   the same "runtime role never gets more than it needs" discipline as
   every other table in this schema.
4. Conditional, existence-checked `GRANT` block (mirrors `V003`'s `DO $$
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_account_lifecycle_app') ...`)
   — no new role is referenced; the migration extends grants for the
   **existing** role only.
5. DDL/schema ownership: whatever role owns the migration run today (the
   existing Flyway migration-owner role) — no new migration-runner
   credential is proposed.
6. Grants to `kpss_account_lifecycle_app` (§17): `SELECT, INSERT, UPDATE`
   on `staff_allowlist_entry` (no `DELETE`); `SELECT, INSERT` on
   `staff_allowlist_transition` (append-only); `SELECT, INSERT` on
   `outbox` (append-only from the application's perspective — a future
   relay's own `UPDATE`/claim privileges are a separate, deferred grant,
   §13/§14).

No production credential is invented. No new role name is proposed
anywhere in this document (§4, §16).

## §7. Delegated technical writer design — REMEDIATED

**Prior candidate's error (Low finding 6,
`STAGE6_SPECIFIC_PLATFORM_CAPABILITY_COUPLING`):** proposed
`Stage6StaffAllowlistAdministrationService` as *the* delegated writer,
coupling a reusable, Account-Lifecycle-owned capability to Stage6-specific
naming and (via the rejected schema) placement.

**Corrected model**, mirroring the **exact existing precedent** this
repository already establishes for `AccountStandingRepository` /
`Stage6AccountCommandService`:

```
governance approver:               PROJECT_OWNER (Item 6, unchanged)
reusable delegated-write capability: StaffAllowlistRepository.grant(...) / .revoke(...)
                                      — Account-Lifecycle-owned, no Stage6 coupling,
                                      analogous to AccountStandingRepository.applyTransition(...)
database credential/role:          kpss_account_lifecycle_app (existing, reused — §4, §16)
runtime read path:                 the same role, SELECT only, via PostgresStaffCohortPort (§9)
security audit emitter:            the mandatory account_lifecycle.outbox append, same local transaction as the mutation (§13)
```

Project Owner is **not** granted direct DB writer access anywhere in this
design. `StaffAllowlistRepository` (interface) and its implementation
`PostgresStaffAllowlistRepository` are proposed at `dev.kpssos.platform.account`
(root package, §4) — **the reusable capability itself carries no Stage6
name**, exactly as `AccountStandingRepository` does not.

If a Stage6-specific orchestration layer is ever needed on top of it
(business rules analogous to `Stage6AccountCommandService`'s membership /
routing / illegal-transition checks), that wrapper **may** legitimately
carry a Stage6-scoped name (e.g. `Stage6StaffAllowlistCommandService`) —
because at that point it is correctly described as a Stage6-specific
*consumer* of a reusable capability, exactly mirroring
`Stage6AccountCommandService`'s own relationship to `AccountStandingRepository`.
No such wrapper is required or proposed for this local, empty-mechanism
round; `StaffAllowlistRepository`'s own `grant`/`revoke` methods are
sufficient as the delegated write capability, exercised directly by test
code.

The technical execution path is therefore: (governance-approved intent) →
a caller invokes `StaffAllowlistRepository.grant(...)`/`.revoke(...)` →
one local transaction (entry CAS + transition insert + mandatory outbox
append, §13/§14) → `kpss_account_lifecycle_app` executes the actual SQL as
the application's own runtime identity, never as a personal Project Owner
credential.

## §8. Approval / write execution separation

```
POLICY_APPROVAL_AUTHORITY:                PROJECT_OWNER (Item 6, unchanged)
TECHNICAL_WRITE_EXECUTION_AUTHORITY_MODEL: DELEGATED — StaffAllowlistRepository, running as kpss_account_lifecycle_app
RUNTIME_READ_AUTHORITY:                   the same schema-scoped role, SELECT only
CREDENTIAL_AUTHORITY:                     DOWNSTREAM / provisioning-time (EV-D) — not created here
```

No automatic self-service writes, no Project Owner direct DB writes, no
unreviewed production mutation path, and no client-driven standing change
exist in this design — there is no HTTP surface at all in this local round
(§15), and the only caller of `StaffAllowlistRepository`'s write methods is
test code, exactly as `AccountStandingRepository.applyTransition` is
exercised today.

## §9. Runtime `StaffCohortPort` adapter design

```
PROPOSED_RUNTIME_ADAPTER:   PostgresStaffCohortPort  (implements the existing, unmodified StaffCohortPort; placed in dev.kpssos.platform.account.stage6, §4)
backed by:                  PostgresStaffAllowlistRepository (implements StaffAllowlistRepository; placed in dev.kpssos.platform.account, §4)
```

`StaffAllowlistRepository` is proposed to mirror `AccountStandingRepository`'s
exact shape:

```
interface StaffAllowlistRepository {
  Optional<StaffAllowlistEntry> findByUserId(UUID userId);
  StaffAllowlistEntry grant(UUID userId, String actorReference, String reason);
  StaffAllowlistEntry revoke(UUID userId, long expectedVersion, String actorReference, String reason);
  List<StaffAllowlistTransition> transitionsFor(UUID userId);
}
```

`PostgresStaffCohortPort.resolve(UUID userId)`:

| Input / condition | Output |
|---|---|
| `userId == null` | `INDETERMINATE` (malformed input, reject, do not guess) |
| No row found (`findByUserId` empty) | `NON_STAFF` — the store was reachable and confirms non-membership |
| Row found, `standing = active` | `STAFF` |
| Row found, `standing = revoked` | `NON_STAFF` |
| DB unavailable / connection failure | `INDETERMINATE` — caught, never propagated as `STAFF` |
| DB timeout | `INDETERMINATE`, bounded (statement/lock timeout, no hang — mirrors `SqlSafety.applyLocalTimeouts` already used by the outbox package) |
| Duplicate/corrupt row (should be structurally impossible — `user_id` is the primary key) | `INDETERMINATE` if ever observed — never guessed as `STAFF` |
| Malformed input (non-UUID upstream) | Rejected before reaching this adapter — `StaffCohortPort#resolve(UUID)`'s own signature only accepts a `UUID`, so malformed-string rejection happens at the caller boundary (`JwksUserVerifier`), not here |

No provider-specific identity authority is invented — the adapter reads
only the canonical `user_id` column, keyed identically to `JwksUserVerifier`'s
already-verified `sub` UUID. No cross-domain repository access: this
adapter and its repository read only `account_lifecycle.staff_allowlist_entry`,
never another schema.

## §10. Fail-closed semantics

Reproduced from the accepted preparation artifact's own `EV-C` matrix
(unchanged), applied to the concrete adapter above:

```
source unavailable / outage   -> INDETERMINATE (fails closed, §FTA6)
lookup timeout                 -> INDETERMINATE, bounded
unknown user                   -> NON_STAFF (confirmed absent) — distinct from INDETERMINATE
malformed UUID                 -> rejected before this adapter (caller boundary)
revoked membership              -> NON_STAFF within the same read (no separate revalidation window needed for a direct-read design, §11)
conflicting/duplicate row       -> INDETERMINATE (never guessed)
```

No provider fact is invented. `Stage6AccountCommandService`'s existing
catch-all (any thrown exception ⇒ `INDETERMINATE`) remains the outer
safety net regardless of whether this adapter resolves `INDETERMINATE`
internally or lets an exception propagate.

## §11. Cache / freshness model

```
CACHE_SELECTION:   NO_CACHE (direct read on every resolve() call)
CLASSIFICATION:    IMPLEMENTATION_DETAIL
```

No cache policy was selected by the Project Owner, and none is selected
here either. `NO_CACHE` is proposed as the **initial local implementation**
specifically because it introduces no additional staleness window beyond
PostgreSQL's own read consistency — a direct `SELECT ... WHERE user_id = ?`
against a primary-key-indexed table is already the cheapest possible query
shape, and it makes revocation visible on the very next read with no
invalidation logic to build or test. No TTL, no bound, and no new owner
decision is introduced. If a future round finds this insufficient, that
finding — not this document — would decide whether caching becomes
owner-decision-required.

## §12. Revocation design

```
revocation requirement:  FIXED (unchanged)
revocation mechanics:    designed here, not implemented
REVOCATION_POLICY_REQUIRED_BEFORE_EMPTY_IMPLEMENTATION: NO
REVOCATION_POLICY_REQUIRED_BEFORE_FIRST_REAL_ENTRY:     YES
```

Future local mechanics (design only):

1. **Governance decision to revoke** — outside this document's scope;
   assumed already made by whoever holds the delegated write capability
   (§7).
2. **Technical removal** — `StaffAllowlistRepository.revoke(userId,
   expectedVersion, actorReference, reason)`: a CAS transition
   `active → revoked` at `expectedVersion + 1`, in one local transaction
   with the transition-history insert **and the mandatory outbox append**
   (§13) — mirrors `applyTransition` exactly, extended with the outbox row.
3. **Runtime visibility** — with `NO_CACHE` (§11), the very next
   `resolve()` call sees `revoked` ⇒ `NON_STAFF`; no explicit cache
   invalidation step exists because no cache exists.
4. **Audit emission** — the same transaction that flips `standing` also
   inserts the immutable transition row **and the outbox row** (§13) —
   atomic by construction, no separate audit-write step to forget, and no
   scenario where the mutation commits without both.
5. **Stale-permission avoidance** — because reads are uncached and
   PostgreSQL is the single authoritative source, there is no second copy
   of standing anywhere to go stale.

No TTL, no SLA, and no numeric revalidation window is chosen — "bounded"
remains the accepted source's own word, unquantified, per the accepted
preparation artifact.

## §13. Security audit / transactional outbox design — REMEDIATED (MANDATORY)

**Prior candidate's error (Medium finding 3,
`TRANSACTIONAL_OUTBOX_OMITTED` / `SECURITY_AUDIT_LOCAL_HISTORY_CONFLATION`):**
treated the domain transition table as sufficient Security Audit truth on
its own, and treated the transactional outbox as an optional, deferrable
design option. Canonical security rule requires high-risk privileged
actions (a staff-standing grant/revoke is exactly such an action) to commit
the security-audit intent through a transactional outbox in the **same** DB
transaction as the business mutation. The transition table alone does not
satisfy this — it is domain history, not audit-of-record.

```
TRANSITION_TABLE_MODEL:                                DOMAIN_HISTORY_ONLY
SECURITY_AUDIT_MODEL:                                  FAITHFUL
TRANSACTIONAL_OUTBOX_REQUIRED_IN_LOCAL_IMPLEMENTATION: YES  (recording — not the relay)
OUTBOX_RELAY_REQUIRED_IN_LOCAL_IMPLEMENTATION:         NO   (delivery may be deferred)
OUTBOX_OWNERSHIP_MODEL:                                RESOLVED — account_lifecycle.outbox (§4, §6)
```

Corrected model, stated precisely:

```
account_lifecycle.staff_allowlist_transition  =  domain mutation history (who/what/when at the aggregate level)
account_lifecycle.outbox row                   =  the durable, atomic Security Audit INTENT (§13 below)
a future central/long-term Security Audit sink =  downstream canonical audit capability (relay delivers to it — deferred)
Stage6CanaryTelemetry                          =  observability — separate from all of the above (§O44)
```

Canonical boundary preserved: `PLATFORM_ARCHITECTURE.md` §O44 —
Observability ≠ Analytics ≠ Security Audit, three separate systems.
`Stage6CanaryTelemetry` remains observability only and is **not** converted
into, and does **not substitute for**, security-audit truth in this design.

**Outbox ownership (step 9 of the remediation instructions):** Account
Lifecycle has no existing *producer*-side outbox table today —
`V006__account_lifecycle_registration_shadow.sql` builds only a *consumer*
receipt (`account_registration_receipt`), the opposite direction. No
existing table is reused because none exists yet for this direction. Per
the outbox package's own documented convention ("a future outbox-bearing
context owns its OWN outbox table + relay"), this document proposes a
**new, schema-owned** `account_lifecycle.outbox` table (§6) — not
`staff_identity.outbox` (rejected, §4), not a write into the shared
`platform_outbox` in `public` (architecturally impossible: `V006`'s own
comment confirms the Account Lifecycle runtime role is fenced out of
`public` by §M28), and not shared across bounded contexts. It reuses the
**Java shape classes** (`OutboxEnvelope`, `OutboxRecord`, `NeutralEnvelopes`)
already defined in `platform-foundation`, pointed at the new, schema-owned
table via a thin, schema-scoped store analogous to `OutboxStore` (§16).

**Mandatory recording, deferrable relay (step 8):**

```
OUTBOX RECORDING (append inside the mutation's own transaction):  REQUIRED NOW
OUTBOX RELAY / DELIVERY TO A CENTRAL SECURITY AUDIT SINK:          MAY BE DEFERRED
```

There is no destination yet to relay to (no production authority, no
external evidence authorized) — but the durable, atomic **recording** of
the audit intent is not conditioned on a relay existing. It is required for
every successful grant/revoke starting with the very first local test.

| Field | Design |
|---|---|
| Event ID | `event_id` — a fresh UUID per grant/revoke, distinct from `user_id` |
| Event type | `event_type` — e.g. `staff_allowlist.granted` / `staff_allowlist.revoked` |
| Canonical subject UUID | `aggregate_id` — the same canonical `sub` UUID throughout (as text, matching `OutboxRecord`'s existing shape), no secondary identifier, never an email |
| Operation / transition | Carried in the JSON `envelope` — `previous_standing` → `new_standing` |
| Actor reference | Carried in the `envelope` — which delegated capability executed the write (§7, §8) — never a raw client-supplied value |
| Reason | Carried in the `envelope`, mirroring the transition table's own `reason` column |
| Occurred timestamp | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` |
| Correlation / trace context | If the existing outbox envelope convention already carries one (it does not appear to, per `OutboxEnvelope`'s current fields) none is invented here; if a future round finds the existing convention already supports it, reuse it — do not invent a new field ahead of that |
| Schema/version metadata | `contract_version` — reused directly from the existing `OutboxEnvelope` convention, not invented fresh |

No personal identifiers are used as the audit subject. No email is ever
the authoritative subject — `aggregate_id` is always the canonical `sub`
UUID.

Write transaction coupling: the outbox `INSERT` happens in the **same**
local transaction as the `staff_allowlist_entry` CAS update **and** the
`staff_allowlist_transition` insert (§14). If the outbox insert cannot be
durably committed, the **entire transaction rolls back**, including the
business-state mutation — a grant/revoke that cannot be recorded as an
audit intent never takes effect. No 2PC, no distributed transaction, no
global exactly-once (§14).

## §14. Transaction / idempotency model — REMEDIATED

```
grant standing:  account_lifecycle.staff_allowlist_entry mutation
                 + account_lifecycle.staff_allowlist_transition insert
                 + account_lifecycle.outbox append
                 — ONE local PostgreSQL transaction, ONE owning bounded context (Account Lifecycle)
revoke standing: same three-part write, same single local transaction
audit emission:  the outbox append is part of that SAME transaction — not a second commit, and not optional
```

If the outbox append fails for any reason (constraint violation, I/O
error, anything), the whole transaction rolls back — the entry-row
mutation and the transition-history insert are undone along with it. There
is no code path where standing changes without a durable, atomic audit
intent, and no code path where a false-success audit intent exists without
a corresponding standing change (§19).

No distributed transaction, no 2PC, no cross-schema local transaction
(§M28's "no grant on other schemas" implies no cross-schema write either —
all three writes land in the same `account_lifecycle` schema). PostgreSQL
remains the single authoritative OLTP store for this data. Downstream
delivery from the outbox (the relay) is separately at-least-once with
idempotent consumers (`markProcessed` is itself idempotent, per
`OutboxStore`'s existing implementation) — not invented fresh, reused from
the existing pattern — and is explicitly deferred (§13).

Idempotency for the write path itself: `expectedVersion`-CAS (mirrors
`applyTransition`) makes a retried grant/revoke with a stale version fail
loudly (`StaleAccountStandingVersionException`-style exception, proposed
name `StaleStaffAllowlistVersionException`) rather than silently
double-applying, overwriting a newer state, or producing a duplicate
authority transition (§19, test X).

## §15. API / service surface

```
NEW_PUBLIC_HTTP_ENDPOINT: NOT PROPOSED
```

No new public administration endpoint is needed for local/synthetic
testing. `StaffAllowlistRepository`'s write methods (§7) are exercised
directly by test code — mirroring exactly how `AccountStandingRepository.applyTransition`
is exercised today. Exposing an administrative mutation surface is
explicitly not necessary for this local, empty-mechanism, synthetic-identity-only
round, and is not proposed.

## §16. Delegated writer authorization — REMEDIATED

**Prior candidate's error (Medium finding 2,
`STAFF_IDENTITY_ROLE_CONTEXT_MISMATCH` / `M28_SCHEMA_ROLE_VIOLATION`):**
proposed a new `kpss_staff_identity_app` role while the Java runtime lived
in `platform-account` / Account Lifecycle — an unmapped role creating a
cross-schema-grant seam.

```
PROPOSED_DELEGATED_WRITER:   StaffAllowlistRepository.grant(...) / .revoke(...)
                              (Account-Lifecycle-owned; no bespoke Stage6-named
                              administration-service class required — §7)
executing under:              kpss_account_lifecycle_app  (existing role, reused — no new role)
```

Project Owner policy authority is explicitly **not** equated with this
runtime credential — `kpss_account_lifecycle_app` is the same application
service account already provisioned out of band for `account_standing`
(`V003`'s conditional `GRANT` pattern), never a personal credential
belonging to any human, including the Project Owner. This round proposes
**no new role, no new credential** — only additional per-table grants to
the existing role (§6, §17), which is itself the correct M28-compliant
outcome once ownership is resolved to Account Lifecycle (§4).

A thin, schema-scoped outbox store (analogous to `OutboxStore`, §13) is
also proposed to run under this same role — `account_lifecycle.outbox` is
inside the same schema, so no additional role or grant seam is introduced
by it either.

## §17. DB authorization — re-evaluated after ownership correction

```
SCHEMA_ROLE_ISOLATION_MODEL: COMPLIANT
```

| Requirement | Status |
|---|---|
| No Project Owner direct DB rights | Satisfied — no role or grant in this design is scoped to a human identity |
| No client rights | Satisfied — no HTTP surface exists (§15); no grant is ever exposed to `service_role` or an anon/authenticated Supabase key |
| No cross-schema grants | Satisfied — every new table lives in `account_lifecycle`; `kpss_account_lifecycle_app` gets no grant outside that schema |
| Owning-context role only | Satisfied — `kpss_account_lifecycle_app` is the Account Lifecycle context's own existing role (§4, §16) |
| Minimum required privileges | `SELECT` (read, via `PostgresStaffCohortPort`); `SELECT, INSERT, UPDATE` on `staff_allowlist_entry` (no `DELETE` — logical revocation only, unchanged from the prior round's correct choice, §5); `SELECT, INSERT` on `staff_allowlist_transition` (append-only); `SELECT, INSERT` on `outbox` (append-only from the application's side — a future relay's own claim/`UPDATE` privilege is a separate, deferred grant, not proposed here) |
| No `DELETE` while logical revocation is selected | Satisfied — unchanged from §5/§6 |
| Mutation function preference | This repository's existing convention favors PL/pgSQL functions for cross-cutting invariants that must hold regardless of caller (see `V006`'s `consume_account_registration` `SECURITY DEFINER` function) **only** where a single sanctioned path must be enforced at the database layer itself; for this mechanism, the CAS discipline already lives correctly in `AccountStandingRepository`'s Java-level pattern (`applyTransition`), which this design mirrors directly — a DB function is not proposed as required, consistent with how `account_standing`'s own CAS write is plain application-level SQL, not a stored function |

No implementation performed. This is a grant-plan proposal only.

## §18. Synthetic-only local bootstrap

```
NO real user UUIDs. NO actual Project Owner UUID.
```

| Concern | Design |
|---|---|
| Test UUID strategy | `UUID.randomUUID()` per test case, generated fresh at test-run time — never a fixed, reused, or hardcoded UUID that could be mistaken for a real identity |
| Fixture lifecycle | Each test creates its own synthetic entries and tears them down (transactional test rollback or explicit cleanup) — mirrors the existing `InMemoryStaffCohortPort`/`ShadowBackboneHarness`-style test-fixture conventions already in `platform-account`'s test tree |
| Cleanup | Integration tests run inside a transaction rolled back after each test, or an explicit `DELETE ... WHERE user_id = ANY(:testIds)` scoped to that test's own generated IDs only |
| Proving no real roster exists | An architecture/integration test asserts `staff_allowlist_entry` is empty except for the current test's own transactionally-scoped rows — mirrors `Stage6NoProductionActivationTest`'s "prove absence" style |
| Proving Project Owner is not inserted | No test fixture ever uses a UUID sourced from any real governance document, environment variable, or configuration — this is enforced by review, not by a runtime check, since the mechanism has no concept of "the Project Owner" at all (§2 — no such authority exists in the identity model) |
| Proving no self-enrollment | A test asserts that no code path reachable from an authenticated request can call `StaffAllowlistRepository.grant` — an architecture test analogous to `Stage6NoProductionActivationTest` |

## §19. Test matrix — EXTENDED (mandatory outbox tests added)

| ID | Scenario | Test kind |
|---|---|---|
| A | Canonical UUID recognized when explicitly seeded synthetically ⇒ `STAFF` | Repository/adapter unit or IT |
| B | Unknown UUID ⇒ `NON_STAFF` | Repository/adapter unit or IT |
| C | Revoked synthetic member ⇒ `NON_STAFF` | Repository/adapter IT |
| D | DB unavailable ⇒ `INDETERMINATE` / fail closed | Adapter unit (mocked failure) or IT (killed connection) |
| E | Timeout ⇒ `INDETERMINATE` / fail closed | Adapter IT with bounded statement timeout |
| F | Duplicate/corrupt data ⇒ fail closed | Adapter unit (impossible by schema, tested defensively) |
| G | Malformed UUID ⇒ fail closed | Caller-boundary unit test (`JwksUserVerifier`, unchanged) |
| H | Client cannot self-enroll | Architecture test — no authenticated-request path reaches `grant` |
| I | Role claim cannot grant staff standing | Unit test — `PostgresStaffCohortPort` never reads a `role` claim at all |
| J | Project Owner has no direct writer path | Architecture test — no DB role/credential named after or scoped to a human exists in composition |
| K | Delegated writer can grant synthetic standing | Repository IT |
| L | Delegated writer can revoke synthetic standing | Repository IT |
| M | Entry mutation + transition row + **outbox row** all created atomically with one grant/revoke call | Repository IT — assert all three rows exist after one call, in one transaction |
| N | Failed mutation does not emit false-success **transition row or outbox row** | Repository IT — force a mid-transaction failure, assert neither the transition row nor the outbox row persists (full rollback) |
| O | Runtime read uses canonical JWT `sub` UUID | Adapter unit — input type is `UUID`, sourced only from `UserPrincipal` |
| P | No cache/staleness with the initial no-cache design | Adapter IT — revoke then immediately re-read, assert `NON_STAFF` with no delay |
| Q | No real cohort/roster data present | Architecture/IT — table empty outside test-scoped synthetic rows |
| R | Production composition remains disabled unless explicitly wired for local test | Architecture test — no new Spring bean wires `StaffAllowlistRepository`'s write path into `platform-app` |
| **S** | Synthetic grant commits entry + transition + outbox **atomically** | Repository IT |
| **T** | Synthetic revoke commits entry + transition + outbox **atomically** | Repository IT |
| **U** | Outbox insert failure rolls back the grant (entry + transition also absent) | Repository IT — inject an outbox-insert failure (e.g. a temporary constraint violation) |
| **V** | Outbox insert failure rolls back the revoke (entry stays at its pre-revoke state, no transition row) | Repository IT |
| **W** | No false-success **security audit** (outbox) event on a failed mutation, distinct from N's transition-row check | Repository IT |
| **X** | Retries/idempotency do not create an invalid duplicate authority transition — a retried `grant`/`revoke` with a stale `expectedVersion` fails loudly instead of double-applying | Repository IT |
| **Y** | Relay absence does NOT prevent durable local outbox recording — the row commits and sits with `processed_at IS NULL` indefinitely without blocking the mutation | Repository IT |
| **Z** | Observability (`Stage6CanaryTelemetry`) does not substitute for the outbox audit intent — a test asserts the outbox row exists independently of whether telemetry was recorded | Repository IT |

```
TEST_PLAN_MODEL: COMPLETE_FOR_PROPOSED_SCOPE
```

Categorized: **unit** (F partial, I, O), **repository/IT** (A, B, C, D, E,
F, K, L, M, N, P, S, T, U, V, W, X, Y, Z), **architecture** (H, J, Q, R),
**caller-boundary unit** (G, already covered by existing `JwksUserVerifier`
tests).

## §20. Failure / recovery matrix

| Scenario | Required behavior |
|---|---|
| Read outage | `INDETERMINATE`, no hang (§9, §10) |
| Write outage | The call fails/throws; no row is left in a half-written state (transaction rollback) |
| Audit/outbox failure | **Mandatory** rollback of the entire transaction, including the entry-row mutation and the transition row (§13, §14, tests U/V) — this is no longer merely "if an outbox is later added"; it is required now |
| Transaction rollback | Standard PostgreSQL rollback semantics — no partial commit possible within one local transaction |
| Constraint failure (e.g. CHECK violation) | Transaction aborts, no row changes, exception propagates to the caller (which fail-closes per §10) |
| Duplicate grant (already `active`) | CAS `expectedVersion` mismatch — mirrors `StaleAccountStandingVersionException`; the caller sees a clear conflict, not a silent double-apply |
| Double revoke (already `revoked`) | Same CAS mismatch behavior — no silent no-op that could mask a stale caller assumption |
| Concurrent grant/revoke | The CAS `expectedVersion` check serializes conflicting writers — exactly one wins, the other receives a stale-version failure and must re-read |
| Process restart | No in-memory state to lose — `NO_CACHE` (§11) means every restart resumes with the durable DB state as the sole source of truth |
| Partial failure (crash mid-transaction) | PostgreSQL's own transactional guarantees ensure no partial row/transition/outbox triple is ever visible to another reader |

No silent allow anywhere in this matrix. No path resolves `STAFF` on
uncertainty, and no path records a standing change without its audit
intent (§13, §14).

## §21. Observability

Implementation-level observability for local debugging (kept separate from
§13's security-audit truth, per §O44 — see also test Z):

- Structured log lines (via the existing `StructuredLogger`, already used
  by `AuthProbeController`) around grant/revoke calls, redaction-safe as
  the existing convention already requires.
- Optional `Stage6CanaryTelemetry`-style counters for adapter outcomes
  (`STAFF`/`NON_STAFF`/`INDETERMINATE` frequency), mirroring
  `Stage6AccountCommandService`'s existing `telemetry.cohortDecision(...)`
  call shape — for local debugging visibility only, never treated as the
  audit trail, and never a substitute for the mandatory outbox row (§13).

No production alert thresholds and no policy-relevant numeric thresholds
are proposed — none are needed for a local, non-production round, and
inventing one would exceed this document's scope.

## §22. Real-entry hard stop

```
REAL_STAFF_ENTRY:                NOT_AUTHORIZED
PROJECT_OWNER_ENTRY:             NOT_AUTHORIZED
APPROVED_STAFF_COHORT:           NOT_SELECTED
SELF_APPROVAL_EXCEPTION_PATH:    UNDEFINED
```

How engineering avoids accidentally creating a real entry:

- Every test-authored UUID is generated fresh (`UUID.randomUUID()`) at test
  run time (§18) — there is structurally no code path in this local round
  that accepts an externally supplied "real" identity for grant/revoke,
  because there is no HTTP surface at all (§15).
- No configuration file, environment variable, or seed script in this plan
  references any real person's UUID, email, or name — this document itself
  contains none.
- The architecture test proving the write path is never Spring-composed
  into `platform-app` (§19-R) is the same structural guardrail already
  proven for `Stage6AccountCommandService` — a real entry cannot occur via
  production traffic because the write path is not reachable from
  production composition at all in this round.
- Item 6's cohort-selection and `EV-J`'s governed real-cohort package
  remain entirely separate, later, explicitly-gated activities (§16 of the
  prerequisite preparation artifact) — nothing in this local implementation
  plan performs or shortcuts them.

## §23. Item 4 / EV / production boundaries — preserved exactly

```
ITEM4_STATUS: NOT_READY
EV_B: NOT_COLLECTED   EV_J: NOT_COLLECTED   EXTERNAL_EVIDENCE_COLLECTION: NOT_AUTHORIZED
REAL_STAGE6_PRODUCTION_STAFF_CANARY: NOT_AUTHORIZED   PRODUCTION_CUTOVER: NOT_AUTHORIZED
WRITER_SWITCH: NONE   ACCOUNT_LIFECYCLE_M8: LEGACY_AUTHORITY
targetProvisioned: false   EXTERNAL_CERTIFIED: NO / DEFERRED
```

This local implementation plan supplies none of Item 4's inputs (approved
cohort size, expected command frequency), and does not move any external
evidence or production boundary. Building the mechanism locally is a
separate activity from every one of these gates (§20 of the prerequisite
preparation artifact).

## §24. Low ledger (reference, unchanged, exact 5)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

## §25. Non-ledger observations (reference, unchanged, exact 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

## §26. Ordered implementation sequence — REMEDIATED

1. **Migration** — `V008__account_lifecycle_staff_allowlist.sql` (three
   tables inside the **existing** `account_lifecycle` schema: entry,
   transition, outbox; immutability trigger for the transition table;
   conditional role grants extending `kpss_account_lifecycle_app`).
   Nothing else can be built or tested without these tables existing.
2. **Domain model + repository interface** — `StaffAllowlistEntry`,
   `StaffAllowlistTransition`, `StaffAllowlistRepository` (interface only)
   at `dev.kpssos.platform.account` (root package, §4).
3. **Repository implementation** — `PostgresStaffAllowlistRepository`
   (CAS grant/revoke, mirrors `applyTransition`, **plus the mandatory
   outbox append in the same transaction**, §13/§14) + its exception type
   (`StaleStaffAllowlistVersionException`) + a thin schema-scoped outbox
   store (reusing `OutboxEnvelope`/`OutboxRecord` from platform-foundation,
   pointed at `account_lifecycle.outbox`).
4. **Repository tests** — unit + IT, covering test-matrix rows A, B, C, D,
   E, F, K, L, M, N, P, S, T, U, V, W, X (§19) — proves the persistence
   layer, including the mandatory atomic outbox behavior, is correct
   before anything else depends on it.
5. **Runtime adapter** — `PostgresStaffCohortPort` (implements
   `StaffCohortPort`, delegates to the repository, §9–§10) at
   `dev.kpssos.platform.account.stage6`.
6. **Adapter tests** — unit tests for O, I, G-adjacent boundary behavior.
7. **Architecture tests** — composition-absence proof (mirrors
   `Stage6NoProductionActivationTest`), self-enrollment-impossible proof,
   relay-absence-does-not-block-recording proof (H, J, Q, R, Y in §19).
8. **Extend `AccountLifecyclePrivilegeIT`** — add explicit allowed/forbidden
   assertions for the three new tables under `kpss_account_lifecycle_app`,
   matching its existing style for `account_standing`/`account_standing_transition`
   (§3, §29).
9. **Update `platform-account/README.md`** — document the extended grant
   shape for `kpss_account_lifecycle_app` (§3, §29).
10. **Synthetic fixtures / bootstrap proof** — Q in §19: assert no real
    roster data exists.
11. **Local validation pass** — run the full new test suite plus the
    existing `Stage6*`/`AccountStanding*`/`AccountLifecyclePrivilegeIT`
    suites to confirm no regression.
12. **Governance boundary re-verification** — before submitting for audit,
    re-confirm every §22/§23 invariant still holds (no real entry, no Item
    4/EV/production advancement) by inspection of the diff itself.

A schema-owned outbox **relay** (continuous background delivery to a
central sink) is explicitly **not** in this sequence — only the mandatory
atomic **recording** (step 3) is in scope; relay/delivery becomes relevant
once a real downstream destination exists, which this local round does not
authorize (§13).

## §27. Expected mutation budget — REMEDIATED

Estimated, not artificially minimized — actual counts may vary once real
engineering begins. The prior candidate's claim of "0 existing files
modified" (Low finding 5) is corrected below with concrete evidence.

```
Migration files to add:              1   (V008__account_lifecycle_staff_allowlist.sql)
Main/production Java files to add:   8–10
  - StaffAllowlistEntry.java
  - StaffAllowlistTransition.java
  - StaffAllowlistRepository.java (interface)
  - PostgresStaffAllowlistRepository.java
  - StaleStaffAllowlistVersionException.java
  - PostgresStaffCohortPort.java
  - A thin schema-scoped outbox store (mirrors OutboxStore, pointed at account_lifecycle.outbox)
  - (possible) a small config/properties holder if datasource routing needs it — TBD at implementation time

Existing files to MODIFY:            2–4   (implementation-time verification required)
  - services/spring-platform/platform-account/src/test/java/dev/kpssos/platform/account/AccountLifecyclePrivilegeIT.java
    — MUST extend its enumerated allowed/forbidden-operation assertions to
    cover the three new tables under kpss_account_lifecycle_app (confirmed
    by fresh inspection this round: this test hardcodes table names and
    operations explicitly, it does not enumerate dynamically)
  - services/spring-platform/platform-account/README.md
    — documents kpss_account_lifecycle_app's grant shape in prose,
    referenced directly by V003's own migration comment; a realistic
    documentation-of-record update
  - services/spring-platform/platform-account/src/test/java/dev/kpssos/platform/account/AccountLifecycleProvisioning.java
    — POSSIBLE, if this test-support helper hardcodes the schema's table
    list or a role-bootstrap sequence that must be extended; requires
    implementation-time inspection to confirm
  - a Flyway-history/migration-count assertion, IF one exists elsewhere in
    the test suite (not confirmed this round; flagged for implementation-time
    inspection since V008 changes the total migration count)

Test files to add:                   7–10
  - Repository unit/IT test(s), including the mandatory outbox-atomicity tests (S–Z)
  - Adapter unit test(s)
  - Architecture/composition-absence test(s)
  - Synthetic-bootstrap / no-real-roster test(s)

Configuration changes:               0–1 (local test datasource/schema registration, if the test harness needs explicit awareness beyond what Flyway already provides)
```

## §28. STOP conditions for the future implementation round — EXTENDED

STOP and return to governance if, during implementation:

- canonical identity would need to change (anything other than JWT `sub`
  UUID becomes necessary);
- a real user identifier would be required for any test or fixture to
  pass;
- the Project Owner would need direct production writer rights to make
  progress;
- a new Project Owner governance decision unexpectedly becomes necessary;
- existing architecture conflicts with "platform-owned" persistence in a
  way not already resolved by §4's Account Lifecycle placement;
- cross-domain/cross-schema DB access would be required (violates §M28);
- the allow-list would need `role` claim or `app_metadata` as an authority
  source (violates §2's fixed invariants);
- migration history would need to be rewritten (V001–V007 must never be
  edited);
- production authority of any kind would be implied or exercised;
- external evidence collection would be required to validate any part of
  the local implementation (it should not be — everything here is
  locally, synthetically testable, per the accepted preparation artifact's
  own `EV-B`/`EV-C` framing);
- **`NEW_CANONICAL_BOUNDED_CONTEXT_REQUIRED`** — if, at implementation
  time, fresh inspection shows Account Lifecycle genuinely cannot host this
  data (e.g. a canonical source surfaces that explicitly forbids it), do
  not fall back to inventing an orphan schema again — stop and return to
  governance;
- **`MANDATORY_SECURITY_AUDIT_OUTBOX_CANNOT_BE_OWNED_ATOMICALLY_BY_SELECTED_CONTEXT`**
  — if it turns out `account_lifecycle.outbox` cannot be written atomically
  with the entry/transition mutation within Account Lifecycle's own schema
  and role (e.g. an unforeseen cross-schema requirement), do not weaken the
  atomicity requirement or defer recording — stop and return to governance.

## §29. Implementation acceptance criteria — EXTENDED

A future implementation must satisfy all of the following before
submission for independent audit:

```
[ ] canonical JWT sub UUID only — no email, role, or app_metadata authority
[ ] database-backed, platform-owned allow-list, placed inside the EXISTING account_lifecycle schema (not an orphan schema)
[ ] delegated technical writer is StaffAllowlistRepository (Account-Lifecycle-owned, no Stage6-coupled naming), not a Project Owner personal path
[ ] Project Owner not a direct DB writer anywhere in composition or credentials
[ ] no new, unmapped DB role — kpss_account_lifecycle_app (existing) reused, no cross-schema grant
[ ] StaffCohortPort remains unchanged and provider-neutral
[ ] fail-closed on every ambiguous/outage/malformed/duplicate case (never STAFF on uncertainty)
[ ] staff_allowlist_transition is treated as domain history ONLY — never claimed as Security Audit truth by itself
[ ] every successful grant/revoke atomically commits a transactional outbox (account_lifecycle.outbox) audit-intent row in the SAME local transaction
[ ] if the outbox insert cannot commit, the entire mutation (entry + transition) rolls back — no exceptions
[ ] outbox relay/delivery to a central sink may remain disabled/deferred locally — recording may not be deferred
[ ] observability (Stage6CanaryTelemetry) kept distinct from, and never a substitute for, the outbox audit intent
[ ] mutation + transition + outbox row committed atomically (one local transaction, one owning bounded context)
[ ] AccountLifecyclePrivilegeIT extended to cover the new tables (not left stale)
[ ] platform-account/README.md updated to document the extended grant shape
[ ] no real users, no real cohort, no self-membership approval anywhere in code or fixtures
[ ] no external evidence collected or claimed
[ ] no production authority granted, implied, or exercised
[ ] all new tests green; no regression in existing Stage6*/AccountStanding*/AccountLifecyclePrivilegeIT suites
[ ] migration is forward-only (V001–V007 untouched, V008 additive only)
[ ] no cross-domain/cross-schema DB access (§M28 respected)
```

```
IMPLEMENTATION_ACCEPTANCE_CRITERIA_MODEL: FAITHFUL
```

## §30. Next safe action

The next safe action, if the Project Owner or an independent auditor
accepts this preparation, is a separately authorized **local
implementation round** that executes §26's sequence — still bounded by
every prohibition in §0 and §28, still synthetic-identity-only, still
producing zero real entries. This document does not itself authorize that
round; it only prepares it.
