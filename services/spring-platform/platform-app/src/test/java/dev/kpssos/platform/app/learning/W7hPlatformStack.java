package dev.kpssos.platform.app.learning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.learning.LearningSchema;
import dev.kpssos.platform.preparation.BaselineTarget;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.flywaydb.core.Flyway;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W7-H test harness for the Wave 7 composition ITs: ONE dedicated PostgreSQL 17 container; every context role created
 * BEFORE the real committed migrations so V003 / V009 / V011 / V016 / V019 provision them; disposable databases migrated
 * up front (so seed rows can exist before the application's one-shot backfill runs at startup — the app's own migration
 * step is then a verified no-op); seeding of learners, curriculum and the KE shadow; a stub progress-api serving W7-C's
 * baseline golden; and programmatic application starts with HIGH-precedence ({@code --key=value}) properties.
 *
 * <p>All credentials are synthetic.
 */
public final class W7hPlatformStack implements AutoCloseable {

  public static final String LEARNING_ROLE = LearningSchema.RUNTIME_ROLE;
  public static final String LEARNING_BACKFILL_ROLE = LearningSchema.BACKFILL_ROLE;
  public static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  public static final String PREPARATION_ROLE = "kpss_preparation_app";
  public static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  public static final String KE_ROLE = "kpss_knowledge_engine_app";
  public static final String PW = "syn_w7h_role_pw"; // synthetic — never a real secret
  public static final String BASELINE_CREDENTIAL = "synthetic-w7h-baseline-credential";

  /** The golden's three learners: 1 and 2 on the full page, 3 on the last page. */
  public static final UUID U1 = UUID.fromString("00000000-0000-4000-8000-0000007c0001");
  public static final UUID U2 = UUID.fromString("00000000-0000-4000-8000-0000007c0002");
  public static final UUID U3 = UUID.fromString("00000000-0000-4000-8000-0000007c0003");

  static final ObjectMapper JSON = new ObjectMapper();

  private final PostgreSQLContainer<?> db =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine")).withDatabaseName("kpss_platform_w7h").withUsername("w7h_admin").withPassword("w7h_admin_pw");
  private final List<HttpServer> stubs = new ArrayList<>();
  public final AtomicInteger stubRequests = new AtomicInteger();

