# `platform-account` — Account Lifecycle (Wave 2 W2-B)

The **first executable Spring business bounded context** (MIGRATION_ROADMAP §M12 / §M28).
A JAR module inside the modular monolith — **not** a separate Spring Boot application, **not**
a separate deployable, **not** a new runtime. `platform-app` `@Import`s
`AccountLifecycleModule`; a future extraction to its own deployable stays cheap.

Status: **local `DEV_READY(2)` — PASS, CLOSED (2026-11-11, docs/architecture/WAVE2_CLOSURE.md).** NON-AUTHORITATIVE. `EXTERNAL_CERTIFIED` = NO.
Account Lifecycle M8 state stays `LEGACY_AUTHORITY`, `targetProvisioned` = `false`. No
production authority moved; no traffic cut; the canonical Stage-2 "deployed non-prod" gate
is a `DEFERRED_EXTERNAL_GATE`.

## What W2-B provisions

- **Module + package** — `dev.kpssos.platform.account`, gated on
  `kpss.platform.account.datasource.jdbc-url` (relaxed-bound from
  `KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL`); absent ⇒ a foundation-only process, no bean,
  no readiness check.
- **Own logical schema** `account_lifecycle` (M28 does not lock a name) — provisioned by the
  forward-only `V003__provision_account_lifecycle.sql` (V001/V002 untouched), run by the
  **migration** credential. Same physical cluster, isolated schema + role.
- **AccountStanding persistence baseline** — `account_lifecycle.account_standing`
  (`user_id` = Supabase Auth `sub`, a plain UUID with **no** FK / cascade; `standing` ∈
  `active | suspended | pending_deletion | terminated`; `status_version BIGINT ≥ 0`).
- **Single status-version clock** — `status_version` is the §C9 `aggregate_version` /
  §C10 `stream_sequence` / §FTA41 "status version". It is the durable source for the
  `aggregateVersion` field of `account.status.changed` events. There is **no** competing
  counter.
- **Immutable audited transitions** — `account_lifecycle.account_standing_transition`,
  append-only: the runtime role has `SELECT` only (V004 hardened this beyond V003's original
  `SELECT` + `INSERT`; all writes now go through the two `SECURITY DEFINER` primitives below),
  and a `BEFORE UPDATE OR DELETE` trigger rejects history rewrites even from a privileged path.
- **DB-enforced mutation boundary (V004)** — the runtime role has **no raw DML** at all on
  `account_standing` / `account_standing_transition`; only `SELECT` on both tables plus
  `EXECUTE` on two `SECURITY DEFINER` primitives, `bootstrap_active_standing` /
  `apply_standing_transition`, each atomically inseparable from its own immutable audit row.
- **Local staff allow-list — empty mechanism, non-authoritative (V008)** —
  `account_lifecycle.staff_allowlist_entry` (`user_id` = canonical `sub` UUID, no FK;
  `standing` ∈ `active | revoked`; CAS `status_version`), its append-only domain-history table
  `account_lifecycle.staff_allowlist_transition` (domain history only — **not** the Security
  Audit source of truth), and a context-owned transactional outbox
  `account_lifecycle.outbox` that every successful grant/revoke atomically appends to in the
  SAME call (the durable Security Audit intent; a relay to a central sink is deferred, not
  recording). Same schema, same runtime role as `account_standing` — no new schema, no new
  role. The runtime role again has **no raw DML**: only `SELECT` on the three new objects plus
  `EXECUTE` on `grant_staff_allowlist_standing` / `revoke_staff_allowlist_standing`. This
  mechanism is `NOT_PERFORMED` in production: no real staff entry, no real roster, no
  production wiring — proved by `AccountLifecycleArchTest` (no Spring stereotype, no
  `AccountLifecycleModule` dependency) and `Stage6NoProductionActivationTest`.
- **Runtime / migration privilege seam** — the context connects through a
  `ContextBoundDataSource`: its **own non-privileged role**, `search_path` pinned to
  `account_lifecycle`, finite pgjdbc `connectTimeout` / `socketTimeout`, and a URL that may
  not override those. It can do only its DML; it cannot `CREATE` / `ALTER` / `DROP`, cannot
  touch `flyway_schema_history`, and holds no grant on `public` or a sibling schema.
