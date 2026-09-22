# Stage-6 Staff Identity Mechanism — Local Empty-Mechanism Implementation Preparation

```
DOCUMENT_TYPE:                    SAFE_NON_CANONICAL_LOCAL_IMPLEMENTATION_PREPARATION
ARTIFACT_AUTHORITY:               SAFE_NON_CANONICAL
PURPOSE:                          LOCAL_EMPTY_MECHANISM_ENGINEERING_PREPARATION_ONLY
AI_DECISION_AUTHORITY:            NONE
IMPLEMENTATION_STATUS:            NOT_STARTED
IMPLEMENTATION_AUTHORITY_SCOPE:   LOCAL_NON_PRODUCTION_EMPTY_MECHANISM_ONLY
SOURCE_ACCEPTED_HEAD:             f460e400ac5e45d448fe338df12fe27a15c50849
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
| `StaffMembershipDecision.java` | Three-valued; ties to `MIGRATION_ROADMAP.md` §M12.4 Stage 6 |
| `InMemoryStaffCohortPort.java` | Test double: fixed in-memory `Set<UUID>`, `indeterminate` set, `simulateResolverFailure()`/`restore()`; `src/test` only |
| `Stage6AccountCommandService.java` | Composition-absent (never a Spring bean, never reachable from `platform-app`, proved by `Stage6NoProductionActivationTest`); reuses `AccountStandingRepository#applyTransition` (CAS + audit) unmodified; fail-closed on every non-success path |
| `AccountStandingRepository.java` | The exact CAS persistence-port shape to mirror: narrow interface, `findByUserId`, an anti-resurrection baseline insert (`bootstrapActive`), an expected-version `applyTransition` (one local transaction: version check → new row state → immutable transition-history row), `transitionsFor` history read |
| `V003__provision_account_lifecycle.sql` (platform-foundation) | Schema-per-context convention (`CREATE SCHEMA account_lifecycle`); `user_id UUID PRIMARY KEY` with **no FK** to Supabase Auth; an immutable, trigger-enforced append-only transition/audit table; a single schema-scoped runtime role (`kpss_account_lifecycle_app`) granted per-table, conditionally (`IF EXISTS ... GRANT`) |
| `OutboxStore.java` / `OutboxEnvelope`/`OutboxRecord` (platform-foundation) | A real, reusable transactional-outbox pattern already exists (`platform_outbox` table, envelope validation, `FOR UPDATE SKIP LOCKED` claim, idempotent `markProcessed`). Its own javadoc: *"This foundation registers no producer... A future outbox-bearing context owns its OWN outbox table + relay."* — the shared table is a pattern reference, not a table other contexts write into |
| `JwksUserVerifier.java` / `UserPrincipal.java` | `sub` verified server-side, always a UUID, never caller-supplied |
| `AuthProbeController.java` | `role` exposed only via a non-production-gated probe; irrelevant to staff authority |
| Module layout (`services/spring-platform/`) | Exactly three modules: `platform-foundation` (shared: auth, outbox, migrations, errors), `platform-account` (domain logic incl. `stage6` package), `platform-app` (composition root). **One Flyway history**, owned by `platform-foundation`, currently at `V007`. §M28: "one SCHEMA + one ROLE per bounded context; no grant on other schemas." |

No mutation performed. This table is the factual basis for §4 onward.

## §4. Proposed implementation placement

```
IMPLEMENTATION_PLACEMENT:
  Java:    dev.kpssos.platform.account.stage6 (module platform-account) — the
           SAME package already holding StaffCohortPort, StaffMembershipDecision,
           Stage6AccountCommandService.
  Schema:  a NEW, dedicated PostgreSQL schema, proposed name `staff_identity`
           (§6), provisioned by a NEW migration in platform-foundation's
           existing Flyway series — mirroring exactly how V003 provisioned
           the `account_lifecycle` schema from the same shared migration
           location.
CLASSIFICATION: ARCHITECTURE_IMPLEMENTATION_DETAIL
```

Why this does not change or reinterpret the governance-level "platform-owned"
decision:

