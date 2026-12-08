package dev.kpssos.platform.app.it.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.learning.CurriculumConceptResolutionAdapter;
import dev.kpssos.platform.app.learning.MigratedPreparationAdapter;
import dev.kpssos.platform.app.learning.SyntheticMappingFixtureLoader;
import dev.kpssos.platform.app.learning.W7hPlatformStack;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.learning.LearningProperties;
import dev.kpssos.platform.learning.application.LearningOperationService;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.learning.shadow.LearningBackboneReader;
import dev.kpssos.platform.learning.shadow.LearningShadowConsumer;
import dev.kpssos.platform.learning.shadow.LearningShadowResult;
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
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * W7-X — the SPRING half of the cross-runtime Learning shadow e2e ({@code src/test/w7-learning-shadow-e2e.test.ts},
 * WAVE7_EXECUTION_BRIEF §4 W7-X). A TEST-ONLY long-running child process launched by Node with platform-app's recorded
 * test classpath ({@code target/w7k/classpath.txt}); the {@code CrossRuntimeNode} protocol mirrored (Node drives Java):
 * ONE {@code XRT-READY <json>} line, then one JSON command per stdin line answered by ONE {@code XRT-RESULT <json>} line.
 * Every other output of this JVM (Spring, Testcontainers, the platform's structured logs) goes to stderr, so the protocol
 * stream carries nothing else.
 *
 * <p>It owns ONE disposable PostgreSQL 17 container (W7-H's {@link W7hPlatformStack}: every context role created before
 * the REAL committed migrations V001..V019). Node creates its own databases in the same container (progress-api, the Node
 * event backbone, read-api L4, planner / exams / analytics) from the announced admin URL. Commands:
 *
 * <ul>
 *   <li>{@code provision {learners}} — three platform databases migrated with the real migrations, identical except for
 *       the curriculum mapping state: {@code READY} (W7-D2 fixture (a) sealed through W7-H's {@link
 *       SyntheticMappingFixtureLoader} with its KE concepts), {@code NOT_READY} (fixture (b) sealed: sealed but not ready)
 *       and {@code UNSEALED} (curriculum v1 published, no mapping). Each seeded learner gets, in every database, an
 *       {@code active} Account Lifecycle standing (so {@code MaterializationEligibilityQuery} answers ELIGIBLE), the KPSS v1
 *       migrated baseline Preparation, its legacy map row and its selected pointer. Plus one platform backbone database
 *       whose {@code platform_event_backbone} the REAL foundation {@link PostgresEventBackbone} creates, read by the
 *       consumers through a narrow SELECT-only role;
 *   <li>{@code fixture} — W7-D2's fixtures (a) and (b) as the e2e needs them (topic keys, derived topic ids, concepts);
 *   <li>{@code startApp {variant, baselineUrl?, runKey?, http}} — the REAL platform application (full Wave 7 composition,
 *       environment {@code test}) on one database; with {@code runKey} W7-H's backfill {@code ApplicationRunner} runs at
 *       startup against the REAL progress-api baseline route at {@code baselineUrl}; with {@code http} it listens on the
 *       one fixed loopback port announced in READY (so read-api's platform source survives an application restart);
 *   <li>{@code stopApp {variant}};
 *   <li>{@code token {userId}} — the delegated end-user JWT the selected-Preparation route verifies (test JWKS);
 *   <li>{@code drain {variant, maxPasses}} / {@code drainOnce {variant, passes}} — W7-F's deliberately unwired shadow
 *       consumer, assembled here as an operator entry point would ({@link LearningShadowConsumer#create} with the
 *       configured hold bound, over the running application's Learning runtime DataSource, W7-E's JDBC stores, W7-F's
 *       {@link LearningOperationService} and W7-H's two adapters taken from that application's context), drained to
 *       quiescence or for an exact number of passes;
 *   <li>{@code shutdown}.
 * </ul>
 *
 * The parity report is NOT made here: the e2e runs W7-K's operator entry point {@code LearningParityCli} through {@code
 * scripts/learning/run-parity.ts}. Synthetic identifiers and passwords only; nothing here touches a non-local database.
 */
public final class LearningShadowE2EDriver {

  static final String READER_ROLE = "kpss_w7x_backbone_reader";
  static final String READER_PW = "syn_w7x_backbone_reader_pw"; // synthetic — never a real secret
  static final String BACKBONE_DB = "w7x_platform_backbone";
  /** Stage-1 pair credentials of the two Spring callers the e2e uses (synthetic). */
  static final String CORE_CREDENTIAL = "synthetic-w7x-core-to-platform-credential";
  static final String READ_API_CREDENTIAL = "synthetic-w7x-read-api-to-platform-credential";
  static final int DRAIN_BATCH = 500;
  private static final Pattern UUID_RE = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
  private static final ObjectMapper JSON = new ObjectMapper();

  /** The three platform databases (identical but for the curriculum mapping state). */
  enum Variant {
    READY("w7x_ready"),
    NOT_READY("w7x_not_ready"),
    UNSEALED("w7x_unsealed");

    final String database;

    Variant(String database) {
      this.database = database;
    }
  }

  private final W7hPlatformStack stack;
  private final String adminUser;
  private final String adminPassword;
  private final int httpPort;
  private final Map<Variant, String> databases = new EnumMap<>(Variant.class);
  private final Map<Variant, ConfigurableApplicationContext> apps = new EnumMap<>(Variant.class);
  private final Map<Variant, LearningShadowConsumer> consumers = new EnumMap<>(Variant.class);
  private String backboneJdbc;
  private HikariDataSource backboneReader;

  private LearningShadowE2EDriver() throws Exception {
    this.stack = new W7hPlatformStack();
    try (HikariDataSource admin = stack.adminPool(stack.urlOf("postgres"))) {
      this.adminUser = admin.getUsername();
      this.adminPassword = admin.getPassword();
    }
    try (ServerSocket probe = new ServerSocket(0, 0, InetAddress.getLoopbackAddress())) {
      this.httpPort = probe.getLocalPort();
    }
  }

  public static void main(String[] args) throws Exception {
    // the protocol stream is the real stdout; everything else this JVM prints goes to stderr
    PrintStream protocol = new PrintStream(new FileOutputStream(FileDescriptor.out), true, StandardCharsets.UTF_8);
    System.setOut(System.err);
    LearningShadowE2EDriver driver = new LearningShadowE2EDriver();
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
    r.put("baselineCredential", W7hPlatformStack.BASELINE_CREDENTIAL);
    r.put("learningRole", W7hPlatformStack.LEARNING_ROLE);
    r.put("curriculumRole", W7hPlatformStack.CURRICULUM_ROLE);
    r.put("keRole", W7hPlatformStack.KE_ROLE);
    r.put("rolePassword", W7hPlatformStack.PW);
    r.put("consumer", LearningShadowConsumer.CONSUMER_NAME);
    return r;
  }

  private String postgresUrl(String database) {
    return CrossRuntimeNode.postgresUrl(stack.urlOf(database), adminUser, adminPassword);
  }

  private static String stripQuery(String jdbcUrl) {
    int q = jdbcUrl.indexOf('?');
    return q < 0 ? jdbcUrl : jdbcUrl.substring(0, q);
  }

  ObjectNode handle(JsonNode c) {
    String cmd = c.path("cmd").asText();
    return switch (cmd) {
      case "provision" -> provision(c);
      case "fixture" -> fixture();
      case "startApp" -> startApp(c);
      case "stopApp" -> stopApp(variant(c));
      case "token" -> {
        ObjectNode r = JSON.createObjectNode();
        r.put("token", TestBeans.JWKS.validToken(UUID.fromString(uuid(c.path("userId").asText()))));
        yield r;
      }
      case "drain" -> drain(variant(c), Math.max(1, c.path("maxPasses").asInt(60)));
      case "drainOnce" -> drainPasses(variant(c), Math.max(1, c.path("passes").asInt(1)));
      case "shutdown" -> JSON.createObjectNode();
      default -> throw new IllegalArgumentException("unknown command " + cmd);
    };
  }

  private static Variant variant(JsonNode c) {
    return Variant.valueOf(c.path("variant").asText("").toUpperCase(Locale.ROOT));
  }

  private static String uuid(String value) {
    if (!UUID_RE.matcher(value).matches()) throw new IllegalArgumentException("not a lower-case uuid");
    return value;
  }

  // ------------------------------------------------------------------------------------------------ provision

  private ObjectNode provision(JsonNode c) {
    if (!databases.isEmpty()) throw new IllegalStateException("already provisioned");
    List<UUID> learners = new ArrayList<>();
    for (JsonNode n : c.path("learners")) learners.add(UUID.fromString(uuid(n.asText())));
    if (learners.isEmpty()) throw new IllegalArgumentException("no learner to seed");

    SyntheticMappingFixtureLoader.Fixture ready = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.READY);
    SyntheticMappingFixtureLoader.Fixture notReady = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.NOT_READY);
    ObjectNode out = JSON.createObjectNode();
    ObjectNode dbs = out.putObject("databases");
    for (Variant v : Variant.values()) {
      String url = stack.migratedDatabase(v.database);
      seedPlatformLearners(url, learners);
      switch (v) {
        case READY -> stack.sealFixture(url, ready);
        case NOT_READY -> stack.sealFixture(url, notReady);
        case UNSEALED -> stack.publishV1(url);
      }
      databases.put(v, url);
      ObjectNode d = dbs.putObject(v.name());
      d.put("jdbcUrl", stripQuery(url));
      d.put("postgresUrl", postgresUrl(v.database));
    }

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
    out.put("backboneUrl", postgresUrl(BACKBONE_DB));
    return out;
  }

  /** Account standing {@code active}, the KPSS v1 migrated baseline Preparation, its legacy map row, its selected pointer. */
  private void seedPlatformLearners(String url, List<UUID> learners) {
    BaselineTarget t = BaselineTarget.KPSS_V1;
    for (UUID user : learners) {
      UUID prep = t.baselinePreparationId(user);
      stack.exec(url, "INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, 'active', 1)", user.toString());
      stack.exec(
          url,
          "INSERT INTO preparation.preparation (id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, 'migration_baseline', now(), ?)",
          prep.toString(), user.toString(), t.examVersionId().toString(), t.curriculumVersionId().toString(), t.migratedFrom());
      stack.exec(
          url,
          "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, origin, migrated_from, migrated_at) VALUES (?::uuid, ?::uuid, 'migration_baseline', ?, now())",
          user.toString(), prep.toString(), t.migratedFrom());
      stack.exec(url, "INSERT INTO preparation.selected_preparation (user_id, preparation_id) VALUES (?::uuid, ?::uuid)", user.toString(), prep.toString());
    }
  }

  private ObjectNode fixture() {
    ObjectNode out = JSON.createObjectNode();
    for (SyntheticMappingFixtureLoader.Variant v : SyntheticMappingFixtureLoader.Variant.values()) {
      SyntheticMappingFixtureLoader.Fixture f = SyntheticMappingFixtureLoader.load(v);
      ObjectNode node = out.putObject(v == SyntheticMappingFixtureLoader.Variant.READY ? "ready" : "notReady");
      node.put("mappingId", f.mappingId().toString());
      node.put("catalogLabel", f.catalogLabel());
      ArrayNode topics = node.putArray("topics");
      for (SyntheticMappingFixtureLoader.Topic t : f.topics()) {
        ObjectNode n = topics.addObject();
        n.put("subjectKey", t.subjectKey());
        n.put("topicKey", t.topicKey());
        n.put("disposition", t.disposition());
        n.put("curriculumTopicId", t.curriculumTopicId().toString());
        ArrayNode ids = n.putArray("conceptIds");
        t.conceptIds().forEach(id -> ids.add(id.toString()));
      }
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------------ applications

  private ObjectNode startApp(JsonNode c) {
    Variant v = variant(c);
    String url = databases.get(v);
    if (url == null) throw new IllegalStateException("not provisioned");
    if (apps.containsKey(v)) throw new IllegalStateException(v + " already runs an application");
    String runKey = c.hasNonNull("runKey") ? c.get("runKey").asText() : null;
    String baselineUrl = c.hasNonNull("baselineUrl") ? c.get("baselineUrl").asText() : null;
    if (runKey != null && baselineUrl == null) throw new IllegalArgumentException("a backfill run needs baselineUrl");
    boolean http = c.path("http").asBoolean(false);

    Map<String, String> p = stack.composition(url, "test", baselineUrl, runKey, W7hPlatformStack.LEARNING_BACKFILL_ROLE);
    p.put("server.port", http ? String.valueOf(httpPort) : "0");
    p.put("server.address", "127.0.0.1");
    p.put("kpss.platform.workload.caller-registry-json", "{\"core\":\"" + CORE_CREDENTIAL + "\",\"read-api\":\"" + READ_API_CREDENTIAL + "\"}");
    // three applications share the container's 100 connections with the Node owners: small, lazily filled pools
    p.put("spring.datasource.hikari.maximum-pool-size", "2");
    p.put("spring.datasource.hikari.minimum-idle", "0");
    for (String context : List.of("learning", "learning.backfill", "preparation", "curriculum", "account", "knowledgeengine")) {
      p.put("kpss.platform." + context + ".datasource.max-pool-size", "2");
    }
    List<String> args = new ArrayList<>();
    p.forEach((k, val) -> args.add("--" + k + "=" + val));
    ConfigurableApplicationContext ctx =
        new SpringApplicationBuilder(PlatformApplication.class, TestBeans.class).run(args.toArray(String[]::new));
    apps.put(v, ctx);
    ObjectNode r = JSON.createObjectNode();
    r.put("variant", v.name());
    r.put("http", http);
    return r;
  }

  private ObjectNode stopApp(Variant v) {
    consumers.remove(v);
    ConfigurableApplicationContext ctx = apps.remove(v);
    if (ctx != null) ctx.close();
    ObjectNode r = JSON.createObjectNode();
    r.put("stopped", ctx != null);
    return r;
  }

  // ------------------------------------------------------------------------------------------------ shadow consumer

  /** W7-F's consumer for {@code v}, assembled once from that application's own beans (never wired by the application). */
  private LearningShadowConsumer consumer(Variant v) {
    LearningShadowConsumer existing = consumers.get(v);
    if (existing != null) return existing;
    ConfigurableApplicationContext ctx = apps.get(v);
    if (ctx == null) throw new IllegalStateException("no application runs on " + v + " (start it first)");
    if (backboneReader == null) throw new IllegalStateException("not provisioned");
    ContextBoundDataSource runtime = ctx.getBean("learningDataSource", ContextBoundDataSource.class);
    MigratedPreparationAdapter preparations = ctx.getBean(MigratedPreparationAdapter.class);
    CurriculumConceptResolutionAdapter concepts = ctx.getBean(CurriculumConceptResolutionAdapter.class);
    LearningProperties properties = ctx.getBean(LearningProperties.class);
    LearningStores stores = LearningStores.over(runtime.dataSource());
    LearningOperationService operations =
        new LearningOperationService(
            stores.mirrors(),
            stores.evidence(),
            stores.preparationProgress(),
            stores.glk(),
            stores.globalSr(),
            stores.srMergeAudit(),
            preparations,
            concepts,
            ConceptStage.v1(),
            Clock.systemUTC());
    LearningShadowConsumer consumer =
        LearningShadowConsumer.create(new LearningBackboneReader(backboneReader), runtime, operations, stores.shadowCursors(), properties.shadow());
    consumers.put(v, consumer);
    return consumer;
  }

  private ObjectNode drain(Variant v, int maxPasses) {
    LearningShadowConsumer consumer = consumer(v);
    return result(consumer, consumer.drainToQuiescence(DRAIN_BATCH, maxPasses));
  }

  private ObjectNode drainPasses(Variant v, int passes) {
    LearningShadowConsumer consumer = consumer(v);
    ObjectNode total = null;
    int[] sums = new int[10];
    boolean rescan = false;
    LearningShadowResult last = null;
    for (int i = 0; i < passes; i++) {
      last = consumer.drainOnce(DRAIN_BATCH);
      int[] r = counters(last);
      for (int k = 0; k < sums.length; k++) sums[k] += r[k];
      rescan |= last.rescanScheduled();
    }
    total = result(consumer, last);
    String[] names = NAMES;
    for (int k = 0; k < names.length; k++) total.put(names[k], sums[k]);
    total.put("rescanScheduled", rescan);
    total.put("passes", passes);
    return total;
  }

  private static final String[] NAMES = {
    "examined", "applied", "duplicates", "snapshotCovered", "held", "incidents", "haltedSkipped", "notReady", "unattributable", "failed"
  };

  private static int[] counters(LearningShadowResult r) {
    return new int[] {
      r.examined(), r.applied(), r.duplicates(), r.snapshotCovered(), r.held(), r.incidents(), r.haltedSkipped(), r.notReady(), r.unattributable(), r.failed()
    };
  }

  private static ObjectNode result(LearningShadowConsumer consumer, LearningShadowResult r) {
    ObjectNode out = JSON.createObjectNode();
    int[] values = counters(r);
    for (int k = 0; k < NAMES.length; k++) out.put(NAMES[k], values[k]);
    out.put("rescanScheduled", r.rescanScheduled());
    out.put("backlog", consumer.backlog());
    out.put("pending", consumer.pendingCount());
    out.put("consumer", consumer.consumerName());
    return out;
  }

  // ------------------------------------------------------------------------------------------------ cleanup

  private void close() {
    for (Variant v : new ArrayList<>(apps.keySet())) {
      try {
        stopApp(v);
      } catch (RuntimeException ignored) {
        // best effort: the container goes with the JVM
      }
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
