package dev.kpssos.platform.foundation.migration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.migration.MigrationConfig.MigrationDataSourceHolder;
import dev.kpssos.platform.foundation.testsupport.HandshakeStallProxy;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.SilentTcpEndpoint;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Duration;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.SimpleDriverDataSource;

/**
 * Real network I/O — the migration JDBC path must fail within a FINITE, client-side bound
 * when the peer accepts TCP but never (or no longer) answers the PostgreSQL protocol
 * (§M9.6 migration network boundedness). Flyway's server-side {@code statement_timeout} /
 * {@code lock_timeout} cannot help before a PostgreSQL session exists — only a finite
 * pgjdbc {@code connectTimeout} / {@code socketTimeout} can.
 *
 * <p>Test timeouts are deliberately tiny (connect ~2 s, socket ~3 s). The production
 * defaults are larger (see {@code application.yml}). Assertions carry generous tolerance
 * for Windows / Docker scheduling.
 */
class MigrationNetworkBoundsIT {

  private static final int CONNECT_SECONDS = 2;
  private static final int SOCKET_SECONDS = 2;
  /** A finite exit under this proves boundedness (one connect+socket cycle is ~2 s). */
  private static final long FINITE_BUDGET_MS = 15_000;
  private static final String SECRET_PW = "syn-mig-network-pw";

  private FoundationProperties.Migration tinyBounds() {
    return new FoundationProperties.Migration(
        true, true, "db/migration",
        Duration.ofSeconds(60), Duration.ofSeconds(10), 15, null,
        Duration.ofSeconds(CONNECT_SECONDS), Duration.ofSeconds(SOCKET_SECONDS));
  }

  /**
   * A NON-pooled DataSource carrying the same finite pgjdbc {@code connectTimeout} /
   * {@code socketTimeout} as the production migration pool — so a finite exit reflects the
   * DRIVER bound directly, with no Hikari retry-until-connectionTimeout loop in the way
   * (§M9.6 R5 — Hikari's own timeout is never the proof).
   */
  private PlatformMigrationRunner runnerAgainst(String jdbcUrl) {
    return runnerAgainst(jdbcUrl, "kpss_admin", SECRET_PW);
  }

  private PlatformMigrationRunner runnerAgainst(String jdbcUrl, String user, String password) {
    SimpleDriverDataSource ds = new SimpleDriverDataSource();
    ds.setDriver(new org.postgresql.Driver());
    ds.setUrl(jdbcUrl);
    ds.setUsername(user);
    ds.setPassword(password);
    Properties p = new Properties();
    p.setProperty("connectTimeout", String.valueOf(CONNECT_SECONDS));
    p.setProperty("socketTimeout", String.valueOf(SOCKET_SECONDS));
    p.setProperty("sslmode", "disable");
    ds.setConnectionProperties(p);
    return new PlatformMigrationRunner(new MigrationDataSource(ds, true), tinyBounds());
  }

  // ---- R12 — accept-and-stall (no PostgreSQL response at all) -------------------

  @Test
  void migrateAgainstAnAcceptAndStallPeerFailsWithinAFiniteBound() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      PlatformMigrationRunner runner = runnerAgainst(dead.jdbcUrl("kpss_platform"));