- Governance decided the *ownership level* — `platform-owned` — not
  Account-Lifecycle-owned, not any existing business bounded context's
  data. `PLATFORM_ARCHITECTURE.md` §FTA6 explicitly excludes fine-grained
  staff/privileged standing from what Account Lifecycle owns, so this data
  is deliberately **not** placed inside the `account_lifecycle` schema —
  doing so would silently narrow "platform-owned" into "Account-Lifecycle-owned,"
  which this document does not do.
- §M28's "one schema + one role per bounded context; no grant on other
  schemas" is a DB-isolation discipline already applied uniformly to every
  schema in this repository. Giving the staff-identity data its own schema
  (rather than reusing `account_lifecycle` or `public`) applies that same
  discipline to a "platform-owned" capability without asserting it is a new
  full business bounded context in the `§FTA6`-style "FINAL DECISION" sense
  — it is a safe, source-consistent default for schema *isolation*, not a
  claim about domain ownership beyond what governance already decided.
- Java package placement is independent of DB schema/role ownership. Keeping
  the code in the existing `stage6` package (already the established home
  for every Stage-6-specific class) requires no new module boundary and no
  new architecture decision; module boundaries are the more significant
  architectural commitment that this document does not make.
- Migration-file *location* (which Flyway history it lands in) mirrors the
  single, already-established convention: every schema so far is
  provisioned from `platform-foundation`'s one shared migration series.
  Using the same location for a new schema is not a new precedent.

No architecture source makes this placement impossible without a new
Project Owner decision — the module layout, schema-per-context convention,
and single shared Flyway history are already established and directly
support it. Not `STOP`ped.

## §5. Database representation design

```
canonical staff identity key = JWT `sub` UUID   (no email, no role-claim, no display name, no provider-local surrogate)
```

