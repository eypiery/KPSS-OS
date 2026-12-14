package dev.kpssos.platform.app.planner;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.sun.net.httpserver.HttpServer;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.planner.PlannerSchema;
import dev.kpssos.platform.preparation.BaselineTarget;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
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
 * W8-H test harness for the Wave 8 composition ITs (W7-H {@code W7hPlatformStack} precedent): ONE dedicated PostgreSQL
 * 17 container; every context role the composition needs created BEFORE the real committed migrations so V003 / V009 /
 * V011 / V020 provision them; disposable databases migrated up front (so seed rows exist before the application's one-shot
 * backfill runs at startup — the app's own migration step is then a verified no-op); seeding of learners and curriculum
 * v1; a stub planner-api serving W8-C's baseline golden UNCHANGED; programmatic application starts with HIGH-precedence
 * ({@code --key=value}) properties.
 *
 * <p>All credentials are synthetic.
 */
public final class W8hPlatformStack implements AutoCloseable {

  public static final String PLANNER_ROLE = PlannerSchema.RUNTIME_ROLE;
  public static final String PLANNER_BACKFILL_ROLE = PlannerSchema.BACKFILL_ROLE;
  public static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  public static final String PREPARATION_ROLE = "kpss_preparation_app";
  public static final String ACCOUNT_ROLE = "kpss_account_lifecycle_app";
  public static final String PW = "syn_w8h_role_pw"; // synthetic — never a real secret
  public static final String BASELINE_CREDENTIAL = "synthetic-w8h-baseline-credential";
  public static final String CALLER_ID = "platform-planner";

  /** W8-C's baseline golden (served unchanged by the stub). */
  public static final String BASELINE_GOLDEN = "contracts/conformance/planner.get-planner-baseline.v1.golden.json";

  /** The golden's two learners (validResponses[0]): U1 carries every row, U2 none. */
  public static final UUID U1 = UUID.fromString("00000000-0000-4000-8000-0000008c0001");

  public static final UUID U2 = UUID.fromString("00000000-0000-4000-8000-0000008c0002");

  /** The page size the stub answers (the golden's full page holds 2 learners). */
  public static final int PAGE_SIZE = 2;

  static final ObjectMapper JSON = new ObjectMapper();

  private final PostgreSQLContainer<?> db =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine")).withDatabaseName("kpss_platform_w8h").withUsername("w8h_admin").withPassword("w8h_admin_pw");
  private final List<HttpServer> stubs = new ArrayList<>();
  public final AtomicInteger stubRequests = new AtomicInteger();

  public W8hPlatformStack() {
    db.start();
    try (Connection c = DriverManager.getConnection(db.getJdbcUrl(), db.getUsername(), db.getPassword());
        Statement s = c.createStatement()) {
      for (String role : List.of(PLANNER_ROLE, PLANNER_BACKFILL_ROLE, CURRICULUM_ROLE, PREPARATION_ROLE, ACCOUNT_ROLE)) {
        s.execute("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the Wave 8 context roles", e);
    }
  }

  // ---- repository files -------------------------------------------------------------------------------------------

  /** The repository root (the parent of {@code services/}); a missing anchor FAILS, never skips. */
  public static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) {
        return dir;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }

  public static String readRepoFile(String repoRelative) {
    Path file = repoRoot().resolve(repoRelative);
    if (!Files.isRegularFile(file)) throw new IllegalStateException("required repo file missing: " + repoRelative);
    try {
      return Files.readString(file, StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** W8-C's baseline golden as a tree. */
  public static JsonNode golden() {
    try {
      return JSON.readTree(readRepoFile(BASELINE_GOLDEN));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The golden vector named {@code name} among {@code validResponses}. */
  public static JsonNode validResponse(String name) {
    for (JsonNode v : golden().get("validResponses")) {
      if (name.equals(v.get("name").asText())) return v;
    }
    throw new IllegalStateException("golden validResponses has no vector " + name);
  }

  // ---- databases --------------------------------------------------------------------------------------------------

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

  public String adminUser() {
    return db.getUsername();
  }

  public String adminPassword() {
    return db.getPassword();
  }

  public HikariDataSource adminPool(String url) {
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

  public List<String> strings(String url, String sql, Object... params) {
    try (Connection c = DriverManager.getConnection(url, db.getUsername(), db.getPassword());
        PreparedStatement s = c.prepareStatement(sql)) {
      for (int i = 0; i < params.length; i++) s.setObject(i + 1, params[i]);
      List<String> out = new ArrayList<>();
      try (var rs = s.executeQuery()) {
        while (rs.next()) out.add(rs.getString(1));
      }
      return out;
    } catch (Exception e) {
      throw new IllegalStateException("admin query failed: " + sql, e);
    }
  }

  /**
   * U1: active standing + a valid KPSS v1 migrated baseline Preparation (attributed). U2: active standing and NO migrated
   * baseline Preparation (rejected {@code NO_BASELINE}).
   */
  public void seedLearners(String url) {
    BaselineTarget t = BaselineTarget.KPSS_V1;
    for (UUID user : List.of(U1, U2)) {
      exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
    }
    UUID prep = t.baselinePreparationId(U1);
    exec(
        url,
        "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from)"
            + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), ?)",
        prep.toString(), U1.toString(), t.examVersionId().toString(), t.curriculumVersionId().toString(), t.migratedFrom());
    exec(
        url,
        "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at) VALUES (?::uuid, ?::uuid, 'migration_baseline', ?, now())",
        U1.toString(), prep.toString(), t.migratedFrom());
  }

  /** The curriculum runtime pool on {@code url}. */
  public ContextBoundDataSource curriculumPool(String url) {
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec("curriculum-registry", url, "curriculum_registry", CURRICULUM_ROLE, PW, 2));
  }

  /** Publishes curriculum v1 (the KPSS v1 pin the attributed learner resolves topic keys against). */
  public void publishV1(String url) {
    try (ContextBoundDataSource curriculum = curriculumPool(url)) {
      new CurriculumPublicationService(new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)), new CanonicalJsonCurriculumSource(JSON))
          .importFromLegacySource("w8h-it");
    }
  }

  // ---- the stub planner-api ---------------------------------------------------------------------------------------

  /**
   * Starts a stub planner-api serving W8-C's baseline golden UNCHANGED: {@code validResponses} "full-page-…" (U1 + U2,
   * cursor U2) for {@code limit=2}, "empty-last-page" for {@code limit=2&afterUserId=<U2>}; 403 for a wrong caller or
   * credential (the ceiling), 400 for any other query. Returns the base URL.
   */
  public String startBaselineStub() {
    byte[] first = json(validResponse("full-page-with-t22-oversize-and-raw-text-rows").get("response"));
    byte[] last = json(validResponse("empty-last-page").get("response"));
    try {
      HttpServer stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
      stub.createContext(
          HttpPlannerBaselineClient.PATH,
          exchange -> {
            stubRequests.incrementAndGet();
            String query = exchange.getRequestURI().getRawQuery();
            boolean authorized =
                CALLER_ID.equals(exchange.getRequestHeaders().getFirst("x-service-caller"))
                    && BASELINE_CREDENTIAL.equals(exchange.getRequestHeaders().getFirst("x-service-auth"));
            byte[] body;
            int status;
            if (!authorized) {
              status = 403;
              body = "{}".getBytes(StandardCharsets.UTF_8);
            } else if (("limit=" + PAGE_SIZE).equals(query)) {
              status = 200;
              body = first;
            } else if (("limit=" + PAGE_SIZE + "&afterUserId=" + U2).equals(query)) {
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

  private static byte[] json(JsonNode node) {
    try {
      return JSON.writeValueAsBytes(node);
    } catch (IOException e) {
      throw new IllegalStateException("cannot serialize a baseline page", e);
    }
  }

  // ---- application starts -----------------------------------------------------------------------------------------

  /** Base properties of every start: foundation DB, auth, and the given environment. */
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

  /** The full Wave 8 composition (planner + preparation + curriculum + account), optionally the operator backfill. */
  public Map<String, String> composition(String url, String environment, String baselineUrl, String runKey, String backfillRole) {
    Map<String, String> p = baseProperties(url, environment);
    context(p, "planner", url, PLANNER_ROLE);
    context(p, "preparation", url, PREPARATION_ROLE);
    context(p, "curriculum", url, CURRICULUM_ROLE);
    context(p, "account", url, ACCOUNT_ROLE);
    if (runKey != null) {
      p.put("kpss.platform.planner.backfill.enabled", "true");
      p.put("kpss.platform.planner.backfill.run-key", runKey);
      p.put("kpss.platform.planner.backfill.datasource.jdbc-url", url);
      p.put("kpss.platform.planner.backfill.datasource.username", backfillRole);
      p.put("kpss.platform.planner.backfill.datasource.password", PW);
      p.put("kpss.platform.planner.baseline-client.base-url", baselineUrl);
      p.put("kpss.platform.planner.baseline-client.page-size", String.valueOf(PAGE_SIZE));
      p.put("kpss.platform.planner.baseline-client.credential", BASELINE_CREDENTIAL);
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
   * The hermetic JWKS and an in-memory metric reader (no external call, no collector). Deliberately NOT annotated: it sits
   * under the application's component-scan root, so it is registered only as an explicit source of {@link #start}.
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