  public W7hPlatformStack() {
    db.start();
    try (Connection c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
        Statement s = c.createStatement()) {
      for (String role : List.of(LEARNING_ROLE, LEARNING_BACKFILL_ROLE, CURRICULUM_ROLE, PREPARATION_ROLE, ACCOUNT_ROLE, KE_ROLE)) {
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the Wave 7 context roles", e);
    }
  }

  /** Creates and migrates a fresh database; returns its admin JDBC URL. */
  public String migratedDatabase(String name) {
    exec(db.getJdbcUrl(), "CREATE DATABASE " + name);
    String url = urlOf(name);
    try (HikariDataSource admin = adminPool(url)) {
      Flyway.configure().dataSource(admin).locations("classpath:db/migration").table("flyway_schema_history").cleanDisabled(true).validateMigrationNaming(true).load().migrate();
    }
    return url;
  }

  public String urlOf(String database) {
    String base = db.getJdbcUrl();
    int q = base.indexOf('?');
    String query = q >= 0 ? base.substring(q) : "";
    return base.substring(0, base.lastIndexOf('/') + 1) + database + query;
  }

  public HikariDataSource adminPool(String url) {
    com.zaxxer.hikari.HikariConfig config = new com.zaxxer.hikari.HikariConfig();
    config.setJdbcUrl(url);
    config.setUsername(db.getUsername());
    config.setPassword(db.getPassword());
    config.setMaximumPoolSize(2);
    config.setConnectionTimeout(5_000);
    return new HikariDataSource(config);
  }

  public void exec(String url, String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement s = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) s.setObject(i + 1, params[i]);
      s.execute();
    } catch (Exception e) {
      throw new IllegalStateException("admin statement failed: " + sql, e);
    }
  }

  public long count(String url, String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement s = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) s.setObject(i + 1, params[i]);
      try (var rs = s.executeQuery()) {
        rs.next();
        return rs.getLong(1);
      }
    } catch (Exception e) {
      throw new IllegalStateException("admin query failed: " + sql, e);
    }
  }

  /** U1, U2: active standing + a valid KPSS v1 migrated baseline Preparation. U3: no standing (NOT_ESTABLISHED). */
  public void seedLearners(String url) {
    BaselineTarget t = BaselineTarget.KPSS_V1;
    for (UUID user : List.of(U1, U2)) {
      exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
      UUID prep = t.baselinePreparationId(user);
      exec(
          url,
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), ?)",
          prep.toString(), user.toString(), t.examVersionId().toString(), t.curriculumVersionId().toString(), t.migratedFrom());
      exec(
          url,
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at) VALUES (?::uuid, ?::uuid, 'migration_baseline', ?, now())",
          user.toString(), prep.toString(), t.migratedFrom());
    }
  }

  /** The curriculum runtime pool on {@code url}. */
  public ContextBoundDataSource curriculumPool(String url) {
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec("curriculum-registry", url, "curriculum_registry", CURRICULUM_ROLE, PW, 2));
  }

  /** Publishes curriculum v1 only (no mapping: the version stays UNSEALED). */
  public void publishV1(String url) {
    try (ContextBoundDataSource curriculum = curriculumPool(url)) {
      new CurriculumPublicationService(new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)), new CanonicalJsonCurriculumSource(JSON))
          .importFromLegacySource("w7h-it");
    }
  }

  /** Publishes v1, seals the fixture as its effective mapping and seeds its KE concepts; returns the sealed mapping id. */
  public UUID sealFixture(String url, SyntheticMappingFixtureLoader.Fixture fixture) {
    try (ContextBoundDataSource curriculum = curriculumPool(url);
        HikariDataSource admin = adminPool(url)) {
      UUID mappingId =
          SyntheticMappingFixtureLoader.sealInCurriculum(
              fixture,
              new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)),
              new PostgresTopicConceptMappingRepository(curriculum.dataSource()),
              JSON);
      SyntheticMappingFixtureLoader.seedKnowledgeEngine(fixture, admin);
      return mappingId;
    }
  }

  /** Submits {@code fixture} as an UNSEALED draft of v1 (before v1 is sealed); returns the stored draft id. */
  public UUID draftFixture(String url, SyntheticMappingFixtureLoader.Fixture fixture) {
    try (ContextBoundDataSource curriculum = curriculumPool(url)) {
      return SyntheticMappingFixtureLoader.submitDraftInCurriculum(
          fixture,
          new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)),
          new PostgresTopicConceptMappingRepository(curriculum.dataSource()),
          JSON);
    }
  }

  /**
   * Starts a stub progress-api serving W7-C's baseline golden UNCHANGED (every value exactly as committed; no element
   * replaced, flattened or dropped): {@code validResponses[0]} (2 learners, incl. the multi-dimensional {@code tags}
   * value {@code [["a","b"],["c",null]]}) for the first page of 2, {@code validResponses[1]} (learner 3, last page) after learner 2; 403 for a wrong caller or
   * credential, 400 for any other query. Returns the base URL.
   */
  public String startBaselineStub() {
    JsonNode golden = golden();
    return serve(json(golden.get("validResponses").get(0).get("response")), json(golden.get("validResponses").get(1).get("response")));
  }

  private static JsonNode golden() {
    try {
      return JSON.readTree(W7hRepoFiles.read(W7hRepoFiles.BASELINE_GOLDEN));
    } catch (IOException e) {
      throw new IllegalStateException("cannot read the baseline golden", e);
    }
  }

  private static byte[] json(JsonNode node) {
    try {
      return JSON.writeValueAsBytes(node);
    } catch (IOException e) {
      throw new IllegalStateException("cannot serialize a baseline page", e);
    }
  }

  private String serve(byte[] first, byte[] last) {
    try {
      HttpServer stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      stub.createContext(
          HttpProgressBaselineClient.PATH,
          exchange -> {
            stubRequests.incrementAndGet();
            String query = exchange.getRequestURI().getRawQuery();
            boolean authorized =
                "platform-learning".equals(exchange.getRequestHeaders().getFirst("x-service-caller"))
                    && BASELINE_CREDENTIAL.equals(exchange.getRequestHeaders().getFirst("x-service-auth"));
            byte[] body;
            int status;
            if (!authorized) {
              status = 403;
              body = "{}".getBytes(StandardCharsets.UTF_8);
            } else if ("limit=2".equals(query)) {
              status = 200;
              body = first;
            } else if (("limit=2&afterUserId=" + U2).equals(query)) {
              status = 200;
              body = last;
            } else {
              status = 400;
              body = "{}".getBytes(StandardCharsets.UTF_8);
            }
            exchange.sendResponseHeaders(status, body.length);
            try (OutputStream out = exchange.getResponseBody()) {
              out.write(body);
            }
          });
      stub.start();
      stubs.add(stub);
      return "http://127.0.0.1:" + stub.getAddress().getPort();
    } catch (IOException e) {
      throw new IllegalStateException("cannot start the baseline stub", e);
    }
  }

  /** Base properties of every start: foundation DB, auth, and a non-production environment. */
  public Map<String, String> baseProperties(String url, String environment) {
    Map<String, String> p = new LinkedHashMap<>();
    p.put("server.port", "0");
    p.put("spring.datasource.url", url);
    p.put("spring.datasource.username", db.getUsername());
    p.put("spring.datasource.password", db.getPassword());
    p.put("kpss.platform.environment", environment);
    p.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    p.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);
    p.put("kpss.platform.auth.audience", JwksTestFixture.AUDIENCE);
    return p;
  }

  /** Adds one context's runtime datasource keys. */
  public static void context(Map<String, String> p, String context, String url, String role) {
    p.put("kpss.platform." + context + ".datasource.jdbc-url", url);
    p.put("kpss.platform." + context + ".datasource.username", role);
    p.put("kpss.platform." + context + ".datasource.password", PW);
  }

  /** The full Wave 7 composition: learning + preparation + curriculum + account + KE, optionally the backfill. */
  public Map<String, String> composition(String url, String environment, String baselineUrl, String runKey, String backfillRole) {
    Map<String, String> p = baseProperties(url, environment);
    context(p, "learning", url, LEARNING_ROLE);
    context(p, "preparation", url, PREPARATION_ROLE);
    context(p, "curriculum", url, CURRICULUM_ROLE);
    context(p, "account", url, ACCOUNT_ROLE);
    context(p, "knowledgeengine", url, KE_ROLE);
    if (runKey != null) {
      p.put("kpss.platform.learning.backfill.enabled", "true");
      p.put("kpss.platform.learning.backfill.run-key", runKey);
      p.put("kpss.platform.learning.backfill.datasource.jdbc-url", url);
      p.put("kpss.platform.learning.backfill.datasource.username", backfillRole);
      p.put("kpss.platform.learning.backfill.datasource.password", PW);
      p.put("kpss.platform.learning.baseline-client.base-url", baselineUrl);
      p.put("kpss.platform.learning.baseline-client.page-size", "2");
      p.put("KPSS_PLATFORM_LEARNING_BASELINE_CREDENTIAL", BASELINE_CREDENTIAL);
    }
    return p;
  }

  /** Starts the real application with {@code properties} as command-line arguments (highest precedence). */
  public static ConfigurableApplicationContext start(Map<String, String> properties, Class<?>... extraSources) {
    List<String> args = new ArrayList<>();
    properties.forEach((k, v) -> args.add("--" + k + "=" + v));
    List<Class<?>> sources = new ArrayList<>(List.of(PlatformApplication.class, TestBeans.class));
    sources.addAll(List.of(extraSources));
    return new SpringApplicationBuilder(sources.toArray(Class<?>[]::new)).run(args.toArray(String[]::new));
  }

  /**
   * The hermetic JWKS and an in-memory metric reader (no external call, no collector). Deliberately NOT annotated: it
   * sits under the application's component-scan root, so it is registered only as an explicit source of {@link #start}.
   */
  public static class TestBeans {
    private static final JwksTestFixture JWKS = new JwksTestFixture();

    @Bean
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }

  @Override
  public void close() {
    stubs.forEach(stub -> stub.stop(0));
    db.stop();
  }
}