| Concern | Design |
|---|---|
| Logical table purpose | One row per canonical UUID that currently holds allow-list standing — mirrors `account_standing`'s "one row per account" shape |
| Canonical UUID key | `user_id UUID PRIMARY KEY` — **no foreign key** to Supabase Auth or any other table (identical invariant to `account_standing.user_id`, §D2.1/§SEC4/§FTA6) |
| Minimum fields | `user_id`, a status/standing column, a monotonic version counter (CAS, mirrors `status_version`), `created_at`, `updated_at` |
| Status model | Two states are sufficient for the allow-list itself: `active` (currently granted) and `revoked` (no longer granted) — mirrors the two-state shape already proven safe for `account_standing`'s CAS pattern, without inventing a broader state machine than the mechanism needs |
| Timestamps | `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()` |
| Revocation representation | A status transition (`active` → `revoked`) on the same row, recorded via the same CAS `applyTransition`-style method, **not** a physical `DELETE` — preserves the row so "who was ever granted, and when revoked" remains queryable, consistent with the anti-resurrection / never-silently-recreated discipline already used for `account_standing` |
| Audit correlation | A companion append-only transition table (§6, §13) carries `added_by`/`revoked_by` actor references — matching `EV-B`'s own expected artifact shape (`governanceRecordSample: {addedBy, addedAt, revokedBy?, revokedAt?}`) |
| Uniqueness | `user_id` as primary key is itself the uniqueness constraint — one standing row per identity, no duplicates possible by construction |
| Indexes | None beyond the primary key needed for the entry table itself; the transition/history table gets an index on `(user_id, status_version)`, mirroring `idx_account_standing_transition_user` |
| Foreign-key policy | **None** — no FK to `auth.users`, to `account_lifecycle.account_standing`, or to any other schema (§M28 "no grant on other schemas"; matches `account_standing`'s own "no FK, no cascade" invariant) |
| RLS relevance | Not applicable in the same sense as user-facing Supabase-RLS-governed tables — this is a Spring-owned OLTP table reached only through the application's own JDBC role, not through PostgREST/Supabase client access; access control is enforced by the schema-scoped runtime role grant (§7), not by RLS policy |
| Transaction boundaries | One local PostgreSQL transaction per grant/revoke: entry-row CAS update + transition-history insert (+ optional outbox append, §13) — no distributed transaction, no 2PC (§14) |

Not overdesigned: no soft-delete flag beyond the two-state model, no extra
metadata columns beyond what `EV-B`'s own expected artifact already names.

## §6. Proposed table/migration model

```
PROPOSED_SCHEMA_NAME:        staff_identity
PROPOSED_TABLE_NAME:         staff_identity.staff_allowlist_entry
PROPOSED_COMPANION_TABLE:    staff_identity.staff_allowlist_transition   (append-only, mirrors account_standing_transition)
TABLE_NAME_AUTHORITY:        IMPLEMENTATION_DETAIL_PROPOSAL
```

`staff_allowlist_entry` (not `staff_membership` or `staff_roster`) is
proposed specifically because it mirrors the certified mechanism's own
name — "Explicit managed **allow-list**" — without borrowing the separate
"cohort **membership**" vocabulary that `EV-J`/Item 6 use for the distinct,
not-yet-authorized real-cohort-approval concern (§16, §21 below keep these
two concepts apart deliberately).

Proposed shape (design only, no DDL executed):

```
staff_identity.staff_allowlist_entry
  user_id          UUID PRIMARY KEY            -- canonical sub, no FK
  standing         TEXT NOT NULL CHECK (standing IN ('active','revoked'))
  status_version   BIGINT NOT NULL DEFAULT 0 CHECK (status_version >= 0)
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()

staff_identity.staff_allowlist_transition   -- append-only, immutable (BEFORE UPDATE/DELETE trigger, mirrors V003)
  transition_id      UUID PRIMARY KEY DEFAULT gen_random_uuid()
  user_id            UUID NOT NULL              -- no FK, survives independently (mirrors account_standing_transition)
  previous_standing  TEXT
  new_standing       TEXT NOT NULL CHECK (new_standing IN ('active','revoked'))
  status_version     BIGINT NOT NULL CHECK (status_version >= 0)
  actor_reference    TEXT NOT NULL              -- who executed the write (§7, §13)
  reason             TEXT NOT NULL
  occurred_at        TIMESTAMPTZ NOT NULL DEFAULT now()
```

```
PROPOSED_MIGRATION:   V008__provision_staff_identity_allowlist.sql
```

`V008` follows directly from the current `V007` head; at implementation
time this number must be re-verified (another round could land `V008`
first), so it is a proposal, not a reservation.

Migration plan (not written):

1. `CREATE SCHEMA IF NOT EXISTS staff_identity;` — new, isolated from
   `account_lifecycle`, `public`, and every other schema.
2. Create `staff_allowlist_entry` and `staff_allowlist_transition` exactly
   as designed in §5/§6, with the same immutability trigger pattern as
   `V003`'s `reject_transition_history_mutation()` (a schema-scoped
   equivalent function, not a shared one, to avoid a cross-schema
   dependency).
3. Conditional, existence-checked `GRANT` block (mirrors `V003`'s `DO $$
   IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'kpss_staff_identity_app') ...`)
   — the migration never assumes the runtime role already exists; infra
   provisions it out of band, exactly as today's convention requires.
4. DDL/schema ownership: whatever role owns the migration run today (the
   existing Flyway migration-owner role) — no new migration-runner
   credential is proposed.
5. Runtime read grant: `GRANT SELECT` on `staff_allowlist_entry` to the
   schema's own app role (§7).
6. Delegated mutation grant: `GRANT SELECT, INSERT, UPDATE` on
   `staff_allowlist_entry` (no `DELETE` — revocation is a state transition,
   not a row deletion) and `GRANT SELECT, INSERT` on
   `staff_allowlist_transition` (append-only) to the same schema-scoped
   role — **one role for the schema**, matching §M28 and the exact
   `kpss_account_lifecycle_app` precedent (per-table grant granularity, not
   per-role separation).

No production credential is invented. The role name itself is a proposal
(§7).

## §7. Delegated technical writer design

```
governance approver:               PROJECT_OWNER (Item 6, unchanged)
application write capability:      a new application-layer service, proposed name Stage6StaffAllowlistAdministrationService
database credential/role:          a single schema-scoped runtime role, proposed name kpss_staff_identity_app
runtime read path:                 the same role, SELECT only, via PostgresStaffCohortPort (§9)
security audit emitter:            the append-only staff_allowlist_transition insert, same local transaction as the mutation (§13)
```

Project Owner is **not** granted direct DB writer access anywhere in this
design. The proposed shape prefers capability-oriented application
mutation over direct human DB writes, mirroring `Stage6AccountCommandService`'s
own precedent exactly:

- A new service, `Stage6StaffAllowlistAdministrationService`, package-private
  execution methods (mirrors `Stage6AccountCommandService#execute`'s
  package-visibility), **never a Spring bean, never wired into
  `platform-app`**, proved by a new architecture test analogous to
  `Stage6NoProductionActivationTest`.
