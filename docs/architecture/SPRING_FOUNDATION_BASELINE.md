# Spring Foundation Baseline (Wave 1 — M9.6)

Subordinate implementation document for `MIGRATION_ROADMAP.md` §M9.6 ("Spring
introduction strategy"). It records the **foundation baseline** the roadmap requires
*before the first Spring bounded context* and the **skeleton** that proves it locally.

> **Status: candidate `DEV_READY`.** A runnable Spring modular-monolith skeleton with
> **no business context**. NON-AUTHORITATIVE — no Node owner changes, no traffic cutover,
> no production deployment, no `EXTERNAL_CERTIFIED` claim. `docs/architecture/*` (the
> CLOSED target architecture) is unchanged by this work.

Code: `services/spring-platform/` (parent POM + `platform-foundation` + `platform-app`).

---

## 1. What M9.6 DOES NOT implement (hard fence)

No business context, entity, invariant or command is introduced:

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
  platform-app/               JAR — the single executable Spring Boot application
    dev.kpssos.platform.app.PlatformApplication         (@SpringBootApplication, @Import(FoundationModule))
    dev.kpssos.platform.app.probe.AuthProbeController   (test/local profile ONLY)
    src/main/resources/db/migration/V001__foundation_baseline.sql
```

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

Exercised end to end by `AuthProbeController` (test/local profile ONLY,
`kpss.platform.probe.auth-probe-enabled=true`, default `false`). The production artifact
has no probe surface and discloses no auth policy.

---

## 8. DB access conventions (§M28)

- **`RuntimeDatabase`** is the single sanctioned request-path data-access point — a
  `JdbcClient` bound to the app's own runtime `DataSource`. There is deliberately no
  arbitrary-schema query helper, no shared admin `JdbcTemplate`, no way to reach a sibling
  schema.
- **`ContextBoundDataSource`** makes the *one authoritative datastore boundary per context*
  rule **executable**: connections authenticate as the context's own non-privileged role
  and pin `search_path` to the context's own schema via a connection-init statement.
- **`DatabaseBoundaryIT`** proves it on real PostgreSQL 17 with **synthetic** context-A /
  context-B schemas + roles (no fake business tables): A uses A, B uses B, A cannot
  `SELECT/INSERT/UPDATE/DELETE` B and vice versa; every role/schema is dropped afterward.
- **Runtime vs migration privilege is separated** — `PlatformMigrationRunner` is the only
  code path that issues DDL; a real deployment points it (a migration profile / a distinct
  `spring.datasource` binding) at a schema-owner role while request-path code uses a plain
  role. `DatabaseBoundaryIT` proves a runtime role is refused `CREATE` / `ALTER`.
  Integration tests use a temporary privileged connection **solely** to provision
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
- **expand → migrate → contract** documented (`MigrationPhase`).

`MigrationRunnerIT` on real PostgreSQL 17: fresh migrate succeeds; second run no-ops;
history is queryable; a failed migration is visible, stops readiness and does **not**
destroy existing data; the sanitized failure detail never carries a JDBC URL or password.

**Committed application migration** `V001__foundation_baseline.sql` creates **foundation
tables only** — `platform_outbox`, `platform_work_queue`, `platform_idempotency_key` —
with **no business rows, no Account table, no migration baseline of any learner data, no
cross-context FK**.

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
- **`RelayRunner`** — a continuous loop on a dedicated thread (the HTTP process never
  spins one up); bounded idle / failure sleeps; `stop()` = graceful drain + DB-resource
  release.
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
separate; `RelayRunner.stop()` drains and releases connections.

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
an unknown type never completes / disappears.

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
+ value scrubbers (bearer, compact JWT, Postgres URL credential, `password=`), depth cap.
Never-list (default-deny): `Authorization` / bearer tokens, compact JWTs, `x-service-auth`
/ pair credentials, DB connection-string passwords, `password=` fragments, cookies, API
keys, `service_role`.

`RedactionTest` + `ErrorAndLoggingIT` (adversarial): a synthetic JWT, `Authorization`
header, `x-service-auth`, pair credential, `postgresql://user:password`, `password=` and a
payload marker do **not** appear in an emitted structured log line.

---

## 15. Idempotency-Key

`IdempotencyKey` (1..255 printable, no whitespace) + `RequestFingerprint` (operation +
canonicalised body) + `IdempotencyStore` port. **`PostgresIdempotencyStore`** on
`platform_idempotency_key` (`(idempotency_key, operation)` PK + `INSERT … ON CONFLICT DO
NOTHING`): same key + same fingerprint → the stored result is returned; same key + a
different fingerprint → **fail closed** (`IdempotencyConflictException`). **No promise of
global exactly-once.** No permanent platform-global business idempotency table is required
before a business context exists.

`IdempotencyStoreIT` (real PostgreSQL 17): concurrent same-key/same-fingerprint requests
resolve to **one** logical record (exactly one `NEW`); same key / different fingerprint →
conflict.

---

## 16. Testing strategy

| Template | Where |
|---|---|
| **Unit** (no Spring container, deterministic, technical value objects) | `FoundationUnitTemplateTest`, `RequestIdsTest`, `RedactionTest`, `ServiceCredentialRegistryTest`, `WorkloadAuthenticatorTest`, `JwksUserVerifierTest` |
| **Contract** (generated neutral model + strict-guarantee + N/N+1 readiness) | `NeutralEnvelopesTest` |
| **Real PostgreSQL 17 integration** (Testcontainers, singleton container, disposable per-test databases/schemas/roles) | every `*IT` — `MigrationRunnerIT`, `DatabaseBoundaryIT`, `OutboxRelayIT`, `WorkerConventionIT`, `IdempotencyStoreIT`, `HealthIT`, `HealthDependencyIT`, `AuthProbeIT`, `ErrorAndLoggingIT`, `ObservabilityIT` |
| **Architecture boundary** | `SpringFoundationBoundaryTest` (ArchUnit) + `NoForbiddenSourceTokensTest` |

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
`SUPABASE_SERVICE_ROLE` / private-key marker. **Not deployed externally.**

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
