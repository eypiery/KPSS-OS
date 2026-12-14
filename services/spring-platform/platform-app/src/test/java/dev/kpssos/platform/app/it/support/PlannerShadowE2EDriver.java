package dev.kpssos.platform.app.it.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.planner.CurriculumTopicResolutionAdapter;
import dev.kpssos.platform.app.planner.MigratedPreparationPlannerAdapter;
import dev.kpssos.platform.app.planner.PlannerBackfillRunner;
import dev.kpssos.platform.app.planner.W8hPlatformStack;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.planner.PlannerProperties;
import dev.kpssos.platform.planner.application.PlannerFactApplier;
import dev.kpssos.platform.planner.backfill.PlannerBackfillSummary;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.shadow.PlannerBackboneReader;
import dev.kpssos.platform.planner.shadow.PlannerShadowConsumer;
import dev.kpssos.platform.planner.shadow.PlannerShadowResult;
import dev.kpssos.platform.preparation.BaselineTarget;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * W8-X — the SPRING half of the cross-runtime Planner shadow e2e ({@code src/test/w8-planner-shadow-e2e.test.ts},
 * WAVE8_EXECUTION_BRIEF §4 W8-X). A TEST-ONLY long-running child process launched by Node with platform-app's recorded
 * test classpath ({@code target/w8k/classpath.txt}); the {@code CrossRuntimeNode} protocol mirrored (Node drives Java):
 * ONE {@code XRT-READY <json>} line, then one JSON command per stdin line answered by ONE {@code XRT-RESULT <json>} line.
 * Every other output of this JVM (Spring, Testcontainers, structured logs) goes to stderr, so the protocol stream carries
 * nothing else.
 *
 * <p>It owns ONE disposable PostgreSQL 17 container (W8-H's {@link W8hPlatformStack}: every context role created before
 * the REAL committed migrations V001..V020). Node creates its own databases in the same container (planner-api, the Node
 * event backbone, read-api L4, progress / exams / analytics) from the announced admin URL. Commands:
 *
 * <ul>
 *   <li>{@code provision {attributed, noBaseline, ineligible}} — one platform database migrated with V001..V020 and
 *       curriculum v1 published; attributed learners get active standing, the KPSS v1 migrated baseline Preparation, its
 *       legacy map row and selected pointer; {@code noBaseline} gets active standing and no Preparation; {@code
 *       ineligible} gets {@code pending_deletion} standing. Plus one platform backbone database whose {@code
 *       platform_event_backbone} the REAL foundation {@link PostgresEventBackbone} creates, read by the shadow consumer
 *       and parity CLI through a narrow SELECT-only role;
 *   <li>{@code startApp {baselineUrl?, runKey?, http?}} — the REAL platform application (full Wave 8 composition,
 *       environment {@code test}) on the platform database; with {@code runKey} W8-H's {@link PlannerBackfillRunner}
 *       runs at startup against the REAL planner-api baseline route at {@code baselineUrl}; with {@code http} it listens
 *       on the one fixed loopback port announced in READY (so read-api's platform source survives an application restart);
 *   <li>{@code stopApp};
 *   <li>{@code token {userId}} — the delegated end-user JWT (test JWKS);
 *   <li>{@code drain {maxPasses}} / {@code drainOnce {passes}} — W8-F's deliberately unwired shadow consumer, assembled
 *       here as an operator entry point would ({@link PlannerShadowConsumer#create} with the configured hold bound, over
 *       the running application's Planner runtime DataSource, W8-E's JDBC stores, W8-F's {@link PlannerFactApplier} and
 *       W8-H's two adapters taken from that application's context), drained to quiescence or for an exact number of
 *       passes;
 *   <li>{@code shutdown}.
 * </ul>
 *
 * The parity report is NOT made here: the e2e runs W8-K's operator entry point {@code PlannerParityCli} through {@code
 * scripts/planner/run-parity.ts}. Synthetic identifiers and passwords only; nothing here touches a non-local database.
 */
public final class PlannerShadowE2EDriver {

  static final String PLATFORM_DB = "w8x_platform";
  static final String BACKBONE_DB = "w8x_platform_backbone";
  static final String READER_ROLE = "kpss_w8x_backbone_reader";
  static final String READER_PW = "syn_w8x_backbone_reader_pw"; // synthetic — never a real secret
  /** Stage-1 pair credentials of the two Spring callers the e2e uses (synthetic). */
  static final String CORE_CREDENTIAL = "synthetic-w8x-core-to-platform-credential";
  static final String READ_API_CREDENTIAL = "synthetic-w8x-read-api-to-platform-credential";
  static final int DRAIN_BATCH = 500;
  private static final Pattern UUID_RE = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final ObjectMapper JSON = new ObjectMapper();

  private final W8hPlatformStack stack;
  private final int httpPort;
  private String platformUrl;
  private String backboneJdbc;
  private HikariDataSource backboneReader;
  private ConfigurableApplicationContext app;
  private PlannerShadowConsumer consumer;

  private PlannerShadowE2EDriver() throws Exception {
    this.stack = new W8hPlatformStack();
    try (ServerSocket probe = new ServerSocket(0, 0, InetAddress.getLoopbackAddress())) {
      this.httpPort = probe.getLocalPort();
    }
  }

  public static void main(String[] args) throws Exception {
    // the protocol stream is the real stdout; everything else this JVM prints goes to stderr
    PrintStream protocol = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
    System.setOut(System.err);
    PlannerShadowE2EDriver driver = new PlannerShadowE2EDriver();
    try {
      protocol.println("XRT-READY " + JSON.writeValueAsString(driver.ready()));
      BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
      for (String line = in.readLine(); line != null; line = in.readLine()) {
        if (line.isBlank()) {
          continue;
        }
        JsonNode command = JSON.readTree(line);
        ObjectNode result;
        try {
          result = driver.handle(command);
          result.put("ok", true);
        } catch (RuntimeException failure) {
          failure.printStackTrace(System.err);
          result = JSON.createObjectNode();
          result.put("ok", false);
          result.put("error", describe(failure));
        }
        protocol.println("XRT-RESULT " + JSON.writeValueAsString(result));
        if ("shutdown".equals(command.path("cmd").asText())) {
          break;
        }
      }
    } finally {
      driver.close();
    }
    System.exit(0);
  }

  private static String describe(Throwable failure) {
    StringBuilder b = new StringBuilder();
    for (Throwable t = failure; t != null && b.length() < 4000; t = t.getCause()) {
      if (b.length() > 0) b.append(" <- ");
      b.append(t.getClass().getSimpleName()).append(": ").append(t.getMessage());
      if (t.getCause() == t) break;
    }
    return b.toString();
  }

  private ObjectNode ready() {
    ObjectNode r = JSON.createObjectNode();
    r.put("adminUrl", postgresUrl("postgres"));
    r.put("springBaseUrl", "http://127.0.0.1:" + httpPort);
    r.put("coreCredential", CORE_CREDENTIAL);
    r.put("readApiCredential", READ_API_CREDENTIAL);
    r.put("baselineCredential", W8hPlatformStack.BASELINE_CREDENTIAL);
    r.put("plannerRole", W8hPlatformStack.PLANNER_ROLE);
    r.put("rolePassword", W8hPlatformStack.PW);
    r.put("backboneReaderRole", READER_ROLE);
    r.put("backboneReaderPassword", READER_PW);
    r.put("consumer", PlannerShadowConsumer.CONSUMER_NAME);
    return r;
  }

  private String postgresUrl(String database) {
    return CrossRuntimeNode.postgresUrl(stack.urlOf(database), stack.adminUser(), stack.adminPassword());
  }

  private static String stripQuery(String jdbcUrl) {
    int q = jdbcUrl.indexOf('?');
    return q < 0 ? jdbcUrl : jdbcUrl.substring(0, q);
  }

  ObjectNode handle(JsonNode c) {
    String cmd = c.path("cmd").asText();
    return switch (cmd) {
      case "provision" -> provision(c);
      case "startApp" -> startApp(c);
      case "stopApp" -> stopApp();
      case "token" -> {
        ObjectNode r = JSON.createObjectNode();
        r.put("token", TestBeans.JWKS.validToken(UUID.fromString(uuid(c.path("userId").asText()))));
        yield r;
      }
      case "drain" -> drain(Math.max(1, c.path("maxPasses").asInt(60)));
      case "drainOnce" -> drainPasses(Math.max(1, c.path("passes").asInt(1)));
      case "shutdown" -> JSON.createObjectNode();
      default -> throw new IllegalArgumentException("unknown command " + cmd);
    };
  }

  private static String uuid(String value) {
    if (!UUID_RE.matcher(value).matches()) throw new IllegalArgumentException("not a lower-case uuid: " + value);
    return value;
  }

  private static List<UUID> uuidList(JsonNode array, String field) {
    List<UUID> out = new ArrayList<>();
    for (JsonNode n : array) {
      out.add(UUID.fromString(uuid(n.asText())));
    }
    if (out.isEmpty()) throw new IllegalArgumentException(field + " must not be empty");
    return out;
  }

  // ------------------------------------------------------------------------------------------------ provision

  private ObjectNode provision(JsonNode c) {
    if (platformUrl != null) throw new IllegalStateException("already provisioned");
    List<UUID> attributed = uuidList(c.path("attributed"), "attributed");
    List<UUID> noBaseline = uuidList(c.path("noBaseline"), "noBaseline");
    List<UUID> ineligible = uuidList(c.path("ineligible"), "ineligible");

    platformUrl = stack.migratedDatabase(PLATFORM_DB);
    stack.publishV1(platformUrl);
    seedPlatformLearners(platformUrl, attributed, noBaseline, ineligible);

    stack.exec(stack.urlOf("postgres"), "CREATE DATABASE " + BACKBONE_DB);
    backboneJdbc = stack.urlOf(BACKBONE_DB);
    try (HikariDataSource admin = stack.adminPool(backboneJdbc)) {
      new PostgresEventBackbone(admin, JSON); // ensureSchema(): the REAL platform_event_backbone table
    }
    stack.exec(backboneJdbc, "CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    stack.exec(backboneJdbc, "GRANT CONNECT ON DATABASE " + BACKBONE_DB + " TO " + READER_ROLE);
    stack.exec(backboneJdbc, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    stack.exec(backboneJdbc, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    HikariConfig rc = new HikariConfig();
    rc.setJdbcUrl(backboneJdbc);
    rc.setUsername(READER_ROLE);
    rc.setPassword(READER_PW);
    rc.setMaximumPoolSize(2);
    rc.setConnectionTimeout(5_000);
    rc.setReadOnly(true);
    backboneReader = new HikariDataSource(rc);

    ObjectNode out = JSON.createObjectNode();
    out.put("plannerJdbcUrl", stripQuery(platformUrl));
    out.put("plannerPostgresUrl", postgresUrl(PLATFORM_DB));
    out.put("backboneJdbcUrl", stripQuery(backboneJdbc));
    out.put("backboneUrl", postgresUrl(BACKBONE_DB));
    return out;
  }

  private void seedPlatformLearners(String url, List<UUID> attributed, List<UUID> noBaseline, List<UUID> ineligible) {
    BaselineTarget t = BaselineTarget.KPSS_V1;
    for (UUID user : attributed) {
      UUID prep = t.baselinePreparationId(user);
      stack.exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
      stack.exec(
          url,
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), ?)",
          prep.toString(), user.toString(), t.examVersionId().toString(), t.curriculumVersionId().toString(), t.migratedFrom());
      stack.exec(
          url,
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at)"
              + " VALUES (?::uuid, ?::uuid, 'migration_baseline', ?, now())",
          user.toString(), prep.toString(), t.migratedFrom());
      stack.exec(url, "INSERT INTO preparation.selected_preparation (user_id, preparation_id) VALUES (?::uuid, ?::uuid)", user.toString(), prep.toString());
    }
    for (UUID user : noBaseline) {
      stack.exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
    }
    for (UUID user : ineligible) {
      stack.exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'pending_deletion', 1)", user.toString());
    }
  }

  // ------------------------------------------------------------------------------------------------ applications

  private ObjectNode startApp(JsonNode c) {
    if (platformUrl == null) throw new IllegalStateException("not provisioned");
    if (app != null) throw new IllegalStateException("platform application is already running");
    String runKey = c.hasNonNull("runKey") ? c.get("runKey").asText() : null;
    String baselineUrl = c.hasNonNull("baselineUrl") ? c.get("baselineUrl").asText() : null;
    if (runKey != null && baselineUrl == null) throw new IllegalArgumentException("a backfill run needs baselineUrl");
    boolean http = c.path("http").asBoolean(false);

    Map<String, String> p = stack.composition(platformUrl, "test", baselineUrl, runKey, W8hPlatformStack.PLANNER_BACKFILL_ROLE);
    p.put("server.port", http ? String.valueOf(httpPort) : "0");
    p.put("server.address", "127.0.0.1");
    p.put("kpss.platform.workload.caller-registry-json", "{\"core\":\"" + CORE_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\"}");
    // share the container's 100 connections cleanly with the Node owners: small, lazily filled pools
    p.put("spring.datasource.hikari.maximum-pool-size", "2");
    p.put("spring.datasource.hikari.minimum-idle", "0");
    for (String context : List.of("planner", "planner.backfill", "preparation", "curriculum", "account")) {
      p.put("kpss.platform." + context + ".datasource.max-pool-size", "2");
    }
    List<String> args = new ArrayList<>();
    p.forEach((k, val) -> args.add("--" + k + "=" + val));
    app = new SpringApplicationBuilder(PlatformApplication.class, TestBeans.class).run(args.toArray(String[]::new));

    ObjectNode r = JSON.createObjectNode();
    r.put("http", http);
    if (runKey != null) {
      PlannerBackfillSummary s = app.getBean(PlannerBackfillRunner.class).lastSummary();
      if (s != null) {
        ObjectNode summary = r.putObject("backfillSummary");
        summary.put("runKey", s.runKey());
        summary.put("alreadyCompleted", s.alreadyCompleted());
        summary.put("imported", s.imported());
        summary.put("skipped", s.skipped());
        summary.put("mirrorRowsWritten", s.mirrorRowsWritten());
        summary.put("sealedRecordsWritten", s.sealedRecordsWritten());
        summary.put("unmapped", s.unmapped());
        ObjectNode rejected = summary.putObject("rejected");
        s.rejected().forEach((reason, count) -> rejected.put(reason.name(), count));
      }
    }
    return r;
  }

  private ObjectNode stopApp() {
    consumer = null;
    ConfigurableApplicationContext current = app;
    app = null;
    if (current != null) current.close();
    ObjectNode r = JSON.createObjectNode();
    r.put("stopped", current != null);
    return r;
  }

  // ------------------------------------------------------------------------------------------------ shadow consumer

  /** W8-F's consumer, assembled once from the running application's own beans (never wired by the application). */
  private PlannerShadowConsumer consumer() {
    if (consumer != null) return consumer;
    if (app == null) throw new IllegalStateException("no application runs (start it first)");
    if (backboneReader == null) throw new IllegalStateException("not provisioned");
    ContextBoundDataSource runtime = app.getBean("plannerDataSource", ContextBoundDataSource.class);
    MigratedPreparationPlannerAdapter preparations = app.getBean(MigratedPreparationPlannerAdapter.class);
    CurriculumTopicResolutionAdapter topics = app.getBean(CurriculumTopicResolutionAdapter.class);
    PlannerProperties properties = app.getBean(PlannerProperties.class);
    PlannerStores stores = PlannerStores.over(runtime.dataSource());
    PlannerFactApplier applier = PlannerFactApplier.over(stores, preparations, topics, Clock.systemUTC());
    consumer = PlannerShadowConsumer.create(new PlannerBackboneReader(backboneReader), runtime, applier, stores.shadowCursors(), properties.shadow());
    return consumer;
  }

  private ObjectNode drain(int maxPasses) {
    PlannerShadowConsumer c = consumer();
    return result(c, c.drainToQuiescence(DRAIN_BATCH, maxPasses));
  }

  private ObjectNode drainPasses(int passes) {
    PlannerShadowConsumer c = consumer();
    int[] sums = new int[12];
    boolean rescan = false;
    PlannerShadowResult last = null;
    for (int i = 0; i < passes; i++) {
      last = c.drainOnce(DRAIN_BATCH);
      int[] r = counters(last);
      for (int k = 0; k < sums.length; k++) sums[k] += r[k];
      rescan |= last.rescanScheduled();
    }
    ObjectNode total = result(c, last);
    for (int k = 0; k < NAMES.length; k++) total.put(NAMES[k], sums[k]);
    total.put("rescanScheduled", rescan);
    total.put("passes", passes);
    return total;
  }

  private static final String[] NAMES = {
    "examined", "applied", "duplicates", "snapshotCovered", "held", "incidents", "haltedSkipped", "notReady",
    "sealedRecords", "postSealChanges", "unattributable", "failed"
  };

  private static int[] counters(PlannerShadowResult r) {
    return new int[] {
      r.examined(), r.applied(), r.duplicates(), r.snapshotCovered(), r.held(), r.incidents(), r.haltedSkipped(), r.notReady(),
      r.sealedRecords(), r.postSealChanges(), r.unattributable(), r.failed()
    };
  }

  private static ObjectNode result(PlannerShadowConsumer c, PlannerShadowResult r) {
    ObjectNode out = JSON.createObjectNode();
    int[] values = counters(r);
    for (int k = 0; k < NAMES.length; k++) out.put(NAMES[k], values[k]);
    out.put("rescanScheduled", r.rescanScheduled());
    out.put("backlog", c.backlog());
    out.put("pending", c.pendingCount());
    out.put("consumer", c.consumerName());
    return out;
  }

  // ------------------------------------------------------------------------------------------------ cleanup

  private void close() {
    try {
      stopApp();
    } catch (RuntimeException ignored) {
      // best effort: the container goes with the JVM
    }
    if (backboneReader != null) backboneReader.close();
    stack.close();
  }

  /**
   * The hermetic JWKS (its private key mints the delegated tokens of {@code token}) and an in-memory metric reader.
   * Deliberately NOT annotated: it sits under the application's component-scan root, so it is registered only as an
   * explicit source of {@code startApp}.
   */
  public static class TestBeans {
    static final JwksTestFixture JWKS = new JwksTestFixture();

    /**
     * PRIMARY: the foundation's remote {@code jwkSource} is a {@code @ConditionalOnMissingBean} of a regular configuration
     * evaluated before this explicit source is parsed, so both exist; the verifier must get this one.
     */
    @Bean
    @Primary
    JWKSource<SecurityContext> testJwkSource() {
      return JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }
}