- It performs the write through `StaffAllowlistRepository` (§9), never raw
  SQL from a controller, never a database function invoked directly by a
  human.
- The technical execution path is therefore: (governance-approved) intent
  → this service's method call → `StaffAllowlistRepository` CAS write →
  `kpss_staff_identity_app` executes the actual `UPDATE`/`INSERT` as the
  application's own runtime identity, never as a personal Project Owner
  credential.

An internal-only application service (not an admin HTTP endpoint, not a
database function invoked by a human, not a deploy/config-triggered path)
is the architecture-consistent path, because: (a) `Stage6AccountCommandService`
already establishes this exact shape for the sibling Stage-6 mutation
surface; (b) no HTTP endpoint is needed for synthetic/local testing (§15);
(c) a database function would bypass the application-layer fail-closed and
audit-emission logic this design deliberately keeps in Java, next to the
existing `StaffCohortPort`/`StaffMembershipDecision` vocabulary.

## §8. Approval / write execution separation

```
POLICY_APPROVAL_AUTHORITY:                PROJECT_OWNER (Item 6, unchanged)
TECHNICAL_WRITE_EXECUTION_AUTHORITY_MODEL: DELEGATED — Stage6StaffAllowlistAdministrationService, running as kpss_staff_identity_app
RUNTIME_READ_AUTHORITY:                   the same schema-scoped role, SELECT only
CREDENTIAL_AUTHORITY:                     DOWNSTREAM / provisioning-time (EV-D) — not created here
```

No automatic self-service writes, no Project Owner direct DB writes, no
unreviewed production mutation path, and no client-driven standing change
exist in this design — there is no HTTP surface at all in this local round
(§15), and the only caller of the administration service is test code,
exactly as `Stage6AccountCommandService` is today.

## §9. Runtime `StaffCohortPort` adapter design

