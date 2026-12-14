package dev.kpssos.platform.app.assessment.snapshot;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.contracts.generated.EnrichedEventEnvelope;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W9-S test stack (WAVE9_EXECUTION_BRIEF §4 W9-S) on a fresh {@code postgres:17-alpine}:
 *
 * <ul>
 *   <li>the platform database, migrated by the REAL application at boot (Flyway through V021+), with the Question Bank
 *       and Assessment roles created BEFORE the migrations run, so their conditional grants provision them;
 *   <li>one or more disposable BACKBONE databases whose {@code platform_event_backbone} table is created by the REAL
 *       foundation {@link PostgresEventBackbone}; a NARROW reader role ({@value #READER_ROLE}) is granted {@code SELECT} on
 *       it only, as {@code KeShadowHarness} does (the operator-provisioned role of T5);
 *   <li>"synthetic backbone rows of the W6-R type": the REAL Question Bank outbox envelopes (from the 487-question
 *       baseline import through the operator path) re-published one per backbone transaction through {@link
 *       PostgresEventBackbone#publish} — exactly the relay's write — optionally tampered or re-identified.
 * </ul>
 *
 * Every context is the real {@link PlatformApplication}. Fails, never skips, without Docker.
 */
final class PinningItStack implements AutoCloseable {

  static final String QB_ROLE = "kpss_question_bank_app";
  static final String QB_SECURE_ROLE = "kpss_question_bank_secure";
  static final String ASM_ROLE = "kpss_assessment_app";
  static final String ASM_GRADER_ROLE = "kpss_assessment_grader";
  static final String ASM_BACKFILL_ROLE = "kpss_assessment_backfill";
  static final String READER_ROLE = "kpss_assessment_bb_reader";
  // synthetic — never real secrets
  static final String QB_PW = "syn_w9s_qb_pw";
  static final String QB_SECURE_PW = "syn_w9s_qb_sec_pw";
  static final String ASM_PW = "syn_w9s_asm_pw";
  static final String ASM_GRADER_PW = "syn_w9s_asm_grader_pw";
  static final String ASM_BACKFILL_PW = "syn_w9s_asm_bf_pw";
  static final String READER_PW = "syn_w9s_bb_reader_pw";
  static final int POOL_QUESTIONS = 487;

  static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();

  private final PostgreSQLContainer<?> db;
  private final Map<String, HikariDataSource> backboneAdmins = new HashMap<>();
  private final Deque<AutoCloseable> cleanups = new ArrayDeque<>();
  private HikariDataSource adminPool;

  private PinningItStack(String dbName) {
    this.db =
        new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
            .withDatabaseName(dbName)
            .withUsername("w9s_admin")
            .withPassword("w9s_admin_pw");
  }

  /** Starts the container and creates every context role (before any migration). */
  static PinningItStack start(String dbName) {
    PinningItStack s = new PinningItStack(dbName);
    try {
      s.db.start();
      s.admin(
          "DROP ROLE IF EXISTS " + QB_ROLE,
          "CREATE ROLE " + QB_ROLE + " LOGIN PASSWORD '" + QB_PW + "'",
          "DROP ROLE IF EXISTS " + QB_SECURE_ROLE,
          "CREATE ROLE " + QB_SECURE_ROLE + " LOGIN PASSWORD '" + QB_SECURE_PW + "'",
          "DROP ROLE IF EXISTS " + ASM_ROLE,
          "CREATE ROLE " + ASM_ROLE + " LOGIN PASSWORD '" + ASM_PW + "'",
          "DROP ROLE IF EXISTS " + ASM_GRADER_ROLE,
          "CREATE ROLE " + ASM_GRADER_ROLE + " LOGIN PASSWORD '" + ASM_GRADER_PW + "'",
          "DROP ROLE IF EXISTS " + ASM_BACKFILL_ROLE,
          "CREATE ROLE " + ASM_BACKFILL_ROLE + " LOGIN PASSWORD '" + ASM_BACKFILL_PW + "'",
          "DROP ROLE IF EXISTS " + READER_ROLE,
          "CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
      return s;
    } catch (RuntimeException | Error e) {
      s.close();
      throw e;
    }
  }

  String jdbcUrl() {
    return db.getJdbcUrl();
  }

  String jdbcUrl(String database) {
    String url = db.getJdbcUrl();
    int q = url.indexOf('?');
    String base = q < 0 ? url : url.substring(0, q);
    return base.substring(0, base.lastIndexOf('/') + 1) + database + (q < 0 ? "" : url.substring(q));
  }

  /** Runs admin statements on the platform database. */
  void admin(String... statements) {
    adminOn(db.getJdbcUrl(), statements);
  }

  void adminOn(String url, String... statements) {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword()); Statement s = c.createStatement()) {
      for (String sql : statements) {
        s.execute(sql);
      }
    } catch (Exception e) {
      throw new IllegalStateException("admin statement failed", e);
    }
  }

  /** An admin {@link JdbcClient} on the platform database (observation only; the harness's own pool). */
  synchronized JdbcClient adminJdbc() {
    if (adminPool == null) {
      adminPool = pool("w9s-admin", db.getJdbcUrl(), db.getUsername(), db.getPassword());
    }
    return JdbcClient.create(adminPool);
  }

  long count(String sql) {
    return adminJdbc().sql(sql).query(Long.class).single();
  }

  /** A pool of its own (closed with the stack). */
  HikariDataSource pool(String name, String url, String user, String password) {
    HikariConfig c = new HikariConfig();
    c.setJdbcUrl(url);
    c.setUsername(user);
    c.setPassword(password);
    c.setPoolName(name + "-" + Long.toHexString(System.nanoTime()));
    c.setMaximumPoolSize(2);
    c.setMinimumIdle(0);
    c.setConnectionTimeout(5_000);
    HikariDataSource ds = new HikariDataSource(c);
    cleanups.push(ds);
    return ds;
  }

  /** Creates a backbone database with the REAL backbone table and the narrow reader grant; returns its JDBC URL. */
  String createBackbone(String database) {
    admin("CREATE DATABASE " + database);
    String url = jdbcUrl(database);
    HikariDataSource admin = pool("w9s-bb-admin", url, db.getUsername(), db.getPassword());
    new PostgresEventBackbone(admin, JSON); // ensureSchema(): the REAL platform_event_backbone table
    adminOn(
        url,
        "GRANT CONNECT ON DATABASE " + database + " TO " + READER_ROLE,
        "GRANT USAGE ON SCHEMA public TO " + READER_ROLE,
        "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    backboneAdmins.put(database, admin);
    return url;
  }

  /** A read pool on {@code database} as the narrow reader role (what the operator provisions). */
  HikariDataSource readerPool(String database) {
    return pool("w9s-bb-reader", jdbcUrl(database), READER_ROLE, READER_PW);
  }

  /** Publishes {@code envelope} into {@code database} as the relay does (one backbone transaction); returns its xid. */
  long publish(String database, OutboxEnvelope envelope) {
    HikariDataSource admin = backboneAdmins.get(database);
    new PostgresEventBackbone(admin, JSON).publish(envelope);
    return JdbcClient.create(admin)
        .sql("SELECT append_xid::text::bigint FROM platform_event_backbone WHERE event_id = ?::uuid")
        .param(envelope.eventId())
        .query(Long.class)
        .single();
  }

  /** The highest {@code append_xid} in {@code database}'s backbone. */
  long maxXid(String database) {
    return JdbcClient.create(backboneAdmins.get(database))
        .sql("SELECT coalesce(max(append_xid::text::bigint), 0) FROM platform_event_backbone")
        .query(Long.class)
        .single();
  }

  /** The REAL Question Bank outbox envelopes (the baseline import's), in the relay's claim order. */
  List<OutboxEnvelope> questionBankEnvelopes() {
    List<String> raw =
        adminJdbc()
            .sql("SELECT envelope::text FROM question_bank.platform_outbox WHERE event_type = ? ORDER BY created_at, event_id")
            .param("question_bank.question_version.published")
            .query(String.class)
            .list();
    List<OutboxEnvelope> out = new ArrayList<>();
    for (String json : raw) {
      try {
        out.add(NeutralEnvelopes.fromNeutral(JSON.readValue(json, EnrichedEventEnvelope.class)));
      } catch (Exception e) {
        throw new IllegalStateException("a question bank outbox envelope does not parse", e);
      }
    }
    return out;
  }

  /** {@code envelope} under a NEW event id (a redelivery). */
  static OutboxEnvelope reidentified(OutboxEnvelope e) {
    return new OutboxEnvelope(
        UUID.randomUUID().toString(), e.type(), e.contractVersion(), e.occurredAt(), e.producer(), e.correlationId(),
        e.causationId(), e.aggregateType(), e.aggregateId(), e.aggregateVersion(), e.traceparent(), e.tracestate(), e.payload());
  }

  /** {@code envelope} under a new event id with its payload {@code contentHash} replaced. */
  @SuppressWarnings("unchecked")
  static OutboxEnvelope tampered(OutboxEnvelope e, String contentHash) {
    Map<String, Object> payload = new LinkedHashMap<>(JSON.convertValue(e.payload(), Map.class));
    payload.put("contentHash", contentHash);
    return new OutboxEnvelope(
        UUID.randomUUID().toString(), e.type(), e.contractVersion(), e.occurredAt(), e.producer(), e.correlationId(),
        e.causationId(), e.aggregateType(), e.aggregateId(), e.aggregateVersion(), e.traceparent(), e.tracestate(), payload);
  }

  @SuppressWarnings("unchecked")
  static String payloadText(OutboxEnvelope e, String field) {
    return String.valueOf(JSON.convertValue(e.payload(), Map.class).get(field));
  }

  /**
   * Boots the real application: Question Bank (runtime pool; secure pool when {@code secure}; the operator baseline
   * import when {@code importBaseline}), Assessment (its three pools) and pinning ON, reading {@code backboneDatabase}.
   */
  ConfigurableApplicationContext boot(boolean secure, boolean importBaseline, String backboneDatabase, Map<String, String> extra) {
    Map<String, String> p = new LinkedHashMap<>();
    p.put("spring.datasource.url", db.getJdbcUrl());
    p.put("spring.datasource.username", db.getUsername());
    p.put("spring.datasource.password", db.getPassword());
    p.put("kpss.platform.questionbank.datasource.jdbc-url", db.getJdbcUrl());
    p.put("kpss.platform.questionbank.datasource.username", QB_ROLE);
    p.put("kpss.platform.questionbank.datasource.password", QB_PW);
    if (secure) {
      p.put("kpss.platform.questionbank.secure-datasource.jdbc-url", db.getJdbcUrl());
      p.put("kpss.platform.questionbank.secure-datasource.username", QB_SECURE_ROLE);
      p.put("kpss.platform.questionbank.secure-datasource.password", QB_SECURE_PW);
    }
    if (importBaseline) {
      p.put("kpss.platform.questionbank.baseline-import.enabled", "true");
    }
    p.put("kpss.platform.assessment.datasource.jdbc-url", db.getJdbcUrl());
    p.put("kpss.platform.assessment.datasource.username", ASM_ROLE);
    p.put("kpss.platform.assessment.datasource.password", ASM_PW);
    p.put("kpss.platform.assessment.grading-datasource.jdbc-url", db.getJdbcUrl());
    p.put("kpss.platform.assessment.grading-datasource.username", ASM_GRADER_ROLE);
    p.put("kpss.platform.assessment.grading-datasource.password", ASM_GRADER_PW);
    p.put("kpss.platform.assessment.backfill-datasource.jdbc-url", db.getJdbcUrl());
    p.put("kpss.platform.assessment.backfill-datasource.username", ASM_BACKFILL_ROLE);
    p.put("kpss.platform.assessment.backfill-datasource.password", ASM_BACKFILL_PW);
    if (backboneDatabase != null) {
      p.put("kpss.platform.assessment.pinning.enabled", "true");
      p.put(BackboneReaderSettings.JDBC_URL, jdbcUrl(backboneDatabase));
      p.put(BackboneReaderSettings.USERNAME, READER_ROLE);
      p.put(BackboneReaderSettings.PASSWORD, READER_PW);
    }
    p.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    p.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    p.putAll(extra);
    List<String> args = new ArrayList<>();
    args.add("--server.port=0");
    args.add("--server.address=127.0.0.1");
    p.forEach((k, v) -> args.add("--" + k + "=" + v));
    ConfigurableApplicationContext ctx = new SpringApplicationBuilder(PlatformApplication.class, StackBeans.class).run(args.toArray(String[]::new));
    cleanups.push(ctx::close);
    return ctx;
  }

  @Override
  public void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().close();
      } catch (Exception ignored) {
        // best effort teardown
      }
    }
    db.stop();
  }

  @TestConfiguration
  static class StackBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }
}