- **Health** — an `account_lifecycle` `ReadinessCheck` wired into the existing
  `/health/ready`; `/health/live` never follows the account DB.
- **OpenTelemetry** — the persistence probe records `account_lifecycle.persistence.probe`
  through the foundation OTel SDK, labelled only by a bounded `outcome` ∈ `{ok, unreachable}`
  — never a `user_id` / UUID / `status_version`.

## W4-G — the materialization-eligibility owner seam

A **read-only** answer to one question — *may this learner currently be materialized into a derived / read-model
store?* — so a future backfill / snapshot attach / rebuild can honour the no-resurrection invariant
(`MIGRATION_ROADMAP` §M40.1 / §M32, risk R14) without reading this database and without inferring deletion from any other
source. Contract: `account.getMaterializationEligibility` v1
(`contracts/schema/queries/account.get-materialization-eligibility.v1.json`).

- **Authority.** Only this context: the learner's persisted `AccountStanding` via `findByUserId`, classified by ONE explicit
  policy (`MaterializationEligibilityPolicy`). Never derived from Read API / Progress / Preparation, an event, a local
  fence, Supabase Auth state, the absence of data, or a string heuristic.
- **Classification.** `active` and `suspended` → eligible (a suspension restricts what the account may *do*; it deletes
  nothing). `pending_deletion` and `terminated` → not eligible. Any standing the table does not name fails closed — there is
  no default-eligible branch, no ordinal and no name-shape rule — and a test asserts the table names every constant of the
  generated enum, so a new state cannot be added without an explicit decision.
