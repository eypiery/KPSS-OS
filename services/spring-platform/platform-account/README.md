# `platform-account` — Account Lifecycle (Wave 2 W2-B)

The **first executable Spring business bounded context** (MIGRATION_ROADMAP §M12 / §M28).
A JAR module inside the modular monolith — **not** a separate Spring Boot application, **not**
a separate deployable, **not** a new runtime. `platform-app` `@Import`s
`AccountLifecycleModule`; a future extraction to its own deployable stays cheap.

Status: **candidate local `DEV_READY`.** NON-AUTHORITATIVE. `EXTERNAL_CERTIFIED` = NO.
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
2. Run the platform migrations (`V001 → V008`) with the migration credential. Each schema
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