      long start = System.nanoTime();
      MigrationOutcome outcome = runner.migrate();
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(elapsedMs)
          .as("a real read block occurred (~socketTimeout) and then exited — never infinite")
          .isBetween((SOCKET_SECONDS * 1_000L) - 700, FINITE_BUDGET_MS);
      // R17 — the sanitized detail leaks neither a JDBC URL nor the driver password.
      assertThat(outcome.detail()).doesNotContain("jdbc:postgresql");
      assertThat(outcome.detail().toLowerCase()).doesNotContain(SECRET_PW);
    }
  }

  @Test
  void verifyAtHeadAgainstAnAcceptAndStallPeerFailsWithinAFiniteBound() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      PlatformMigrationRunner runner = runnerAgainst(dead.jdbcUrl("kpss_platform"));

      long start = System.nanoTime();
      MigrationOutcome outcome = runner.verifyAtHead();
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(elapsedMs).isLessThan(FINITE_BUDGET_MS);
    }
  }

  // ---- R13 — post-handshake read-stall (real PG 17 + a TCP proxy) --------------

  @Test
  void migrateAgainstAPostHandshakeReadStallFailsWithinAFiniteBound() {
    String dbName = "mnb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.createDatabase(dbName);
    try (HandshakeStallProxy proxy = HandshakeStallProxy.inFrontOf(PostgresSupport.CONTAINER.getJdbcUrl())) {
      PlatformMigrationRunner runner =
          runnerAgainst(proxy.jdbcUrl(dbName), PostgresSupport.adminUser(), PostgresSupport.adminPassword());

      long start = System.nanoTime();
      MigrationOutcome outcome = runner.migrate();
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(elapsedMs)
          .as("driver had a live authenticated session then blocked on a read — socketTimeout fires, not fast-fail")
          .isBetween((SOCKET_SECONDS * 1_000L) - 700, FINITE_BUDGET_MS);
    } finally {
      assertThat(PostgresSupport.lingeringSessions(dbName)).as("no orphan backend session").isZero();
      PostgresSupport.dropDatabaseIfExists(dbName);
    }
  }

  @Test
  void verifyAtHeadAgainstAPostHandshakeReadStallFailsWithinAFiniteBound() {
    String dbName = "mnb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.createDatabase(dbName);
    try (HandshakeStallProxy proxy = HandshakeStallProxy.inFrontOf(PostgresSupport.CONTAINER.getJdbcUrl())) {
      PlatformMigrationRunner runner =
          runnerAgainst(proxy.jdbcUrl(dbName), PostgresSupport.adminUser(), PostgresSupport.adminPassword());

      long start = System.nanoTime();
      MigrationOutcome outcome = runner.verifyAtHead();
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(elapsedMs).isLessThan(FINITE_BUDGET_MS);
    } finally {
      assertThat(PostgresSupport.lingeringSessions(dbName)).isZero();
      PostgresSupport.dropDatabaseIfExists(dbName);
    }
  }

  // ---- the ACTUAL Hikari migration pool shape is ALSO finite -------------------

  @Test
  void theRealHikariMigrationPoolShapeAlsoFailsFinitelyAgainstAStall() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start();
        HikariDataSource pool =
            PostgresSupport.boundedMigrationPool(
                dead.jdbcUrl("kpss_platform"), "kpss_admin", SECRET_PW, CONNECT_SECONDS, SOCKET_SECONDS)) {
      PlatformMigrationRunner runner =
          new PlatformMigrationRunner(new MigrationDataSource(pool, true), tinyBounds());

      long start = System.nanoTime();
      MigrationOutcome outcome = runner.migrate();
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(elapsedMs).as("Hikari surfaces the driver timeout; nothing blocks forever").isLessThan(FINITE_BUDGET_MS);
    }
  }

  // ---- R16 — closed port (fails fast, secondary) ------------------------------

  @Test
  void migrateAgainstAClosedPortFailsFast() {
    int closedPort;
    try (java.net.ServerSocket probe = new java.net.ServerSocket(0)) {
      closedPort = probe.getLocalPort();
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
    PlatformMigrationRunner runner =
        runnerAgainst("jdbc:postgresql://127.0.0.1:" + closedPort + "/kpss_platform");

    long start = System.nanoTime();
    MigrationOutcome outcome = runner.migrate();
    long elapsedMs = (System.nanoTime() - start) / 1_000_000;

    assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
    assertThat(elapsedMs).isLessThan(FINITE_BUDGET_MS);
  }

  // ---- R15 — the ACTUAL driver bound (pure pgjdbc, unambiguous) ----------------

  @Test
  void pgjdbcSocketTimeoutAloneBoundsAnAcceptAndStallAuthRead() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      Properties props = new Properties();
      props.setProperty("user", "kpss_admin");
      props.setProperty("password", SECRET_PW);
      props.setProperty("connectTimeout", "2");
      props.setProperty("socketTimeout", "1");
      props.setProperty("sslmode", "disable");

      long start = System.nanoTime();
      Throwable thrown =
          catchThrowable(
              () -> {
                try (Connection ignored =
                    DriverManager.getConnection(dead.jdbcUrl("kpss_platform"), props)) {
                  // unreachable
                }
              });
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(thrown).isInstanceOf(java.sql.SQLException.class);
      assertThat(elapsedMs).as("pgjdbc socketTimeout=1s bounds the auth read").isLessThan(6_000);
      assertThat(stackTrace(thrown)).contains("SocketTimeoutException");
    }
  }

  // ---- R15 — MigrationConfig's dedicated pool carries the driver properties ----

  @Test
  void migrationConfigDedicatedPoolConfiguresFinitePgjdbcNetworkBounds() {
    // A REACHABLE dedicated credential (the container itself) so the eagerly-created pool
    // connects; we then inspect the ACTUAL driver properties it was built with.
    FoundationProperties props =
        withMigration(
            new FoundationProperties.Migration(
                true, true, "db/migration",
                Duration.ofSeconds(60), Duration.ofSeconds(10), 15,
                new FoundationProperties.MigrationDb(
                    PostgresSupport.CONTAINER.getJdbcUrl(),
                    PostgresSupport.adminUser(),
                    PostgresSupport.adminPassword()),
                Duration.ofSeconds(7), Duration.ofSeconds(45)));

    MigrationConfig config = new MigrationConfig();
    HikariDataSource runtime =
        PostgresSupport.dataSource(
            PostgresSupport.CONTAINER.getJdbcUrl(),
            PostgresSupport.adminUser(),
            PostgresSupport.adminPassword());
    MigrationDataSourceHolder holder = null;
    try {
      holder = config.migrationDataSourceHolder(props, runtime);
      assertThat(holder.migrationDataSource().dedicated()).isTrue();
      HikariDataSource dedicated = (HikariDataSource) holder.migrationDataSource().dataSource();

      String connectTimeout = dedicated.getDataSourceProperties().getProperty("connectTimeout");
      String socketTimeout = dedicated.getDataSourceProperties().getProperty("socketTimeout");

      assertThat(connectTimeout).isEqualTo("7");
      assertThat(socketTimeout).isEqualTo("45");
      assertThat(Integer.parseInt(connectTimeout)).isGreaterThan(0);
      assertThat(Integer.parseInt(socketTimeout)).isGreaterThan(0);
    } finally {
      if (holder != null) {
        holder.closeIfDedicated();
      }
      runtime.close();
    }
  }

  // ---- clamp behaviour (accessors) -------------------------------------------

  @Test
  void networkBoundAccessorsClampToAFiniteNonZeroRange() {
    FoundationProperties.Migration zeroed =
        new FoundationProperties.Migration(
            true, true, "db/migration",
            Duration.ofSeconds(60), Duration.ofSeconds(10), 15, null,
            Duration.ZERO, Duration.ofSeconds(-5));
    assertThat(zeroed.connectTimeoutSeconds()).isEqualTo(10); // Duration.ZERO -> default
    assertThat(zeroed.socketTimeoutSeconds()).isEqualTo(90);

    FoundationProperties.Migration huge =
        new FoundationProperties.Migration(
            true, true, "db/migration",
            Duration.ofSeconds(60), Duration.ofSeconds(10), 15, null,
            Duration.ofHours(2), Duration.ofHours(2));
    assertThat(huge.connectTimeoutSeconds()).isEqualTo(60); // clamped
    assertThat(huge.socketTimeoutSeconds()).isEqualTo(900); // clamped
    assertThat(FoundationProperties.Migration.defaults().connectTimeoutSeconds()).isEqualTo(10);
    assertThat(FoundationProperties.Migration.defaults().socketTimeoutSeconds()).isEqualTo(90);
  }

  private static FoundationProperties withMigration(FoundationProperties.Migration migration) {
    FoundationProperties base = dev.kpssos.platform.foundation.testsupport.TestProperties.foundation();
    return new FoundationProperties(
        base.serviceName(), base.serviceVersion(), "production", base.deploymentRole(),
        base.boundedContext(), base.auth(), base.workload(), migration, base.outbox(),
        base.backbone(), base.worker(), base.idempotency(), base.probe());
  }

  private static String stackTrace(Throwable t) {
    java.io.StringWriter sw = new java.io.StringWriter();
    t.printStackTrace(new java.io.PrintWriter(sw));
    return sw.toString();
  }
}