- **Three outcomes.** `{userId, eligible: true}` · `MATERIALIZATION_NOT_ELIGIBLE` (CONFLICT; one code for both deletion
  states, so the caller cannot learn which) · `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (NOT_FOUND; the owner holds no
  standing — never treated as `active`, never created, never repaired). Nothing about the standing, its version, timestamps
  or the learner's profile is ever returned.
- **Transport** lives in `platform-app`, not here (this module still has no controller):
  `GET /v1/internal/account-lifecycle/materialization-eligibility?userId=<uuid>`, present only where
  `kpss.platform.account.datasource.jdbc-url` is wired. Stage-1 workload authentication, then an explicit caller allowlist of
  exactly `read-api` (the Stage-0 universal-secret principal and every other workload are refused, with one identical
  `403`), decided on the authenticated principal — never a raw header — and **before** the standing is read. The credential
  is the existing Spring platform pair credential; no new secret exists.
- **Stage reality.** Account Lifecycle is pre-cutover (§M12.4 Stage 7) and its existing-user initialization may not have
  covered every learner, so *not established* is an honest, expected answer for a learner this context has not yet
  initialized. This seam is the correct place to ask; it does **not** claim complete historical coverage.
- **Not here:** no migration or SQL, no `account.*` event producer, and no bootstrap logic (the Read API consumer exists in `services/read-api` as slice W4-H).

## Wave 2 DEV_READY gap closure (V013, local only)

All four are LOCAL, composition-absent capabilities (no bean, no route, no scheduler — pinned by
`AccountLifecycleGapClosureArchTest`). Account Lifecycle stays `LEGACY_AUTHORITY`.

- **S1 — `account.status.changed` producer.** `V013` replaces the body of `apply_standing_transition` (same signature
  and result): the same call now also appends one `account_lifecycle.outbox` row with the strict M9.2 envelope
  (`aggregateVersion` = the new `status_version`, `payload.change` ∈ suspended / reactivated / deletion_requested /
  terminated). A rolled-back transition leaves no row. `events.AccountEventOutboxStore` adapts the context outbox to
  the UNCHANGED Wave-1 `OutboxRelay` through three `SECURITY DEFINER` relay primitives that only ever see `account.*`
  rows (the V008 staff allow-list audit intent is never claimed). A strict inbound correlation id is handed over as the
  transaction-local setting `kpss.account_correlation_id`; otherwise the event is a root (`correlationId = eventId`).
- **S2 — `RequestAccountDeletion`, narrow rule only.** `request_account_deletion` performs only
  `active -> pending_deletion` (SQLSTATE `AS003` and no write for every other standing) and records
  `account.status.changed (deletion_requested)` + `account.deletion_requested` with one shared correlation id (since V014
  `account.deletion_requested` also carries `aggregateVersion` = the version its request transition wrote).
  `deletion.RequestAccountDeletionService` authorizes only the account's own `UserPrincipal`; a repeat is an idempotent
  no-op. (Superseded in scope by V014 below: the wider matrix is now decided and encoded.)
- **W2-OWN-1 — the standing transition matrix (V014, decided 2026-11-11 by delegated owner authority).** The ONLY
  permitted transitions are `active ⇄ suspended` (generic `apply_standing_transition`, now restricted to exactly these
  two edges), `active | suspended → pending_deletion` (`request_account_deletion`, refused under `global_lock`),
  `pending_deletion → <the standing before the request>` inside the grace window (`cancel_account_deletion`, the account
  owner, its own audited transition + `account.status.changed` + `account.deletion_cancelled` v1), and
  `pending_deletion → terminated` (`terminate_expired_account_deletion` by the system after the grace window, or
  `terminate_account_by_staff` by an active staff allow-list principal that is not the target and whose OWN account is
  `active` and not under `global_lock`; no own standing row fails closed, `AS009`). `terminated` is final.
  The matrix is enforced inside the one audited CAS core (`transition_standing_audited`, SQLSTATE `AS003`). Deletion
  request, cancellation and termination rows record the audited actor (`user:` / `staff:` / `system`); `active ⇄
  suspended` rows written by the generic `apply_standing_transition` (and by V013's internal
  `transition_standing_with_event`) carry a NULL actor, because that caller is authorized outside the database.
  `AccountStandingTransitionMatrix` is the Java mirror.
  Services: `deletion.CancelAccountDeletionService`, `deletion.TerminateAccountService` (composition-absent).
- **W2-OWN-5 — the deletion grace window (V015, decided 2026-11-11 by delegated owner authority).** 30 days by default,
  configurable through `kpss.platform.account.deletion.grace-period-days` (env `KPSS_PLATFORM_ACCOUNT_DELETION_GRACE_PERIOD_DAYS`),
  an integer in 1..365; anything else fails the binding and aborts startup (`AccountDeletionGracePeriod`, exposed as a bean
  by `AccountLifecycleModule`). System termination of a `pending_deletion` account happens only after the window has
  expired, and the owner's cancellation is accepted only inside it, both measured in the database from the immutable audit
  row of the accepted request. V015 replaced the V014 row-reading primitives with
  `cancel_account_deletion(uuid, bigint, text, integer)` and `terminate_expired_account_deletion(uuid, bigint, text, integer)`,
  which re-check the bound (`AS007`, nothing written), and dropped the never-seeded `account_deletion_policy` table and its
  `deletion_grace_period()` helper, so the validated property is the only source of the window. Staff termination does not
  depend on it. No sweep scheduler is wired (composition-absent).
- **W2-OWN-2 — platform-global restrictions (V014, decided 2026-11-11 by delegated owner authority).** Exactly
  `global_lock` and `step_up_required`, orthogonal to standing, stored in `account_restriction` with the immutable
  `account_restriction_transition` audit (actor + reason), versioned on the SAME per-account `status_version` clock,
  changed only by `change_account_restriction` (active staff principal whose own account is `active` and unlocked, never
  on its own account, re-checked in the
  database) which emits `account.restrictions.changed` v1 in the same call. `restriction.ChangeAccountRestrictionService`
  is the command; `AllowlistAccountStaffAuthority` mirrors the staff rule in Java; `global_lock` also refuses the deletion
  request / cancellation even where the answer would be an idempotent no-op. `restriction.AccountRestrictionPolicy` is the
  pure meaning of the vocabulary for the request edge
  (which owns re-authentication freshness). Composition-absent.
- **S3 — lazy initialization.** `lazy.LazyAccountStandingInitializer` + the provider-neutral `IdentityConfirmationPort`
  (CONFIRMED / UNCONFIRMED / INDETERMINATE). Only a confirmed unknown `sub` gets `bootstrap_active_standing`; anything
  else is denied with no write. No provider adapter exists in `src/main` (EXTERNAL).
- **S4 — continuous reconciliation runner.** `init.AccountReconciliationRunner`, disabled by default, one bounded pass
  per call, bounded gap-count telemetry + one divergence signal per diverged pass; it never repairs. Alert thresholds
  are an owner decision.
- **S5 — Low-finding mechanisms.** The registration receipt stores `payload_digest`; the digest-bound
  `consume_account_registration(text, uuid, uuid, text, text)` refuses a conflicting replay (`AD006`) and the V006
  4-arg call refuses a replay with a different user id. The accepted containment action is unchanged: revoking the
  V006 4-arg overload stops BOTH paths (the digest-bound overload refuses a session without EXECUTE on it);
  `RegistrationShadowRuntimeGuard` requires EXECUTE on both. The test-only canary projection rejects the same version with a
  different standing (fails closed), and `DrainSummary.isCleanWindow(minVolume)` counts rejections and observed volume
  (the minimum volume itself is Policy Decision Register item 4).

Privileges: the SAME owner reconcilers converge everything (`reconcile_runtime_privileges()` and
`reconcile_shadow_privileges()` were replaced with extended bodies); the backfill role and PUBLIC gain nothing. Tests:
`AccountStatusEventProducerIT`, `CanaryProjectionFromRealCommandsIT`, `RequestAccountDeletionIT`,
`RequestAccountDeletionServiceTest`, `LazyAccountStandingInitializerTest`, `LazyInitializationRaceIT`,
`AccountReconciliationRunnerIT`, `RegistrationReceiptPayloadBindingIT`, `V013PrivilegeMatrixIT`.

## What W2-B does NOT do

No account command authority (no HTTP controller), no authoritative `account.*` event
producer, no Supabase Auth enumeration / backfill, no `account.registered` consumer, no
writer switch, no cutover, no state-machine matrix. The persistence port is narrow —
`findByUserId`, a fail-closed `bootstrapActive` (`ON CONFLICT DO NOTHING` — a
`pending_deletion` / `terminated` row is never resurrected as `active`), and a technical
CAS `applyTransition` used only to prove version + audit atomicity. No generic
`save` / `upsert active` / `delete`.

## Infra provisioning (out of band)

1. Provision the login role `kpss_account_lifecycle_app` (or set
   `KPSS_PLATFORM_ACCOUNT_DATASOURCE_USERNAME` to your chosen name).
2. Run the platform migrations (`V001 → V013`) with the migration credential. Each schema
   migration's conditional `GRANT` / reconciler block (`V003`/`V004`/`V008`) wires the role
   automatically when it exists; if the role is created **after** migrating, run
   `SELECT account_lifecycle.reconcile_runtime_privileges()` and
   `SELECT account_lifecycle.reconcile_staff_allowlist_privileges()` once as the schema owner
   (the `AccountLifecycleRuntimePrivilegeGuard` startup check does this automatically, best
   effort, and fails closed if either is still not usable or is over-broad).
3. Point the context at its role:
   `KPSS_PLATFORM_ACCOUNT_DATASOURCE_JDBC_URL` / `_USERNAME` / `_PASSWORD`
   (optional: `_SCHEMA`, `_MAX_POOL_SIZE`, `_CONNECT_TIMEOUT_SECONDS`,
   `_SOCKET_TIMEOUT_SECONDS`).

## Tests

Real PostgreSQL 17 (Testcontainers): `AccountLifecycleSchemaIT`,
`AccountLifecyclePrivilegeIT`, `AccountStandingRepositoryIT`, `AccountLifecycleArchTest`,
`AccountLifecycleRuntimePrivilegeGuardIT`, plus `AccountLifecycleAppIT` (full app, in
`platform-app`) and the container smoke's account section. The local staff allow-list adds
`StaffAllowlistRepositoryIT` (grant/revoke, CAS, and — mandatory — atomic entry + transition +
outbox commit, including outbox-failure-rolls-back-the-mutation fault injection) and, under
`stage6/`, `PostgresStaffCohortPortIT`.

W4-G adds `MaterializationEligibilityPolicyTest`, `MaterializationEligibilityQueryTest`,
`MaterializationEligibilityContractTest` (golden vectors shared with the TypeScript suite),
`MaterializationEligibilityArchTest` and `MaterializationEligibilityQueryIT` (real PostgreSQL 17, through the
runtime role); the transport is covered in `platform-app` by `MaterializationEligibilityTransportTest`,
`MaterializationEligibilityTransportIT`, `MaterializationEligibilityRouteAbsentIT` and the
`AccountMaterializationTransport*` fences.
