package dev.kpssos.platform.app.assessment.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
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
 * W9-H harness for the backfill composition ITs (the W7-H {@code W7hPlatformStack} form, kept inside the W9-H package):
 * ONE dedicated PostgreSQL 17 container; the Assessment, Account and Curriculum roles created BEFORE the real committed
 * migrations so V003 / V009 / V021 grant them; disposable databases migrated up front; Account standings and Curriculum
 * v1 seeding; a stub exams-api serving a fixed keyset page sequence ({@code limit=L}, then {@code
 * limit=L&afterUserId=<cursor>}; 403 for a wrong caller or credential, 400 for any other query); and programmatic
 * application starts with HIGH-precedence ({@code --key=value}) properties. All credentials are synthetic.
 */
public final class W9hPlatformStack implements AutoCloseable {

  public static final String ASSESSMENT_ROLE = AssessmentSchema.RUNTIME_ROLE;
  public static final String ASSESSMENT_GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  public static final String ASSESSMENT_BACKFILL_ROLE = AssessmentSchema.BACKFILL_ROLE;
  public static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  public static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  public static final String PW = "syn_w9h_role_pw"; // synthetic — never a real secret
  public static final String BASELINE_CREDENTIAL = "synthetic-w9h-baseline-credential";

  static final ObjectMapper JSON = new ObjectMapper();

  private final PostgreSQLContainer<?> db =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine")).withDatabaseName("kpss_platform_w9h").withUsername("w9h_admin").withPassword("w9h_admin_pw");
  private final List<HttpServer> stubs = new ArrayList<>();
  public final AtomicInteger stubRequests = new AtomicInteger();

  public W9hPlatformStack() {
    db.start();
    try (Connection c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
        Statement s = c.createStatement()) {
      for (String role : List.of(ASSESSMENT_ROLE, ASSESSMENT_GRADER_ROLE, ASSESSMENT_BACKFILL_ROLE, CURRICULUM_ROLE, ACCOUNT_ROLE)) {
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the W9-H context roles", e);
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

  HikariDataSource adminPool(String url) {
    HikariConfig config = new HikariConfig();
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

  /** An active Account standing for each user (materialization ELIGIBLE). */
  public void seedActiveStanding(String url, List<UUID> users) {
    for (UUID user : users) {
      exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
    }
  }

  /** Publishes Curriculum v1 (the KPSS_V1 curriculum version the legacy id map is built from). */
  public void publishCurriculumV1(String url) {
    try (ContextBoundDataSource curriculum = ContextBoundDataSource.create(new ContextBoundDataSource.Spec("curriculum-registry", url, "curriculum_registry", CURRICULUM_ROLE, PW, 2))) {
      new CurriculumPublicationService(new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)), new CanonicalJsonCurriculumSource(JSON))
          .importFromLegacySource("w9h-it");
    }
  }

  /**
   * Starts a stub exams-api serving {@code pages} in order for page size {@code limit}: page 0 for {@code limit=L},
   * page i for {@code limit=L&afterUserId=<nextAfterUserId of page i-1>}. Returns the base URL.
   */
  public String startBaselineStub(List<JsonNode> pages, int limit) {
    Map<String, byte[]> byQuery = new LinkedHashMap<>();
    String query = "limit=" + limit;
    for (JsonNode page : pages) {
      try {
        byQuery.put(query, JSON.writeValueAsBytes(page));
      } catch (IOException e) {
        throw new IllegalStateException("cannot serialize a baseline page", e);
      }
      JsonNode next = page.get("nextAfterUserId");
      if (next == null || next.isNull()) break;
      query = "limit=" + limit + "&afterUserId=" + next.asText();
    }
    try {
      HttpServer stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      stub.createContext(
          HttpHistoricalBaselineClient.PATH,
          exchange -> {
            stubRequests.incrementAndGet();
            boolean authorized =
                "platform-assessment".equals(exchange.getRequestHeaders().getFirst("x-service-caller"))
                    && BASELINE_CREDENTIAL.equals(exchange.getRequestHeaders().getFirst("x-service-auth"));
            byte[] body = byQuery.get(exchange.getRequestURI().getRawQuery());
            int status = !authorized ? 403 : body == null ? 400 : 200;
            if (status != 200) body = "{}".getBytes(StandardCharsets.UTF_8);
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

  /** Base properties of every start: foundation DB, auth, and the environment. */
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

  /** Adds one datasource's keys ({@code <prefix>.jdbc-url / username / password}). */
  public static void datasource(Map<String, String> p, String prefix, String url, String role) {
    p.put(prefix + ".jdbc-url", url);
    p.put(prefix + ".username", role);
    p.put(prefix + ".password", PW);
  }

  /**
   * The backfill composition: Assessment (runtime + backfill pools), Account and Curriculum wired, the backfill switch on
   * with {@code runKey}, the client pointed at {@code baselineUrl} with page size {@code pageSize}.
   */
  public Map<String, String> backfill(String url, String environment, String baselineUrl, String runKey, int pageSize) {
    Map<String, String> p = baseProperties(url, environment);
    datasource(p, "kpss.platform.assessment.datasource", url, ASSESSMENT_ROLE);
    datasource(p, "kpss.platform.assessment.backfill-datasource", url, ASSESSMENT_BACKFILL_ROLE);
    datasource(p, "kpss.platform.account.datasource", url, ACCOUNT_ROLE);
    datasource(p, "kpss.platform.curriculum.datasource", url, CURRICULUM_ROLE);
    p.put("kpss.platform.assessment.backfill.enabled", "true");
    p.put("kpss.platform.assessment.backfill.run-key", runKey);
    p.put("kpss.platform.assessment.baseline-client.base-url", baselineUrl);
    p.put("kpss.platform.assessment.baseline-client.page-size", String.valueOf(pageSize));
    p.put("kpss.platform.assessment.baseline-client.credential", BASELINE_CREDENTIAL);
    return p;
  }

  /** Starts the real application with {@code properties} as command-line arguments (highest precedence). */
  public static ConfigurableApplicationContext start(Map<String, String> properties) {
    List<String> args = new ArrayList<>();
    properties.forEach((k, v) -> args.add("--" + k + "=" + v));
    return new SpringApplicationBuilder(PlatformApplication.class, TestBeans.class).run(args.toArray(String[]::new));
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
