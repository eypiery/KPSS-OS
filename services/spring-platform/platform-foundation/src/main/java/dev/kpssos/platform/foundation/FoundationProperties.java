package dev.kpssos.platform.foundation;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Runtime-neutral foundation configuration ({@code kpss.platform.*}).
 *
 * <p>Provider-neutral by design: no hosted Supabase project is hard-coded, no secret is
 * committed. Every value is supplied by the environment (§DP34). Absent-but-required
 * values fail readiness, never liveness.
 */
@ConfigurationProperties(prefix = "kpss.platform")
public record FoundationProperties(
    @DefaultValue("kpss-spring-platform") String serviceName,
    @DefaultValue("0.1.0") String serviceVersion,
    @DefaultValue("local") String environment,
    @DefaultValue("api") String deploymentRole,
    @DefaultValue("platform") String boundedContext,
    Auth auth,
    Workload workload,
    Migration migration,
    Outbox outbox,
    Backbone backbone,
    Worker worker,
    Idempotency idempotency,
    Probe probe) {

  public FoundationProperties {
    auth = auth != null ? auth : new Auth(null, null, null, null, 60);
    workload = workload != null ? workload : new Workload(null, null);
    migration = migration != null ? migration : Migration.defaults();
    outbox = outbox != null ? outbox : Outbox.defaults();
    backbone = backbone != null ? backbone : new Backbone(null, null, null);
    worker = worker != null ? worker : new Worker(Duration.ofSeconds(30), 10, 5);
    idempotency = idempotency != null ? idempotency : new Idempotency(Duration.ofMinutes(5));
    probe = probe != null ? probe : new Probe(false);
  }

  /** {@code true} for an explicitly non-production environment (a strict allowlist, §M9.6 R4). */
  public boolean isNonProductionEnvironment() {
    return NonProductionEnvironments.isAllowed(environment);
  }

  /**
   * Supabase JWT verification via JWKS. {@code jwksUri} + {@code issuer} are the only
   * required validation inputs; {@code audience} defaults to Supabase's "authenticated".
   */
  public record Auth(
      String jwksUri,
      String issuer,
      @DefaultValue("authenticated") String audience,
      String[] algorithms,
      @DefaultValue("60") long clockSkewSeconds) {

    public boolean isConfigured() {
      return jwksUri != null && !jwksUri.isBlank() && issuer != null && !issuer.isBlank();
    }
  }

  /**
   * M9.5 Stage-1 workload identity. {@code callerRegistryJson} is a flat JSON object
   * {@code {"<callerId>":"<pairSecret>"}}. When present, strict Stage 1 is enforced and
   * the legacy universal-secret path is disabled. {@code legacySecret} is Stage-0
   * compatibility only and is ignored whenever the registry is present.
   */
  public record Workload(String callerRegistryJson, String legacySecret) {}

  /**
   * Migration runner discipline (§DP30 expand -> migrate -> contract).
   *
   * <p>{@code database} is the DEDICATED migration credential (a schema owner). When it is
   * absent the runner falls back to the runtime {@code DataSource} ONLY in a non-production
   * environment or when {@code run-on-startup=false}; a production-shaped runtime with
   * startup migration and no dedicated credential fails closed (§M9.6 R3).
   *
   * <p>{@code statementTimeout} / {@code lockTimeout} / {@code lockRetryCount} give the
   * Flyway lock + every migration statement a finite bound so a blocked migration cannot
   * hang startup forever (§M9.6 R3D). Those are <b>server-side</b> bounds — they only apply
   * once a PostgreSQL session exists.
   *
   * <p>{@code connectTimeout} / {@code socketTimeout} are the <b>client-side</b> pgjdbc
   * network read bounds (§M9.6 migration network boundedness). Hikari's own
   * {@code connectionTimeout} bounds only pool acquisition, NOT an in-progress physical
   * socket read; pgjdbc's own default {@code socketTimeout} is {@code 0} (infinite). Without
   * these, a migration connect / authentication / connection-initialisation read against a
   * silent TCP peer blocks forever, before any Flyway server-side timeout can help.
   * Infrastructure safety, not a business SLA.
   */
  public record Migration(
      @DefaultValue("true") boolean runOnStartup,
      @DefaultValue("true") boolean failClosed,
      @DefaultValue("db/migration") String locations,
      @DefaultValue("60s") Duration statementTimeout,
      @DefaultValue("10s") Duration lockTimeout,
      @DefaultValue("15") int lockRetryCount,
      MigrationDb database,
      @DefaultValue("10s") Duration connectTimeout,
      @DefaultValue("90s") Duration socketTimeout) {

    public static Migration defaults() {
      return new Migration(
          true, true, "db/migration",
          Duration.ofSeconds(60), Duration.ofSeconds(10), 15, null,
          Duration.ofSeconds(10), Duration.ofSeconds(90));
    }

    public boolean hasDedicatedCredential() {
      return database != null && database.jdbcUrl() != null && !database.jdbcUrl().isBlank();
    }

    public long statementTimeoutMs() {
      return clampMs(statementTimeout, 1_000L, 600_000L, 60_000L);
    }

    public long lockTimeoutMs() {
      return clampMs(lockTimeout, 250L, 120_000L, 10_000L);
    }

    public int lockRetries() {
      return Math.min(120, Math.max(1, lockRetryCount));
    }

    /**
     * pgjdbc {@code connectTimeout} in SECONDS — bounds the TCP connect + startup /
     * authentication phase (there is no PostgreSQL session yet, so no server-side timeout
     * can reach it). Clamped 1..60 s, never 0.
     */
    public int connectTimeoutSeconds() {
      return (int) (clampMs(connectTimeout, 1_000L, 60_000L, 10_000L) / 1_000L);
    }

    /**
     * pgjdbc {@code socketTimeout} in SECONDS — bounds every individual socket read,
     * including the pgjdbc connection-initialisation reads ({@code runInitialQueries}) that
     * happen before Flyway issues its first bounded statement. During a long DDL statement
     * pgjdbc blocks on a single read for the whole server-side execution, so this value
     * must sit ABOVE the server-side {@code statement_timeout} (default here 60 s) or a
     * legitimate slow-but-progressing migration would be aborted client-side. Clamped
     * 1..900 s, never 0; default 90 s (= 60 s statement bound + 30 s headroom).
     */
    public int socketTimeoutSeconds() {
      return (int) (clampMs(socketTimeout, 1_000L, 900_000L, 90_000L) / 1_000L);
    }
  }

  /** Dedicated migration-owner DB credential (distinct from the runtime credential). */
  public record MigrationDb(String jdbcUrl, String username, String password) {}

  /**
   * Transactional outbox + relay bounds (§M9.3 / §J16 hardened semantics, §M9.6 R2). Every
   * value is a finite worker-safety bound, NOT a business threshold, and does NOT attempt
   * to bound the low-level durable-COMMIT critical section (§M9.3 governance — that is
   * DB-engine responsibility for DEV_READY).
   */
  public record Outbox(
      @DefaultValue("50") int relayBatchSize,
      @DefaultValue("15s") Duration publishTimeout,
      @DefaultValue("5s") Duration sourceStatementTimeout,
      @DefaultValue("2s") Duration sourceLockTimeout,
      @DefaultValue("30s") Duration sourceTransactionTimeout,
      @DefaultValue("5s") Duration backboneStatementTimeout,
      @DefaultValue("2s") Duration backboneLockTimeout,
      @DefaultValue("5s") Duration backboneConnectTimeout,
      @DefaultValue("10s") Duration backboneSocketTimeout) {

    public static Outbox defaults() {
      return new Outbox(
          50,
          Duration.ofSeconds(15),
          Duration.ofSeconds(5),
          Duration.ofSeconds(2),
          Duration.ofSeconds(30),
          Duration.ofSeconds(5),
          Duration.ofSeconds(2),
          Duration.ofSeconds(5),
          Duration.ofSeconds(10));
    }

    public int sourceStatementTimeoutMs() {
      return (int) clampMs(sourceStatementTimeout, 500L, 60_000L, 5_000L);
    }

    public int sourceLockTimeoutMs() {
      return (int) clampMs(sourceLockTimeout, 250L, 30_000L, 2_000L);
    }

    public int sourceTransactionTimeoutSeconds() {
      return (int) Math.min(600L, Math.max(2L, clampMs(sourceTransactionTimeout, 2_000L, 600_000L, 30_000L) / 1_000L));
    }

    public int backboneStatementTimeoutMs() {
      return (int) clampMs(backboneStatementTimeout, 500L, 60_000L, 5_000L);
    }

    public int backboneLockTimeoutMs() {
      return (int) clampMs(backboneLockTimeout, 250L, 30_000L, 2_000L);
    }

    /**
     * pgjdbc {@code connectTimeout} in SECONDS for the backbone pool (§M9.6 event-backbone
     * JDBC-URL timeout-precedence) — bounds the physical TCP connect, distinct from Hikari's
     * own pool-acquisition {@code connectionTimeout}. Clamped 1..60 s, never 0.
     */
    public int backboneConnectTimeoutSeconds() {
      return (int) Math.min(60L, Math.max(1L, clampMs(backboneConnectTimeout, 1_000L, 60_000L, 5_000L) / 1_000L));
    }

    public int backboneSocketTimeoutSeconds() {
      return (int) Math.min(120L, Math.max(1L, clampMs(backboneSocketTimeout, 1_000L, 120_000L, 10_000L) / 1_000L));
    }
  }

  /**
   * The event-transport backbone — a separate local database ({@code kpss_platform_backbone}),
   * transport infrastructure and NOT a bounded-context DB. Absent = the relay/backbone
   * beans are not created (the API does not need them; a relay is its own deployable).
   */
  public record Backbone(String jdbcUrl, String username, String password) {

    public boolean isConfigured() {
      return jdbcUrl != null && !jdbcUrl.isBlank();
    }
  }

  /** Durable worker convention bounds. */
  public record Worker(
      @DefaultValue("30s") Duration leaseDuration,
      @DefaultValue("10") int claimBatchSize,
      @DefaultValue("5") int maxAttempts) {}

  /**
   * Idempotency-Key reservation lease (§M9.6 R6). An infrastructure lease, NOT a business
   * SLA: a crashed reservation becomes reclaimable after this finite TTL. Order of
   * magnitude minutes; clamped to a finite range.
   */
  public record Idempotency(@DefaultValue("5m") Duration reservationTtl) {

    public long reservationTtlMs() {
      return clampMs(reservationTtl, 10_000L, 3_600_000L, 300_000L);
    }
  }

  /**
   * The auth probe controller (test/local only). Never enabled in a production artifact;
   * {@code dev.kpssos.platform.app.probe.ProbeEnabledCondition} additionally requires an
   * explicitly non-production {@code environment} and fails closed on an unknown one.
   */
  public record Probe(@DefaultValue("false") boolean authProbeEnabled) {}

  private static long clampMs(Duration value, long minMs, long maxMs, long defaultMs) {
    if (value == null) {
      return defaultMs;
    }
    long ms = value.toMillis();
    if (ms <= 0) {
      return defaultMs;
    }
    return Math.min(maxMs, Math.max(minMs, ms));
  }
}
