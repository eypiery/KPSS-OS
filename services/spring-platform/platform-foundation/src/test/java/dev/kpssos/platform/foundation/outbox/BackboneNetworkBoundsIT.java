package dev.kpssos.platform.foundation.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.foundation.testsupport.HandshakeStallProxy;
import dev.kpssos.platform.foundation.testsupport.PlatformSchema;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.SilentTcpEndpoint;
import dev.kpssos.platform.foundation.testsupport.TestProperties;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real network I/O and real PostgreSQL 17 — §M9.6 event-backbone JDBC-URL timeout-precedence
 * remediation. Proves (a) the ACTUAL {@link OutboxConfig#backboneDataSource(FoundationProperties)}
 * carries finite client-side pgjdbc {@code connectTimeout} / {@code socketTimeout} bounds, (b)
 * those bounds remain effective (no regression) against a peer that accepts TCP but never
 * speaks PostgreSQL, and against a peer that completes the handshake then withholds the next
 * response, (c) a healthy backbone still publishes normally through the production wiring, and
 * (d) a hostile backbone URL fails BEFORE the relay/backbone bean tree exists, so it can never
 * reach — let alone hold — the source outbox row lock (§M9.6 R2 relay boundedness fence).
 */
class BackboneNetworkBoundsIT {

  private static final int CONNECT_SECONDS = 2;
  private static final int SOCKET_SECONDS = 2;
  private static final long FINITE_BUDGET_MS = 15_000;

  private FoundationProperties propsWithBackbone(
      String jdbcUrl, String user, String password, Duration connectTimeout, Duration socketTimeout) {
    FoundationProperties b = TestProperties.foundation();
    FoundationProperties.Outbox base = b.outbox();
    FoundationProperties.Outbox outbox =
        new FoundationProperties.Outbox(
            base.relayBatchSize(), base.publishTimeout(), base.sourceStatementTimeout(),
            base.sourceLockTimeout(), base.sourceTransactionTimeout(),
            base.backboneStatementTimeout(), base.backboneLockTimeout(),
            connectTimeout, socketTimeout);
    return new FoundationProperties(
        b.serviceName(), b.serviceVersion(), b.environment(), b.deploymentRole(), b.boundedContext(),
        b.auth(), b.workload(), b.migration(), outbox,
        new FoundationProperties.Backbone(jdbcUrl, user, password),
        b.worker(), b.idempotency(), b.probe());
  }

  // ---- the ACTUAL OutboxConfig pool carries finite driver bounds -----------------------

  @Test
  void theActualOutboxConfigBackboneDataSourceCarriesFiniteConnectAndSocketTimeouts() {
    FoundationProperties props =
        propsWithBackbone(
            PostgresSupport.adminJdbcUrl(),
            PostgresSupport.adminUser(),
            PostgresSupport.adminPassword(),
            Duration.ofSeconds(7),
            Duration.ofSeconds(45));

    HikariDataSource ds = new OutboxConfig().backboneDataSource(props);
    try {
      assertThat(ds.getDataSourceProperties().getProperty("connectTimeout")).isEqualTo("7");
      assertThat(ds.getDataSourceProperties().getProperty("socketTimeout")).isEqualTo("45");
    } finally {
      ds.close();
    }
  }

  // ---- normal boundedness is preserved: accept-and-stall (no PostgreSQL response) ------

  @Test
  void backboneConstructionAgainstAnAcceptAndStallPeerFailsWithinAFiniteBound() {
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      FoundationProperties props =
          propsWithBackbone(
              dead.jdbcUrl("kpss_platform_backbone"),
              "bb_user",
              "syn-backbone-pw",
              Duration.ofSeconds(CONNECT_SECONDS),
              Duration.ofSeconds(SOCKET_SECONDS));

      long start = System.nanoTime();
      Throwable thrown =
          org.assertj.core.api.Assertions.catchThrowable(() -> new OutboxConfig().backboneDataSource(props));
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(thrown).isNotNull().isNotInstanceOf(PlatformConfigurationException.class);
      assertThat(elapsedMs)
          .as("a real read block occurred (~socketTimeout) then exited — never infinite")
          .isLessThan(FINITE_BUDGET_MS);
    }
  }

  // ---- normal boundedness is preserved: post-handshake read-stall (real PG 17 + proxy) -

  @Test
  void backboneConstructionAgainstAPostHandshakeReadStallFailsWithinAFiniteBound() {
    String dbName = "bbnb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.createDatabase(dbName);
    try (HandshakeStallProxy proxy = HandshakeStallProxy.inFrontOf(PostgresSupport.CONTAINER.getJdbcUrl())) {
      FoundationProperties props =
          propsWithBackbone(
              proxy.jdbcUrl(dbName),
              PostgresSupport.adminUser(),
              PostgresSupport.adminPassword(),
              Duration.ofSeconds(CONNECT_SECONDS),
              Duration.ofSeconds(SOCKET_SECONDS));

      long start = System.nanoTime();
      Throwable thrown =
          org.assertj.core.api.Assertions.catchThrowable(() -> new OutboxConfig().backboneDataSource(props));
      long elapsedMs = (System.nanoTime() - start) / 1_000_000;

      assertThat(thrown).isNotNull().isNotInstanceOf(PlatformConfigurationException.class);
      assertThat(elapsedMs)
          .as("driver had a live authenticated session then blocked on a read — socketTimeout fires")
          .isLessThan(FINITE_BUDGET_MS);
    } finally {
      assertThat(PostgresSupport.lingeringSessions(dbName)).as("no orphan backend session").isZero();
      PostgresSupport.dropDatabaseIfExists(dbName);
    }
  }

  // ---- healthy path: the ACTUAL production wiring still publishes normally -------------

  @Test
  void aHealthyBackbonePublishSucceedsThroughTheActualOutboxConfigDataSource() {
    String dbName = "bbnb_" + Long.toHexString(System.nanoTime());
    String jdbcUrl = PostgresSupport.createDatabase(dbName);
    FoundationProperties props =
        propsWithBackbone(
            jdbcUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword(),
            Duration.ofSeconds(5), Duration.ofSeconds(10));

    HikariDataSource ds = new OutboxConfig().backboneDataSource(props);
    try {
      PostgresEventBackbone backbone = new PostgresEventBackbone(ds, new ObjectMapper());
      OutboxEnvelope envelope = NeutralEnvelopes.canary("bbnb-agg", java.util.Map.of("marker", "bbnb"));

      assertThat(backbone.publish(envelope)).isEqualTo(EventBackbone.PublishOutcome.PUBLISHED);
      assertThat(backbone.contains(envelope.eventId())).isTrue();
    } finally {
      ds.close();
      PostgresSupport.dropDatabaseIfExists(dbName);
    }
  }

  // ---- R17 — a malicious backbone config can never reach the relay source-lock phase ---

  @Test
  void maliciousBackboneConfigCannotReachTheRelaySourceLockPhase() {
    String sourceDb = "bbnb_src_" + Long.toHexString(System.nanoTime());
    HikariDataSource sourceDs =
        PostgresSupport.dataSource(PostgresSupport.createDatabase(sourceDb), PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    try (SilentTcpEndpoint dead = SilentTcpEndpoint.start()) {
      PlatformSchema.apply(sourceDs);
      JdbcClient sourceJdbc = JdbcClient.create(sourceDs);
      OutboxStore store = new OutboxStore(sourceJdbc, new ObjectMapper());
      DataSourceTransactionManager sourceTxManager = new DataSourceTransactionManager(sourceDs);
      OutboxEnvelope envelope = NeutralEnvelopes.canary("bbnb-lock-agg", java.util.Map.of("marker", "lock"));
      new TransactionTemplate(sourceTxManager).executeWithoutResult(status -> store.append(envelope));

      long pendingBefore =
          sourceJdbc.sql("SELECT count(*)::int FROM platform_outbox WHERE processed_at IS NULL")
              .query(Integer.class)
              .single();
      assertThat(pendingBefore).isEqualTo(1);

      // The hostile backbone URL. A malicious operator (or a mistaken deploy) cannot get
      // this far into constructing the relay/backbone bean tree — the SAME @Bean method the
      // relay ultimately depends on (transitively, via eventBackbone -> outboxRelay) is where
      // this fails, so OutboxStore.claimBatch() / the source FOR UPDATE SKIP LOCKED never runs.
      FoundationProperties hostileProps =
          propsWithBackbone(
              dead.jdbcUrl("kpss_platform_backbone") + "?socketTimeout=0",
              "bb_user",
              "syn-backbone-pw",
              Duration.ofSeconds(2),
              Duration.ofSeconds(2));

      assertThatThrownBy(() -> new OutboxConfig().backboneDataSource(hostileProps))
          .isInstanceOf(PlatformConfigurationException.class);

      // Proof: the source database was never touched by a relay that could not have been
      // built. No new lock, no lingering session, the same one pending row.
      long pendingAfter =
          sourceJdbc.sql("SELECT count(*)::int FROM platform_outbox WHERE processed_at IS NULL")
              .query(Integer.class)
              .single();
      assertThat(pendingAfter).isEqualTo(1);
      assertThat(PostgresSupport.lingeringSessions(sourceDb)).isZero();
      assertThat(PostgresSupport.ungrantedLocks(sourceDb)).isZero();
      assertThat(dead.acceptedConnectionCount()).as("the backbone endpoint was never even dialed").isZero();
    } finally {
      sourceDs.close();
      PostgresSupport.dropDatabaseIfExists(sourceDb);
    }
  }
}