```
PROPOSED_RUNTIME_ADAPTER:   PostgresStaffCohortPort  (implements the existing, unmodified StaffCohortPort)
backed by:                  PostgresStaffAllowlistRepository (implements a new StaffAllowlistRepository interface)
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
already-verified `sub` UUID.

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
   with the transition-history insert — mirrors `applyTransition` exactly.
3. **Runtime visibility** — with `NO_CACHE` (§11), the very next
   `resolve()` call sees `revoked` ⇒ `NON_STAFF`; no explicit cache
   invalidation step exists because no cache exists.
4. **Audit emission** — the same transaction that flips `standing` also
   inserts the immutable transition row (§13) — atomic by construction, no
   separate audit-write step to forget.
5. **Stale-permission avoidance** — because reads are uncached and
   PostgreSQL is the single authoritative source, there is no second copy
   of standing anywhere to go stale.

No TTL, no SLA, and no numeric revalidation window is chosen — "bounded"
remains the accepted source's own word, unquantified, per the accepted
preparation artifact.

## §13. Security audit / outbox design

```
SECURITY_AUDIT_MODEL:  staff_identity.staff_allowlist_transition (durable, immutable, append-only) as the audit-of-record; a schema-owned transactional outbox for downstream delivery is a design option, deferred beyond this local round
```

Canonical boundary preserved: `PLATFORM_ARCHITECTURE.md` §O44 —
Observability ≠ Analytics ≠ Security Audit, three separate systems.
`Stage6CanaryTelemetry` remains observability only and is **not** converted
into security-audit truth by this design.

| Field | Design |
|---|---|
| Audit event(s) | One immutable row per grant/revoke in `staff_allowlist_transition` |
| Write transaction coupling | The transition insert happens in the **same local transaction** as the `staff_allowlist_entry` CAS update — atomic, no separate audit write to forget or fail independently |
| Actor reference | `actor_reference` column — records which delegated capability/service executed the write (§7, §8) — never a raw client-supplied value |
| Subject canonical UUID | `user_id` — the same canonical `sub` UUID throughout, no secondary identifier |
| Operation | `previous_standing` → `new_standing` (`NULL → active` for a grant, `active → revoked` for a revocation) |
| Result | Implicit — the row's existence **is** the successful result (§14: a failed mutation never reaches this insert) |
| Timestamp | `occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()` |
| Correlation/trace reference | Not proposed as a new column unless a future round finds a concrete need — no accepted source requires one for this specific table, and none is invented here |

The existing generic `OutboxStore`/`OutboxEnvelope` pattern (platform-foundation)
is a real, reusable **pattern class**, but its own javadoc states plainly
that "a future outbox-bearing context owns its OWN outbox table + relay" —
the shared `platform_outbox` table is not meant to be written into by
every context. A schema-owned `staff_identity.outbox` table, following the
same envelope/claim/mark-processed shape, is architecturally consistent
**if** downstream delivery is ever needed — but building and running a
relay that delivers somewhere has no destination yet (no production
authority, no external evidence authorized). This document proposes the
append-only transition table as the sufficient local audit-of-record for
`EV-B`'s own "produces an audited record" requirement, and treats the
outbox/relay portion as an explicitly **deferrable** design option, not a
requirement of this local round.

## §14. Transaction / idempotency model

```
grant standing:            entry-row insert/CAS + transition-row insert — ONE local transaction
revoke standing:           entry-row CAS + transition-row insert — ONE local transaction
audit emission:            same transaction as the mutation (§13) — not a second commit
```

No distributed transaction, no 2PC, no cross-schema local transaction
(§M28's "no grant on other schemas" implies no cross-schema write either).
PostgreSQL remains the single authoritative OLTP store for this data. If a
future round adds an outbox (§13), it follows the established
transactional-outbox convention: outbox append commits in the SAME local
transaction as the domain write; downstream delivery is separately
at-least-once with idempotent consumers (`markProcessed` is itself
idempotent, per `OutboxStore`'s existing implementation) — not invented
fresh, reused from the existing pattern.

Idempotency for the write path itself: `expectedVersion`-CAS (mirrors
`applyTransition`) makes a retried grant/revoke with a stale version fail
loudly (`StaleAccountStandingVersionException`-style exception, proposed
name `StaleStaffAllowlistVersionException`) rather than silently
double-applying or overwriting a newer state.

## §15. API / service surface

```
NEW_PUBLIC_HTTP_ENDPOINT: NOT PROPOSED
```

No new public administration endpoint is needed for local/synthetic
testing. `Stage6StaffAllowlistAdministrationService` (§7) is an internal
application service, exercised directly by test code — mirroring exactly
how `Stage6AccountCommandService` is exercised today (package-private,
never Spring-wired, never reachable from `platform-app`). Exposing an
administrative mutation surface is explicitly not necessary for this local,
empty-mechanism, synthetic-identity-only round, and is not proposed.

## §16. Delegated writer authorization

```
PROPOSED_DELEGATED_WRITER:   application-layer capability — Stage6StaffAllowlistAdministrationService,
                              executing under a single schema-scoped runtime DB role,
                              proposed name kpss_staff_identity_app
