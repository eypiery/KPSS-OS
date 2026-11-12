# Spring Foundation Baseline (Wave 1 — M9.6)

Subordinate implementation document for `MIGRATION_ROADMAP.md` §M9.6 ("Spring
introduction strategy"). It records the **foundation baseline** the roadmap requires
*before the first Spring bounded context* and the **skeleton** that proves it locally.

> **Status: `DEV_READY` — PASS, CLOSED.** A runnable Spring modular-monolith skeleton with
> **no business context**. NON-AUTHORITATIVE — no Node owner changes, no traffic cutover,
> no production deployment, no `EXTERNAL_CERTIFIED` claim. `docs/architecture/*` (the
> CLOSED target architecture) is unchanged by this work.
>
> **Closure basis (local, current-branch, clean execution — not a provider/cloud claim):**
> `container-smoke.sh` full pass (build, non-root, image secret scan, `/health/live`,
> `/health/ready`, Account Lifecycle context health with no leak, graceful SIGTERM,
> production-shaped container with dedicated migration credential, production probe
> fence, migration/runtime network-boundedness against a stalling peer, JDBC
> `?socketTimeout=0` override rejected on both the migration and runtime URLs);
> `platform-foundation` 104/104, `platform-account` 109/109, `platform-app` 32 unit +
> `AuthProbeIT` 7/7 + `ObservabilityIT` 3/3 all green on a clean build. This closes local
> `DEV_READY` only — it is not, and must not be read as, `EXTERNAL_CERTIFIED` evidence.
>
> **Failure-boundary hardening** (targeted adversarial-audit remediation) is folded in —
> R1 worker completion-generation provenance, R2 enforceable relay/backbone finite bounds,
> R3 a real migration/runtime DB-privilege seam, R4 a strict non-production probe fence,
> R5 durable-storage error redaction, R6 idempotency reservation ownership + crash
> recovery. Forward-only `V002` migration; `V001` untouched.
>
> **Migration JDBC network boundedness** is folded in — explicit finite pgjdbc
> `connectTimeout` / `socketTimeout` on the dedicated migration pool AND the runtime pool
> (which backs verify-at-head), so a connect / auth / connection-init read against a silent
> TCP peer fails finitely instead of hanging (pgjdbc's own `socketTimeout` default is `0`).
> Those finite bounds are **authoritative**: a JDBC URL carrying `?connectTimeout=` /
> `?socketTimeout=` (which pgjdbc would otherwise honour first) is rejected as invalid
> configuration before any connection (`PostgresJdbcUrlSafety`). No schema change.

Code: `services/spring-platform/` (parent POM + `platform-foundation` + `platform-app`).

---

## 1. What M9.6 DOES NOT implement (hard fence)

No business context, entity, invariant or command is introduced:

> *Historical fence of the M9.6 baseline only.* The `NOT_STARTED` lines below describe what this foundation baseline
> itself did not implement. Account Lifecycle (Wave 2) and Exam Catalog / Curriculum Registry / Preparation (Wave 3)
> have since been implemented locally and non-authoritatively — current state: `WAVE2_CLOSURE.md`,
> `WAVE3_CLOSURE.md` (Wave 2 `DEV_READY — PASS, CLOSED (2026-11-11)`; Wave 3 `DEV_READY — PASS, CLOSED
> (2026-11-11)`, topic↔concept mapping carved out by `W3-OWN-1`; both local only — no authority has moved and
> neither is `EXTERNAL_CERTIFIED`).

- **Account Lifecycle** — `NOT_STARTED` (Wave 2).
- **Preparation, Exam Catalog, Curriculum Registry, Knowledge Engine, Question Bank,
  Learning, Planner, Assessment** — `NOT_STARTED`.
- No `AccountStanding`, no preparation / learning / catalog / question / attempt / plan
  entity, no domain business command.
- No authority transfer: no current Node owner changes, no writer moves, no BFF route
  migration, no Node retirement, no legacy fencing. Production authority is **UNCHANGED**.
- M9.5 workload identity: **Stage 1 only**. Stage 2 (mTLS / signed tokens), Stage 3
  (delegated user), Stage 4 (legacy path removal) are `NOT_STARTED`.

Machine-enforced by `SpringFoundationBoundaryTest` (ArchUnit) + `NoForbiddenSourceTokensTest`
(source scan).

---

## 2. Toolchain — exact versions

| Slot | Choice | Why |
|---|---|---|
| Language | **Java** | The neutral pipeline already emits one public Java type per generated file; a Java runtime avoids a second application language for the skeleton. No Kotlin application code. |
| JDK | **Eclipse Temurin 21.0.12.1 LTS** (stable, non-preview, non-EA) | Supported LTS; universally compatible with every current Spring Boot line. |
| Spring Boot | **3.5.16** (stable GA patch; not snapshot/milestone/RC) | The most mature, most-documented line for a skeleton whose job is to prove conventions. Wave 2 may re-evaluate the 4.x line when Account Lifecycle forces the conventions into production. |
| Build tool | **Maven** (exactly one; no Gradle) | Smallest reliable Windows + Docker + Spring setup; tiny wrapper. |
| Wrapper | **Maven Wrapper 3.3.4, `distributionType=only-script`** (`services/spring-platform/mvnw`, `mvnw.cmd`, `.mvn/wrapper/maven-wrapper.properties`) | No committed binary jar; contributors need only a JDK 21. |
| Migration | **Flyway** (`flyway-core` + `flyway-database-postgresql`, Spring-Boot-managed 11.7.2) wrapped by `PlatformMigrationRunner` | Smallest reliable migration runner; the wrapper adds the explicit startup gate + readiness wiring + expand→migrate→contract discipline. |
| JWKS | **`com.nimbusds:nimbus-jose-jwt` 10.4.1** (no Spring Security) | The foundation needs narrow deny-by-default primitives, not an RBAC framework. |
| Observability | **OpenTelemetry SDK** (`opentelemetry-sdk` + `-exporter-logging` + `-sdk-testing`, managed 1.49.0) | Hand-wired SDK; no javaagent, no collector, no paid exporter. |
| Tests | **JUnit 5** + **Testcontainers `postgresql`** (managed) + **ArchUnit 1.4.1** | Real PostgreSQL 17 engine — never H2. |
| Data access | **`spring-boot-starter-jdbc`** (`JdbcClient` + HikariCP). **No JPA / Hibernate on the classpath.** | Explicit SQL; auto-DDL generation is impossible by construction. |

The project builds reproducibly from the repository: `node scripts/spring.mjs build`.

---

## 3. Module layout & future context rule

The **smallest** structure that keeps future bounded-context isolation clear:

```
services/spring-platform/
  pom.xml                     parent (packaging=pom)
  mvnw / mvnw.cmd / .mvn/     committed wrapper
  Dockerfile                  immutable-container template (build context = repo root)
  platform-foundation/        JAR — technical primitives ONLY
    dev.kpssos.platform.foundation.{http,auth,authz,persistence,migration,outbox,worker,
                                    observability,logging,error,health,idempotency}
    src/main/resources/db/migration/V001__foundation_baseline.sql
    src/main/resources/db/migration/V002__hardening_failure_boundaries.sql
  platform-app/               JAR — the single executable Spring Boot application
    dev.kpssos.platform.app.PlatformApplication         (@SpringBootApplication, @Import(FoundationModule))
    dev.kpssos.platform.app.probe.AuthProbeController   (non-production, fenced — see §7)
    dev.kpssos.platform.app.probe.ProbeEnabledCondition
```

The committed migrations live in **`platform-foundation`** (one schema source of truth) so
a foundation integration test applies the exact production `V001` + `V002` rather than a
hand-written `CREATE TABLE` that can drift. `V001` is **byte-identical** to the M9.6
baseline (its Flyway checksum is preserved); `V002` is a **forward-only, additive,
idempotent** migration — new NULLABLE columns only, `ADD COLUMN IF NOT EXISTS`, no table
recreation, no data deletion.

- No nine Spring physical services. **One** modular-monolith landing zone (§M25 / §M28).
- No empty fake business modules; no context shells for optics.

**How a future bounded context is added** (documented here, enforced by ArchUnit when it
lands):

1. a new package `dev.kpssos.platform.<context>` with its own `@Configuration` module
   class `@Import`-ed by `PlatformApplication` (or extracted to its own deployable — the
   package layout leaves a cheap extraction path; no package-private tangle);
2. its **own logical schema** and **own DB role**, wired through
   `ContextBoundDataSource` (search-path-pinned, non-privileged role) — **never** the
   foundation `RuntimeDatabase`, **never** a shared admin `JdbcTemplate`;
3. **no grants on a sibling context's schema** — proven mechanically today by
   `DatabaseBoundaryIT` on real PostgreSQL 17;
4. cross-context interaction only through **published application contracts** (generated
   neutral types), never a direct table reference;
5. its **own** transactional outbox + relay and its **own** work queue, instantiated
   inside its boundary — there is no central platform business outbox / work DB.

**No shared business library.** `platform-foundation` may hold technical primitives (HTTP,
auth, authz, persistence plumbing, outbox, worker runtime, observability, error handling,
idempotency). It must never accrete domain entities, business invariants or shared domain
services.

---

## 4. Neutral contract integration (M9.1)

- Canonical source stays **JSON Schema Draft 2020-12** in `contracts/schema/`.
  `npm run contracts:check` remains the authoritative drift / orphan gate — **unchanged**.
- The generated Java output (`contracts/generated/java/dev/kpssos/contracts/generated/*.java`,
  DO NOT EDIT) is added to `platform-foundation` as an **extra source root** via
  `build-helper-maven-plugin:add-source`. Generated files are **not** modified, copied or
  forked.
- Spring compilation proves the generated Java models compile under the Spring toolchain.
- `NeutralEnvelopesTest` + `NeutralEnvelopes` exercise `EnrichedEventEnvelope` and
  `StudySessionCompletedV2Event` directly (round-trip + strict-guarantee checks) — the
  contract-test template.
- The generated **Kotlin** target remains valid and is still verified by
  `npm run contracts:check`; the executable skeleton does not consume Kotlin.
- **No contract churn.** No new neutral schema was added.

---

## 5. HTTP / API conventions

Equivalent *conventions* to `@kpss/service-core/http-server` — no Node runtime is imported.

| Concept | Spring implementation |
|---|---|
| `x-request-id` | `RequestLineageFilter` (ordered first): accept a canonical inbound id (`^[A-Za-z0-9_-]{1,64}$`), otherwise mint a UUID; echoed on the response; in SLF4J MDC + a thread-bound `RequestContext`. |
| `x-correlation-id` | Sanitised to a strict `LineageId` or falls back to the request id (the request is its own root); echoed on the response; propagated unchanged. |
| `x-causation-id` | Sanitised to a strict `LineageId` or dropped. Conceptually distinct from trace context. |
| `traceparent` / `tracestate` | W3C Trace Context extracted by OpenTelemetry in `HttpObservabilityFilter`; the Spring SERVER span joins the upstream trace. Not fabricated when OTel owns the active context. |
| JSON request/response | Jackson (Spring Boot default). |
| Structured error envelope | `ApiError` (`code` / `category` / `message` / `requestId` / `timestamp`) — shape-compatible with Node `ServiceError.toJSON()`. |
| Fail-closed auth | `AuthenticationFilter` never sets a principal for an absent / invalid credential; the deny-by-default guard denies. |
| Per-request completion | `http.request.completed` structured log (`route_template`, `http.method`, `status_class`, `duration_ms`, `outcome`, `correlation_id`) + a RED metric with bounded labels. |

Input is bounded and sanitised; no incompatible Spring-only wire semantics are invented.

---

## 6. Auth — Supabase JWKS + M9.5 Stage-1 workload

**Identity is not migrated.** Supabase Auth remains the identity provider. Spring never
queries `auth.users` and never carries a Supabase `service_role`.

### JWKS user verification (`JwksUserVerifier`, nimbus-jose-jwt)

- asymmetric signature validation against the JWKS (`ES256` / `RS256`);
- exact issuer match (when configured), audience contains `authenticated`, expiry with a
  bounded clock skew;
- a non-empty, **UUID-shaped** `sub` — the canonical user id (`UserPrincipal.userId`);
- fail-closed: any failure throws `UnauthenticatedException`, never a principal; the error
  text never echoes the token.

**Config is provider-neutral** (`kpss.platform.auth.jwks-uri` / `.issuer` / `.audience` /
`.clock-skew-seconds`) — no hosted Supabase project is hard-coded, no key is committed.
Absent JWKS config fails **readiness**, never liveness.

**Hermetic JWKS test** (`JwksTestFixture`, `JwksUserVerifierTest`, `AuthProbeIT`) — no
external auth call. Smoke matrix: valid signed JWT → user principal; bad signature →
reject; unknown kid → reject; missing `sub` → reject; non-UUID `sub` → reject; expired →
reject; wrong issuer / audience → reject; malformed → reject.

### M9.5 Stage-1 workload identity (`WorkloadAuthenticator`)

An **independent Spring/JVM equivalent** of `service-auth.ts` against the same contract —
not a literal port.

- `x-service-caller` + `x-service-auth` (the pair credential); constant-time comparison
  (SHA-256 digest + `MessageDigest.isEqual`); an unknown caller is compared against a
  fixed dummy then rejected — the error never distinguishes "unknown caller" from "wrong
  credential" and never contains a credential;
- strict Stage 1 **never** falls back to `Authorization: Bearer`;
- **strict registry mode**: `kpss.platform.workload.caller-registry-json` (a distinct
  per-callee slot, `KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON`) — when present, the universal
  legacy secret path is disabled; no universal secret fallback when a registry is
  configured.

Local Stage-1 test matrix (`WorkloadAuthenticatorTest`, `AuthProbeIT`): `caller-a→secret-a`,
`caller-b→secret-b`; correct pair succeeds; missing / unknown caller rejects; wrong secret
rejects; A-credential-as-B and B-as-A reject; strict registry + a legacy `Authorization:
Bearer <secret>` attempt rejects; a bare `x-service-auth` with no caller rejects. Synthetic
secrets only.

### Principal model (§SEC9)

`Principal` sealed interface: `UserPrincipal` (verified `sub` UUID), `ServicePrincipal`
(verified `callerId`), `SystemPrincipal`. **No credential value inside a principal. No
plain unverified `userId` becomes a principal.**

---

## 7. Authorization primitives (deny-by-default)

`Authorization` (`dev.kpssos.platform.foundation.authz`) — **not** business RBAC, no KE
roles, no account-standing checks, no capability sets:

- `requireAuthenticated()` — any principal, else 401;
- `requireUser()` — a verified `UserPrincipal`, else 401/403;
- `requireWorkload()` — a verified `ServicePrincipal` (M9.5 Stage 1), else 403;
- `requireResourceOwner(UUID claimedOwner)` / `requireResourceOwner(ResourceOwnerPolicy)`
  — the **narrow** primitive: `verified sub == resource owner user_id`, otherwise deny.
  The claimed owner id from the path/body is **compared** to the verified principal, never
  trusted on its own (§SEC16); denial does not distinguish "unknown resource" from "not
  yours";
- `deny()` — the generic terminal deny.

Exercised end to end by `AuthProbeController`. **Production fence (§M9.6 R4 —
M96-PROBE-PRODUCTION-FENCE):** the controller is instantiated **only** when
`kpss.platform.probe.auth-probe-enabled=true` (default `false`) **AND**
`kpss.platform.environment` is on a **strict allowlist** — `{local, test, dev,
development}` (`NonProductionEnvironments`). It is an allowlist, not a `!= "production"`
check: an unknown / misspelled / blank environment **fails closed**. The gate is a custom
Spring `Condition` (`ProbeEnabledCondition`); in `production` the controller class is not
even a bean and `/probe/*` is a plain `404`, indistinguishable from any route that does
not exist (`PlatformExceptionHandler` maps `NoResourceFoundException` → 404, never 500).
The production artifact discloses no probe surface and no auth policy.

---

## 8. DB access conventions (§M28)

- **`RuntimeDatabase`** is the single sanctioned request-path data-access point — a
  `JdbcClient` bound to the app's own runtime `DataSource`. There is deliberately no
  arbitrary-schema query helper, no shared admin `JdbcTemplate`, no way to reach a sibling
  schema.
- **`PostgresJdbcUrlSafety`** makes the foundation-owned finite `connectTimeout` /
  `socketTimeout` authoritative — both JDBC URLs (dedicated migration and runtime) are
  rejected at context creation, before any connection, if they carry those as query
  properties (pgjdbc would otherwise honour the URL value first). See §9.
- **`ContextBoundDataSource`** makes the *one authoritative datastore boundary per context*
  rule **executable**: connections authenticate as the context's own non-privileged role
  and pin `search_path` to the context's own schema via a connection-init statement.
- **`DatabaseBoundaryIT`** proves it on real PostgreSQL 17 with **synthetic** context-A /
  context-B schemas + roles (no fake business tables): A uses A, B uses B, A cannot
  `SELECT/INSERT/UPDATE/DELETE` B and vice versa; every role/schema is dropped afterward.
- **Runtime vs migration privilege is a real, wired seam** (§M9.6 R3 —
  M96-DB-PRIVILEGE-SEAM). `MigrationConfig` builds a **dedicated migration `DataSource`**
  from `KPSS_PLATFORM_MIGRATION_DB_URL` / `_USER` / `_PASSWORD` (a schema-owner role),
  wrapped in a `MigrationDataSource` value type so it never collides with the
  auto-configured runtime `DataSource` in the bean graph. `PlatformMigrationRunner` is its
  only consumer; `RuntimeDatabase` keeps **only** the plain runtime `DataSource`.
  - With **no** dedicated credential the runner falls back to the runtime `DataSource`
    **only** when the environment is non-production **or** `run-on-startup=false` (then
    readiness proves the schema is at head **read-only** via `verifyAtHead()`).
  - A **production**-shaped runtime with `run-on-startup=true` and no dedicated credential
    **fails closed at context creation** — it never silently runs DDL with the runtime
    role.
  - `MigrationPrivilegeIT` (real PostgreSQL 17, dedicated schema-owner + DML-only roles):
    dedicated owner migrates and the runtime role can then do DML but is refused
    `CREATE` / `ALTER` / `DROP`; a pre-migrated DB verifies at head with the runtime
    credential alone; an unapplied schema with a runtime-only credential fails closed
    (never throws, sanitized detail); the migration and runtime `current_user` are
    distinct; a blocked migration lock fails within a finite bound
    (`lockRetryCount` + `initSql` `SET lock_timeout` / `SET statement_timeout`, §M9.6 R3D);
    a repeat run no-ops; a failed migration keeps readiness down and a fail-closed startup
    aborts. `DatabaseBoundaryIT` continues to prove the per-context schema/role isolation.
  - Integration tests use a temporary privileged connection **solely** to provision
    disposable test roles/schemas.

---

## 9. Migration runner (§DP30)

`PlatformMigrationRunner` (Flyway underneath) — parity in discipline with `migrate.ts`:

- explicit startup path — `MigrationStartupRunner` (`ApplicationRunner`) calls
  `migrate()`; Spring Boot's own Flyway auto-run is **disabled** (`spring.flyway.enabled=false`),
  and `spring.sql.init.mode=never`;
- idempotent history (`flyway_schema_history`); a second run no-ops;
- ordered forward migrations (`V001__…`, `V002__…`);
- **fail closed** — a failure yields `MigrationOutcome.Status.FAILED`; `MigrationReadinessCheck`
  keeps `/health/ready` at 503; with `fail-closed` (default) `MigrationStartupRunner`
  additionally aborts startup;
- no silent destructive auto-DDL — Flyway `clean` is permanently disabled; Hibernate DDL
  generation is not on the classpath;
- when `run-on-startup=false`, `MigrationStartupRunner` **verifies** (read-only) the schema
  is at head instead of migrating (§M9.6 R3B); a fail-closed startup aborts if it is not;
- **expand → migrate → contract** documented (`MigrationPhase`).

### Layered finite timeouts on the migration path (§M9.6)

A blocked migration cannot hang startup forever — but each layer bounds a *different*
phase, and the layers do **not** substitute for one another:

| Layer | Bounds | Does **not** bound |
|---|---|---|
| Hikari `connectionTimeout` (5 s) | how long a caller waits to *acquire* a pooled connection from the pool | an in-progress physical socket read — it cannot interrupt one |
| pgjdbc `connectTimeout` (`kpss.platform.migration.connect-timeout`, 10 s) | the physical **TCP connection establishment** | any read — once the socket is connected, reads (including the auth/startup exchange) are governed by `socketTimeout` |
| pgjdbc `socketTimeout` (`kpss.platform.migration.socket-timeout`, 90 s) | **every individual socket read** — the authentication / startup / `runInitialQueries` reads that happen *before* Flyway runs any SQL, and every later read | nothing on the client side is left unbounded; must sit **above** `statement-timeout` (a long DDL statement is one long silent read) |
| Flyway `lockRetryCount` (15) + `initSql` `SET lock_timeout` (10 s) / `SET statement_timeout` (60 s) — §M9.6 R3D | the Flyway advisory-lock wait and every migration **statement**, once a PostgreSQL session exists | the TCP connect / auth / connection-init reads — no session exists yet |

pgjdbc's own default `socketTimeout` is `0` (infinite); without the explicit value a
migration connect / auth read against a silent TCP peer blocks forever. The same
`connectTimeout` / `socketTimeout` are configured on the **runtime** Hikari pool
(`spring.datasource.hikari.data-source-properties`, 10 s / 30 s) which backs the
`run-on-startup=false` verify-at-head fallback and the request path.

**The JDBC URL cannot override those bounds** (§M9.6 JDBC-URL timeout-precedence). pgjdbc
gives a value embedded in the URL query string (`...?socketTimeout=0`) higher effective
precedence than a programmatically-supplied driver property, so a hostile or mistaken URL
could silently restore `socketTimeout=0` while Hikari still reported the finite value.
`PostgresJdbcUrlSafety` therefore **fails closed**: the dedicated migration URL
(`MigrationConfig`, before the pool is built) and the runtime URL (a `BeanPostProcessor`
on the auto-configured `dataSource`, before its first use) may not carry `connectTimeout`
or `socketTimeout` as a query property — every other pgjdbc URL property (`sslmode`,
`ApplicationName`, `currentSchema`, …) is untouched. Rejection happens at context creation,
before any network I/O; the sanitized error names the property and the config key, never
the URL or credential. There is exactly one source of truth for these two timeouts: the
platform timeout configuration.

`MigrationRunnerIT` on real PostgreSQL 17: fresh migrate succeeds; second run no-ops;
history is queryable; a failed migration is visible, stops readiness and does **not**
destroy existing data; the sanitized failure detail never carries a JDBC URL or password.
`MigrationPrivilegeIT` (see §8) adds the dedicated-credential / runtime-privilege matrix.
`MigrationNetworkBoundsIT` (real network I/O): `migrate()` and `verifyAtHead()` against a
local TCP peer that **accepts but never speaks PostgreSQL** exit within a finite bound
(never the infinite auth-read block); a real-PostgreSQL-17 proxy that completes the
handshake then withholds the next server response is bounded by `socketTimeout`; a bare
pgjdbc connection proves `socketTimeout` alone terminates the auth read
(`SocketTimeoutException`); `MigrationConfig`'s dedicated pool and the runtime pool both
carry `connectTimeout` / `socketTimeout` > 0. `PostgresJdbcUrlSafetyTest` +
`JdbcUrlPrecedenceTest` cover the URL-precedence matrix: a URL `?socketTimeout=0` /
`?connectTimeout=0` (0, huge, duplicated, re-ordered, URL-encoded, mixed-case) is rejected
— on the dedicated path (`MigrationConfig`) and the runtime path (`ApplicationContextRunner`
on the auto-configured `dataSource`) — before any connection, while a harmless
`?ApplicationName=` / `?sslmode=` URL still starts cleanly, and the error names no URL or
credential. The container smoke points the migration and verify-at-head JDBC paths at an
accept-and-stall endpoint and asserts the container **exits** instead of hanging, then
gives each URL a `?socketTimeout=0` and asserts it **fails closed as invalid
configuration**.

**Committed migrations** `V001__foundation_baseline.sql` (+ the forward-only, additive
`V002__hardening_failure_boundaries.sql`) create **foundation tables only** —
`platform_outbox`, `platform_work_queue`, `platform_idempotency_key` — with **no business
rows, no Account table, no migration baseline of any learner data, no cross-context FK**.
`V002` adds NULLABLE provenance / reservation columns (§11, §15); it never edits `V001`.

---

## 10. Transactional outbox + relay (§M9.3 / §J16)

Reusable, generic. **No canonical Spring business producer exists**, so **no** `account.*`
/ `preparation.*` / `learning.*` / `planner.*` / `assessment.*` event and **no** speculative
event schema is added.

- **`OutboxStore`** — `append` in the ambient Spring transaction (same local tx as the
  state mutation); `claimBatch` = `WHERE processed_at IS NULL ORDER BY created_at, event_id
  FOR UPDATE SKIP LOCKED LIMIT n`; idempotent `markProcessed`; `markFailed` (attempt +1,
  stays retryable); observable `lag`; a **separate** `prune` the relay never calls
  (processed rows only, explicit cutoff + bound).
- **`EventBackbone`** — a narrow transport interface (§J30, product open).
  **`PostgresEventBackbone`** is a disposable local-PostgreSQL persistent adapter in its
  **own** database (`kpss_platform_backbone`) — transport infrastructure, **not** a
  bounded-context DB, **never** connected to Progress domain tables. Idempotent by
  `eventId` (`INSERT … ON CONFLICT DO NOTHING` + canonical-content comparison):
  byte-equivalent retry → `ALREADY_PRESENT`; a conflicting same-`eventId` redefinition →
  fail closed (`BackbonePublishConflictException`). It never rematerializes event identity.
- **`OutboxRelay`** — one bounded batch inside one source transaction: **publish before
  mark**, **at-least-once**, same `eventId` replayed verbatim, graceful `requestStop()`
  cuts the batch cleanly. **No exactly-once claim. No 2PC** (backbone publish and source
  mark are separate transactions on separate databases).
  - **Enforceable finite bounds** (§M9.6 R2 — M96-RELAY-BOUNDEDNESS-CONFLICT). The source
    transaction opens with transaction-local `SET LOCAL statement_timeout` /
    `lock_timeout` (`SqlSafety`, defaults 5000 ms / 2000 ms, clamped) **before** the
    claim, plus a finite Spring transaction timeout. `PostgresEventBackbone.publish()`
    runs in a **short backbone transaction** with its own `SET LOCAL` timeouts, a Spring
    tx timeout applied as a JDBC query timeout, and a driver `socketTimeout` on the
    backbone pool. It does **not** attempt to bound the low-level durable COMMIT — that
    stays DB-engine responsibility for `DEV_READY` (§M9.3 governance); no
    `synchronous_commit=off`.
  - **Timeout classification is by SQLSTATE** `57014` / `55P03` (or a typed
    `SQLTimeoutException` / `QueryTimeoutException`), **never** an English message. A
    relay-owned backbone timeout throws `BackbonePublishTimeoutException` → the relay
    records that row's failure then **cuts the batch** (N hung events cannot compound to
    ~N × timeout; the source tx commits its successful prefix and releases every remaining
    `FOR UPDATE SKIP LOCKED` lock). A fast transport error records the failure and
    continues. A **source**-side statement error / abort is NOT re-classified as a publish
    failure — it propagates and the whole source transaction rolls back.
  - **The backbone JDBC URL cannot override its own timeouts either** (§M9.6 event-backbone
    JDBC-URL timeout-precedence — the same class of defect as §9's migration/runtime URLs).
    `OutboxConfig.backboneDataSource(...)` runs `PostgresJdbcUrlSafety` against
    `kpss.platform.backbone.jdbc-url` **before** `HikariConfig`/`HikariDataSource` are
    built — the same primitive, not a second parser. A backbone URL carrying
    `?socketTimeout=0` / `?connectTimeout=0` (0, huge, duplicated, re-ordered) fails
    `PlatformConfigurationException` before any physical connection; the sanitized error
    never carries the URL/credential. The pool now also carries an explicit driver
    `connectTimeout` (`kpss.platform.outbox.backbone-connect-timeout`, default 5 s), not
    only `socketTimeout` — the backbone's boundedness no longer depends on pgjdbc's own
    connect-timeout default.
- **`RelayRunner`** — a continuous loop on a dedicated thread (the HTTP process never
  spins one up); bounded idle / failure sleeps; a batch cut on timeout backs off; `stop()`
  = graceful drain + DB-resource release.
- **Envelope** — the generated enriched event-envelope semantics (§C9 / M9.2). Every
  synthetic **foundation canary** (`platform.canary.recorded` — a test-only envelope with
  no schema in `contracts/schema/`, **not** a canonical domain event) carries a stable
  `eventId`, `contractVersion`, `occurredAt`, `producer`, aggregate identity,
  `correlationId` + `causationId` and W3C trace context when a span is present.

`OutboxRelayIT` (real PostgreSQL 17) proves: same-tx state + outbox commit together;
rollback on outbox failure discards the state mutation; two relay workers make disjoint
SKIP-LOCKED claims (no double publish); publish-before-mark; an ordinary publish failure
leaves a retryable row; a crash after publish before mark recovers as `ALREADY_PRESENT`;
a conflicting same-`eventId` content fails closed; lag is observable and pruning is
separate; `RelayRunner.stop()` drains and releases connections. **R2 boundedness (real
ACCESS EXCLUSIVE lock contention, never a mocked delay):** a blocked backbone publish
exits within ~one timeout and cuts the batch (not N × timeout), leaving the untouched rows
retryable and no orphan session; a blocked source claim rolls back within its bound and
releases its locks; a publish that succeeded but whose source mark timed out recovers as
`ALREADY_PRESENT` on the next pass; `requestStop()` cuts a hung batch promptly.

`BackboneJdbcUrlPrecedenceTest` (no Docker, a local `SilentTcpEndpoint`) covers the
backbone URL-precedence matrix the exact way `PostgresJdbcUrlSafetyTest` +
`JdbcUrlPrecedenceTest` cover migration/runtime: the exact attack and its duplicated /
re-ordered / both-timeouts variants are rejected by the ACTUAL
`OutboxConfig.backboneDataSource(...)` before any connection (the listener's accepted-
connection count stays `0`); a harmless `?ApplicationName=` / `?sslmode=` URL is
unaffected; the conditionally-enabled Spring context (`@ConditionalOnProperty` on
`kpss.platform.backbone.jdbc-url`) fails closed the same way and is simply absent when no
backbone URL is configured; the error names no URL, host, username or password.
`BackboneNetworkBoundsIT` (real network I/O / real PostgreSQL 17) proves no regression:
the actual pool carries the configured finite `connectTimeout` / `socketTimeout`; an
accept-and-stall peer and a real-PostgreSQL post-handshake read-stall proxy both still
fail within a finite client-side bound; a healthy backbone still publishes normally
through the production `OutboxConfig` wiring; and a hostile backbone URL fails **before**
the relay/backbone bean tree exists, so the source outbox row is never touched — no new
lock, no lingering session, the pending row count unchanged (§M9.6 R2 relay boundedness
fence extended to the backbone datasource itself).

---

## 11. Worker conventions (§M9.4 / §J3)

The **smallest** reusable worker runtime convention — **not** a second queue product, not
the full M9.4 Node durable-work platform.

- **`WorkQueue`** interface (capability boundary; product open). **`PostgresWorkQueue`** —
  short claim transaction (`FOR UPDATE SKIP LOCKED` + set lease + fresh `lease_token`,
  commit; also reclaims expired leases); a per-claim `lease_token` **CAS fence** (a stale
  worker's ACK / fail / renew is refused); bounded deterministic retry with a persisted
  `available_at`; explicit `DEAD_LETTER`; semantic enqueue dedupe (`workVersion` + JSONB
  payload → `WorkIdempotencyConflictException` on divergent intent).
  - **Completion generation provenance** (§M9.6 R1 — M96-WORKER-STALE-GENERATION-ACK).
    `complete()` writes `completed_by_token` / `completed_by_owner` (V002, IMMUTABLE) in
    the **same** statement that transitions the row to `COMPLETED`, before clearing the
    active lease fields. A duplicate ACK by the **same** generation → idempotent success
    (response-loss replay); a **different** token / owner, or a legacy `COMPLETED` row
    with NULL provenance that cannot be proven → **`WorkStateException`, fail closed**.
    Provenance is never fabricated.
- **`WorkerRunner`** — opens **no** DB transaction (handler runs OUTSIDE the claim tx —
  hard invariant); a synchronous **pre-handler lease preflight**; a lease heartbeat that
  cancels the handler's `CancellationToken` on a lost lease; **graceful drain**
  (`stop()` finishes the in-flight item, the rest lose their lease); an unknown work type
  takes the durable failure path — never dropped, never completed.
- **`CancellationToken`** — the Java-appropriate `AbortSignal` equivalent (cooperative,
  observable; not a forced kill, not a distributed rollback).
- **No central platform business work queue.** A future Spring context instantiates its
  own queue inside its boundary.

`WorkerConventionIT` (real PostgreSQL 17): lease acquired with a fencing token; handler
runs outside the claim tx (a separate connection can `SELECT … FOR UPDATE NOWAIT` the
leased row); graceful drain; a replayed item is handled idempotently; a stale lease token
is fenced on renew / complete / fail; exhausted attempts dead-letter and are queryable;
an unknown type never completes / disappears. **R1:** the same generation's repeated ACK
is idempotent; a stale generation whose lease was reclaimed by another worker is rejected
after the current holder completes; a same-owner different-token ACK is rejected; a legacy
`COMPLETED` row with NULL provenance fails closed; a successful completion stores the
correct generation. **R5:** a handler exception carrying secret markers
(`Bearer …`, a JWT, `x-service-auth: …`, `postgresql://user:password@…`, `password=…`) is
redacted at the durable boundary — `platform_work_queue.last_error` is clean.

---

## 12. OpenTelemetry (§O4)

Real OTel-SDK instrumentation. **No paid exporter, no external collector required.**

- W3C Trace Context propagation (`traceparent` + `tracestate`);
- §O5 resource attributes (`service.name` / `service.version` / `service.namespace` /
  `deployment.environment` / `deployment.role` / `kpss.runtime=spring` /
  `kpss.bounded_context`);
- HTTP server spans (`HttpObservabilityFilter`) — SERVER kind, W3C context extracted so
  the span **joins** an upstream trace; attributes: `http.request.method`, `url.path`,
  `http.route` (template), `http.response.status_code`, `server.address`;
- RED-compatible request measurement (`RedMetrics`) — a request counter + a duration
  histogram, labels **only** `http.method` / `route_template` / `status_class` / `outcome`
  (all bounded, §O11);
- trace context propagates into the foundation async operations (relay / worker) that run
  while a span is current;
- default exporters: `LoggingSpanExporter` / `LoggingMetricExporter` (collector-free);
  tests substitute `InMemorySpanExporter` / `InMemoryMetricReader`.

`ObservabilityIT`: a request with a known `traceparent` produces a SERVER span in the
expected trace lineage, exported to the in-memory sink, with route metadata present and
**no** user id / credential / payload in any span attribute or metric label.

---

## 13. Health (`/health/live` + `/health/ready`)

Parity with `@kpss/service-core/health`.

- **Liveness** = the application loop is alive. It does **not** fail because the DB or a
  JWKS endpoint is temporarily down (§DP27).
- **Readiness** aggregates `ReadinessCheck` beans: `database` (a `SELECT 1` probe),
  `migration` (schema verified at head), `auth_config` (JWKS URI + issuer present).
  Returns **503** when any prerequisite is unavailable. It never leaks a DB URL, a
  credential, JWKS internals or a stack trace.

`HealthIT` (happy path) + `HealthDependencyIT` (a dedicated container the test pauses /
unpauses): live stays 200 while ready follows the DB (200 → 503 on outage → 200 on
recovery).

---

## 14. Structured errors + logging

### Error taxonomy (`ErrorCategory`)

A closed set — the low-cardinality `error.category` dimension (§O6 / §O13). Compatible in
spirit and wire shape with Node `ServiceError` codes: `VALIDATION` (400 / `BAD_REQUEST`),
`UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409),
`IDEMPOTENCY_CONFLICT` (409), `UNAVAILABLE` (503), `INTERNAL` (500). `PlatformExceptionHandler`
(`@RestControllerAdvice`) maps each to `ApiError` with the request id echoed. **A Java
stack trace is never exposed; an `INTERNAL` error's detail is never client-facing**
(generic "Internal server error"). Correct auth denials / validation rejections are logged
at `WARN`, not as SLI errors (§O13).

`ErrorAndLoggingIT`: each category → correct status + safe JSON shape + request id + no
stack / package name; an internal error does not disclose the handler message.

### Log envelope (§O6)

`StructuredLogger` emits the canonical §O6 envelope — one JSON object per line — through an
SLF4J logger whose Logback pattern is exactly `%msg%n` (`logback-spring.xml`). It does
**not** invent a different schema. Fields when in scope: `timestamp` (RFC 3339 UTC),
`level`, `event` (stable name), `message`, `service.name` / `service.version` /
`deployment.environment` / `deployment.role`, `bounded_context`, `runtime`, `trace_id` /
`span_id` (when a span context exists), `request_id`, `correlation_id` / `causation_id`,
`operation`, `outcome`, `error.category` + `error.type`, `duration_ms`.

### Redaction (§O12)

`Redaction` — seeded from Node `redactSensitiveData`: a sensitive-key set + substring rule
+ value scrubbers (bearer, HTTP Basic, compact JWT, any `scheme://user:password@host` URL
credential, a PostgreSQL error `DETAIL (col)=(val)`, a broad `key: value` / `key=value`
secret fragment), depth cap. Never-list (default-deny): `Authorization` / bearer tokens,
compact JWTs, `x-service-auth` / pair credentials, DB connection-string passwords,
`password=` fragments, cookies, API keys, `service_role`.

**Durable-storage boundary redaction** (§M9.6 R5 — M96-WORK-ERROR-SECRET-LEAK /
M96-OUTBOX-ERROR-SECRET-LEAK). A raw exception message can carry a secret. The durable
write sites — `PostgresWorkQueue.fail(...)` → `platform_work_queue.last_error` and
`OutboxStore.markFailed(...)` → `platform_outbox.last_error` — **never trust** a
caller-supplied "safe" string: `SafeError.forStorage(...)` takes the exception class name +
first message line (never a stack), runs `Redaction.redactString(...)`, then bounds the
length (≤ 500, the column's `CHECK`). Defense in depth: the `WorkerRunner` / `OutboxRelay`
callers also sanitize, and the storage layer sanitizes again.

`RedactionTest` + `ErrorAndLoggingIT` (adversarial): a synthetic JWT, `Authorization`
header, `x-service-auth`, pair credential, `postgresql://user:password`, `password=` and a
payload marker do **not** appear in an emitted structured log line. `WorkerConventionIT` /
`OutboxRelayIT` prove the same for the durable `last_error` columns.

---

## 15. Idempotency-Key

`IdempotencyKey` (1..255 printable, no whitespace) + `RequestFingerprint` (operation +
canonicalised body) + `IdempotencyStore` port. **`PostgresIdempotencyStore`** on
`platform_idempotency_key` (`(idempotency_key, operation)` PK + `INSERT … ON CONFLICT DO
NOTHING`): same key + same fingerprint → the stored result is returned; same key + a
different fingerprint → **fail closed** (`IdempotencyConflictException`). **No promise of
global exactly-once.** No permanent platform-global business idempotency table is required
before a business context exists.

**Reservation ownership + crash recovery** (§M9.6 R6 — M96-IDEMPOTENCY-UNSAFE-COMPLETION).
`V002` adds `reservation_token` (UUID) + `reservation_expires_at` (TIMESTAMPTZ).
PostgreSQL `now()` is the **sole expiry authority** (never a worker wall clock).
- `begin()`: fresh → `NEW` (a fresh token); `COMPLETED` + same fingerprint → `REPLAY`;
  different fingerprint → conflict; `IN_PROGRESS` + same fingerprint + unexpired →
  `IN_PROGRESS`; `IN_PROGRESS` + same fingerprint + **expired** (or a legacy NULL-token
  row) → **atomic `RECLAIM`** — exactly one concurrent reclaimer wins a new token.
- `complete()` **requires** the caller's `reservationToken`: success only while
  `IN_PROGRESS` + token matches + unexpired. A response-loss duplicate by the **same**
  token with the **same** result → idempotent no-op; a stale / foreign / expired token, or
  the same token with a divergent result → **fail closed**. A crashed `IN_PROGRESS`
  reservation is never stuck — it becomes reclaimable after the finite TTL
  (`kpss.platform.idempotency.reservation-ttl`, minutes, clamped).

`IdempotencyStoreIT` (real PostgreSQL 17): concurrent same-key/same-fingerprint → exactly
one `NEW`; different fingerprint → conflict; owner completes then `REPLAY`; a non-owner /
expired token completion is rejected; an expired reservation is atomically reclaimed by
exactly one and the old owner is fenced; same-owner duplicate completion is idempotent;
same-token conflicting completion fails closed; a crash-abandoned / legacy-NULL reservation
becomes reclaimable; no permanent `IN_PROGRESS` leak.

---

## 16. Testing strategy

| Template | Where |
|---|---|
| **Unit** (no Spring container, deterministic, technical value objects) | `FoundationUnitTemplateTest`, `RequestIdsTest`, `RedactionTest`, `ServiceCredentialRegistryTest`, `WorkloadAuthenticatorTest`, `JwksUserVerifierTest`, `ProbeEnabledConditionTest`, `PostgresJdbcUrlSafetyTest`, `JdbcUrlPrecedenceTest` |
| **Contract** (generated neutral model + strict-guarantee + N/N+1 readiness) | `NeutralEnvelopesTest` |
| **Real PostgreSQL 17 integration** (Testcontainers, singleton container, disposable per-test databases/schemas/roles) | every `*IT` — `MigrationRunnerIT`, `MigrationPrivilegeIT`, `MigrationNetworkBoundsIT`, `RuntimeDataSourceNetworkBoundsIT`, `DatabaseBoundaryIT`, `OutboxRelayIT`, `WorkerConventionIT`, `IdempotencyStoreIT`, `HealthIT`, `HealthDependencyIT`, `AuthProbeIT`, `ProbeFenceIT`, `ErrorAndLoggingIT`, `ObservabilityIT` |
| **Architecture boundary** | `SpringFoundationBoundaryTest` (ArchUnit) + `NoForbiddenSourceTokensTest` |

Integration tests apply the **real committed `V001` + `V002`** via a shared `PlatformSchema`
helper (Flyway on `classpath:db/migration`); `BlockingSession` holds a real `ACCESS
EXCLUSIVE` lock so boundedness tests exercise genuine PostgreSQL lock contention.

**H2 is never used as the decisive PostgreSQL proof.** Surefire runs `*Test` (no Docker);
Failsafe runs `*IT` (Docker). Testcontainers / Ryuk clean up after the JVM exits.

---

## 17. Deployment template (§DP43)

`services/spring-platform/Dockerfile` — production-shaped immutable OCI artifact:

- multi-stage (build with the Maven Wrapper → JRE-only runtime);
- build once / run an immutable artifact (`chmod 0444` on the jar; no source mutation at
  startup);
- **non-root** runtime user (`kpss`);
- configuration via environment only; **no secret baked into the image**;
- `HEALTHCHECK` hits `/health/live` (container-probe friendly);
- `tini` as PID 1 forwards **SIGTERM**; Spring's graceful shutdown
  (`server.shutdown=graceful`) drains in-flight requests;
- bounded JVM configuration documented (`JAVA_OPTS` — `MaxRAMPercentage`,
  `ExitOnOutOfMemoryError`), overridable via env.

`scripts/container-smoke.sh` (→ `node scripts/spring.mjs container`) builds the image,
runs it against a disposable local PostgreSQL, checks `/health/live` + `/health/ready`,
verifies a graceful SIGTERM exit within the grace period, and asserts the jar carries no
service-role / private-key marker. It then runs a **production-shaped** container
(`KPSS_PLATFORM_ENV=production`, a dedicated migration credential, and
`KPSS_PLATFORM_PROBE_ENABLED=true`): readiness must be green (dedicated-credential
migration path, §M9.6 R3) and `/probe/*` must be `404` (the fence holds, §M9.6 R4).
It points the migration JDBC path (dedicated, `run-on-startup=true`) and then the
verify-at-head JDBC path (runtime, `run-on-startup=false`) at an accept-and-stall TCP
endpoint and asserts the container **exits** within a finite bound instead of hanging on an
unbounded pgjdbc socket read (§M9.6 migration network boundedness). Finally it gives the
dedicated migration URL and then the runtime URL a `?socketTimeout=0` query property and
asserts the container **fails closed as invalid configuration** — the log names the
reserved property — before any connection (§M9.6 JDBC-URL timeout-precedence). **Not
deployed externally.**

---

## 18. Root build integration

`node scripts/spring.mjs <check|test|build|container>` (also `npm run spring:check` /
`spring:test` / `spring:build` / `spring:container:smoke`). It delegates to the committed
Maven Wrapper. It is an explicit **platform/foundation validation entrypoint** — it is
deliberately **not** wired into the Next.js `npm run build`.

---

## 19. Canonical-conflict check

No contradiction with the CLOSED target architecture was found while implementing M9.6. If
one is discovered later, stop with `M9_6_CANONICAL_CONFLICT` and do not edit
`docs/architecture/*` to match code.