```

Project Owner policy authority is explicitly **not** equated with this
runtime credential — `kpss_staff_identity_app` is an application service
account, provisioned out of band exactly as `kpss_account_lifecycle_app`
already is (V003's own conditional `GRANT` pattern), never a personal
credential belonging to any human, including the Project Owner. Concrete
role naming and actual credential provisioning are implementation/provisioning
detail (`EV-D`) — this document proposes a name for planning clarity only
and creates neither the role nor any credential.

## §17. Synthetic-only local bootstrap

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
| Proving no self-enrollment | A test asserts that no code path reachable from an authenticated request (as opposed to the internal administration service) can call `StaffAllowlistRepository.grant` — an architecture test analogous to `Stage6NoProductionActivationTest`, asserting `Stage6StaffAllowlistAdministrationService` is never Spring-composed |

## §18. Test matrix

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
| K | Delegated writer can grant synthetic standing | Service-layer IT |
| L | Delegated writer can revoke synthetic standing | Service-layer IT |
| M | Audit record/transition row created atomically with mutation | Repository IT — assert both rows exist after one call, in one transaction |
| N | Failed mutation does not emit false-success audit | Repository IT — force a mid-transaction failure, assert no transition row persists (rollback) |
| O | Runtime read uses canonical JWT `sub` UUID | Adapter unit — input type is `UUID`, sourced only from `UserPrincipal` |
| P | No cache/staleness with the initial no-cache design | Adapter IT — revoke then immediately re-read, assert `NON_STAFF` with no delay |
| Q | No real cohort/roster data present | Architecture/IT — table empty outside test-scoped synthetic rows |
| R | Production composition remains disabled unless explicitly wired for local test | Architecture test — mirrors `Stage6NoProductionActivationTest` for the new administration service |

Categorized: **unit** (F partial, I, O), **repository/IT** (A, B, C, D, E,
F, K, L, M, N, P), **architecture** (H, J, Q, R), **caller-boundary unit**
(G, already covered by existing `JwksUserVerifier` tests).

## §19. Failure / recovery matrix

| Scenario | Required behavior |
|---|---|
| Read outage | `INDETERMINATE`, no hang (§9, §10) |
| Write outage | The service call fails/throws; no row is left in a half-written state (transaction rollback) |
| Audit/outbox failure (if an outbox is later added) | The domain write and the audit write share one transaction (§13, §14) — a failure of one rolls back both; there is no scenario where standing changes without an audit row, or vice versa |
| Transaction rollback | Standard PostgreSQL rollback semantics — no partial commit possible within one local transaction |
| Constraint failure (e.g. CHECK violation) | Transaction aborts, no row changes, exception propagates to the caller (which fail-closes per §10) |
| Duplicate grant (already `active`) | CAS `expectedVersion` mismatch — mirrors `StaleAccountStandingVersionException`; the caller sees a clear conflict, not a silent double-apply |
| Double revoke (already `revoked`) | Same CAS mismatch behavior — no silent no-op that could mask a stale caller assumption |
| Concurrent grant/revoke | The CAS `expectedVersion` check serializes conflicting writers — exactly one wins, the other receives a stale-version failure and must re-read |
| Process restart | No in-memory state to lose — `NO_CACHE` (§11) means every restart resumes with the durable DB state as the sole source of truth |
| Partial failure (crash mid-transaction) | PostgreSQL's own transactional guarantees ensure no partial row/transition pair is ever visible to another reader |

No silent allow anywhere in this matrix. No path resolves `STAFF` on
uncertainty.

## §20. Observability

Implementation-level observability for local debugging (kept separate from
§13's security-audit truth, per §O44):

- Structured log lines (via the existing `StructuredLogger`, already used
  by `AuthProbeController`) around grant/revoke calls in
  `Stage6StaffAllowlistAdministrationService`, redaction-safe as the
  existing convention already requires.
- Optional `Stage6CanaryTelemetry`-style counters for adapter outcomes
  (`STAFF`/`NON_STAFF`/`INDETERMINATE` frequency), mirroring
  `Stage6AccountCommandService`'s existing `telemetry.cohortDecision(...)`
  call shape — for local debugging visibility only, never treated as the
  audit trail.

No production alert thresholds and no policy-relevant numeric thresholds
are proposed — none are needed for a local, non-production round, and
inventing one would exceed this document's scope.

## §21. Real-entry hard stop

```
REAL_STAFF_ENTRY:                NOT_AUTHORIZED
PROJECT_OWNER_ENTRY:             NOT_AUTHORIZED
APPROVED_STAFF_COHORT:           NOT_SELECTED
SELF_APPROVAL_EXCEPTION_PATH:    UNDEFINED
```

How engineering avoids accidentally creating a real entry:

- Every test-authored UUID is generated fresh (`UUID.randomUUID()`) at test
  run time (§17) — there is structurally no code path in this local round
  that accepts an externally supplied "real" identity for grant/revoke,
  because there is no HTTP surface at all (§15) and the administration
  service is never Spring-composed (§7, §18-R).
- No configuration file, environment variable, or seed script in this plan
  references any real person's UUID, email, or name — this document itself
  contains none.
- The architecture test proving `Stage6StaffAllowlistAdministrationService`
  is composition-absent (§18-R) is the same structural guardrail already
  proven for `Stage6AccountCommandService` — a real entry cannot occur via
  production traffic because the write path is not reachable from
  production composition at all in this round.
- Item 6's cohort-selection and `EV-J`'s governed real-cohort package
  remain entirely separate, later, explicitly-gated activities (§16 of the
  prerequisite preparation artifact) — nothing in this local implementation
  plan performs or shortcuts them.

## §22. Item 4 / EV / production boundaries — preserved exactly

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

## §23. Low ledger (reference, unchanged, exact 5)

**OPEN 3:** `W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING`,
`W2_D_CANARY_PROJECTION_CONFLICTING_STANDING_MASKING`,
`W2_D_CLEAN_WINDOW_REJECTION_BLINDNESS`.

**CLOSED 2:** `W2_D_CANARY_GAP_PREMATURE_RECOVERY`,
`W2_STAGE6_RUNBOOK_INTERNAL_SECTION_CROSS_REFERENCE_DEFECTS`.

**TOTAL: 5.**

## §24. Non-ledger observations (reference, unchanged, exact 6)

1. Pretelemetry malformed-input validation blind spot.
2. Absent stale-version service/integration telemetry test, source-only.
3. DB commit before `SUCCESS` telemetry ⇒ durable transition possible
   without metric.
4. Admission/execution race.
5. No process-restart + disable/recovery test.
6. No automated prod stop-trigger → disable pipeline.

## §25. Ordered implementation sequence

Derived from dependency order (a step cannot be tested before what it
depends on exists), not copied blindly from the example categories:

1. **Migration** — `V008__provision_staff_identity_allowlist.sql` (schema,
   both tables, immutability trigger, conditional role grants). Nothing
   else can be built or tested without the schema existing.
2. **Domain model + repository interface** — `StaffAllowlistEntry`,
   `StaffAllowlistTransition`, `StaffAllowlistRepository` (interface only).
3. **Repository implementation** — `PostgresStaffAllowlistRepository`
   (CAS grant/revoke, mirrors `applyTransition`) + its exception type
   (`StaleStaffAllowlistVersionException`).
4. **Repository tests** — unit + IT, covering test-matrix rows A, B, C, D,
   E, F, K, L, M, N, P (§18) — proves the persistence layer is correct
   before anything else depends on it.
5. **Runtime adapter** — `PostgresStaffCohortPort` (implements
   `StaffCohortPort`, delegates to the repository, §9–§10).
6. **Adapter tests** — unit tests for O, I, G-adjacent boundary behavior.
7. **Delegated administration service** — `Stage6StaffAllowlistAdministrationService`
   (§7–§8), calling the repository, never Spring-wired.
8. **Architecture tests** — composition-absence proof (mirrors
   `Stage6NoProductionActivationTest`), self-enrollment-impossible proof
   (H, J, R in §18).
9. **Synthetic fixtures / bootstrap proof** — Q in §18: assert no real
   roster data exists.
10. **Local validation pass** — run the full new test suite plus the
    existing `Stage6*` test suite (`Stage6AccountCommandService`,
    `InMemoryStaffCohortPort` consumers) to confirm no regression.
11. **Governance boundary re-verification** — before submitting for audit,
    re-confirm every §21/§22 invariant still holds (no real entry, no Item
    4/EV/production advancement) by inspection of the diff itself.

Security-audit/outbox wiring (§13) is deliberately placed **inside** step
3 (the transition-table insert is part of the same CAS write), not as a
separate later step — because it is atomic with the mutation by design,
not an add-on. A schema-owned outbox+relay (the deferrable portion of §13)
is explicitly **not** in this sequence; it would only become relevant once
a real downstream delivery destination exists, which this local round does
not authorize.

## §26. Expected mutation budget

Estimated, not artificially minimized — actual counts may vary once real
engineering begins:

```
Migration files to add:              1   (V008__provision_staff_identity_allowlist.sql)
Main/production Java files to add:   7–9
  - StaffAllowlistEntry.java
  - StaffAllowlistTransition.java
  - StaffAllowlistRepository.java (interface)
  - PostgresStaffAllowlistRepository.java
  - StaleStaffAllowlistVersionException.java
  - PostgresStaffCohortPort.java
  - Stage6StaffAllowlistAdministrationService.java
  - (possible) a small config/properties holder if the schema needs its own DataSource routing detail — TBD at implementation time
Existing files to MODIFY:            0 (expected) — StaffCohortPort, StaffMembershipDecision, and Stage6AccountCommandService all accept their collaborators by constructor injection already; wiring a real adapter in tests does not require editing them
Test files to add:                   6–9
  - Repository unit/IT test(s)
  - Adapter unit test(s)
  - Administration-service IT test(s)
  - Architecture/composition-absence test(s)
  - Synthetic-bootstrap / no-real-roster test(s)
Configuration changes:               0–1 (local test datasource/schema registration, if the test harness needs explicit schema awareness beyond what Flyway already provides)
```

## §27. STOP conditions for the future implementation round

STOP and return to governance if, during implementation:

- canonical identity would need to change (anything other than JWT `sub`
  UUID becomes necessary);
- a real user identifier would be required for any test or fixture to
  pass;
- the Project Owner would need direct production writer rights to make
  progress;
- a new Project Owner governance decision unexpectedly becomes necessary
  (e.g. the schema-per-context isolation turns out to be architecturally
  infeasible for this data);
- existing architecture conflicts with "platform-owned" persistence (e.g.
  a canonical source is found that assigns this data to an existing
  bounded context after all);
- cross-domain/cross-schema DB access would be required (violates §M28);
- the allow-list would need `role` claim or `app_metadata` as an authority
  source (violates §2's fixed invariants);
- migration history would need to be rewritten (V001–V007 must never be
  edited);
- production authority of any kind would be implied or exercised;
- external evidence collection would be required to validate any part of
  the local implementation (it should not be — everything here is
  locally, synthetically testable, per the accepted preparation artifact's
  own `EV-B`/`EV-C` framing).

## §28. Implementation acceptance criteria

A future implementation must satisfy all of the following before
submission for independent audit:

```
[ ] canonical JWT sub UUID only — no email, role, or app_metadata authority
[ ] database-backed, platform-owned allow-list (staff_identity schema, not account_lifecycle)
[ ] delegated technical writer (Stage6StaffAllowlistAdministrationService, not a Project Owner personal path)
[ ] Project Owner not a direct DB writer anywhere in composition or credentials
[ ] StaffCohortPort remains unchanged and provider-neutral
[ ] fail-closed on every ambiguous/outage/malformed/duplicate case (never STAFF on uncertainty)
[ ] security audit (staff_allowlist_transition) kept distinct from observability (Stage6CanaryTelemetry)
[ ] mutation + audit row committed atomically (one local transaction)
[ ] no real users, no real cohort, no self-membership approval anywhere in code or fixtures
[ ] no external evidence collected or claimed
[ ] no production authority granted, implied, or exercised
[ ] all new tests green; no regression in existing Stage6*/AccountStanding* suites
[ ] migration is forward-only (V001–V007 untouched, V008 additive only)
[ ] no cross-domain/cross-schema DB access (§M28 respected)
```

## §29. Next safe action

The next safe action, if the Project Owner or an independent auditor
accepts this preparation, is a separately authorized **local
implementation round** that executes §25's sequence — still bounded by
every prohibition in §0 and §27, still synthetic-identity-only, still
producing zero real entries. This document does not itself authorize that
round; it only prepares it.
