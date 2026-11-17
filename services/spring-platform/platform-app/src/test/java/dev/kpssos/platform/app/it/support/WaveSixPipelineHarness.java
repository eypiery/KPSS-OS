package dev.kpssos.platform.app.it.support;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.contracts.generated.QuestionBankCreateQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankDraft;
import dev.kpssos.contracts.generated.QuestionBankDraftOption;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankPublishQuestionResponse;
import dev.kpssos.contracts.generated.QuestionBankRationaleReleasePolicy;
import dev.kpssos.contracts.generated.QuestionBankReviewOutcome;
import dev.kpssos.contracts.generated.QuestionBankReviewQuestionRequest;
import dev.kpssos.contracts.generated.QuestionBankSubject;
import dev.kpssos.contracts.generated.QuestionBankSubmitQuestionForReviewRequest;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import dev.kpssos.platform.foundation.testsupport.JwksTestFixture;
import dev.kpssos.platform.foundation.testsupport.KillableTcpProxy;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.questionbank.application.AuthoringContext;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.stream.Stream;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * W6-X1 (WAVE6_EXECUTION_BRIEF §4 "W6-X1"; reused UNCHANGED by W6-X's {@code WaveSixAuthoringOutageIT}) — the Wave 6
 * publication pipeline, end to end, on real infrastructure:
 *
 * <pre>
 *   Spring KE + QB (AUTHORING, through the KillableTcpProxy) → outboxes → W6-R relays → BACKBONE
 *     → W6-M materializer (Node child, via the W6-X0 driver) ← W6-S / W6-T owner routes (caller content-api)
 *     → a generation under a temp copy of g0 → content-api (Node child, W6-X0 driver `serve`)
 * </pre>
 *
 * <ul>
 *   <li><b>containers</b> — {@code postgres:17-alpine} AUTHORING (the Spring KE / QB datastores only, Flyway V001–V018;
 *       NO Core database: Core-vs-Spring publication parity is the W5-I e2e's job, brief C18) and BACKBONE (the
 *       platform event backbone). EVERY application connection to AUTHORING goes through {@link #proxy()} (a {@link
 *       KillableTcpProxy}) with the application name {@link #PLATFORM_APPLICATION_NAME}; the harness's own observation
 *       queries go direct ({@link #authoringAdmin()}), so the proxy's per-client counts are the application's alone;
 *   <li><b>context</b> — the real {@link PlatformApplication} with the relays (W6-R), the KE content-version delivery
 *       route (W6-S) and the QB learner-artifact route (W6-T) switched on, and the Stage-1 caller registry holding
 *       {@link #CONTENT_API_CALLER} only;
 *   <li><b>fixtures</b> — the KE baseline from the committed copy of the W5-F synthetic snapshot ({@code
 *       w6x/ke-fixture-snapshot.json}, provenance in {@code w6x/README.md}, hash-pinned) through the operator backfill;
 *       the 487-question QB baseline from the main-resource pool through the operator import path. No outbox, backbone,
 *       {@code content_version} or {@code question_version} row is ever inserted by SQL — the only post-baseline
 *       publication is {@link #publishQuestion(String)}, a REAL authored QB publish through the application service.
 * </ul>
 *
 * <p>Lifecycle: {@link #start(Path)} boots fresh containers, context, fixtures and a temp copy of g0 ({@link
 * #generationsRoot()}); {@link #close()} tears all of it down. There is no restart: a scenario that stopped AUTHORING or
 * closed the context ends its harness (W6-X uses one fresh harness per scenario group). Fails, never skips, without
 * Docker, node or tsx.
 */
public final class WaveSixPipelineHarness implements AutoCloseable {

  /** The W6-X0 driver (repository-relative). */
  public static final String DRIVER = "src/test/__tests__/cross-runtime/w6-content-delivery-driver.ts";
  /** The application name of every Spring connection to AUTHORING (through the proxy). */
  public static final String PLATFORM_APPLICATION_NAME = "kpss-platform-app-w6";
  /** The application name of the W6-X0 negative-control coupling client ({@code serveCoupled}). */
  public static final String COUPLED_APPLICATION_NAME = "kpss-content-api-w6-coupled";
  /** The coupled test-only route of {@link #serveCoupled(Path)}. */
  public static final String COUPLED_ROUTE = "/v1/w6-coupled/catalog";
  /** The only Stage-1 caller of the owner routes (brief T3 / T10). */
  public static final String CONTENT_API_CALLER = "content-api";
  /** Synthetic workload credential of {@link #CONTENT_API_CALLER} — never a real secret. */
  public static final String CONTENT_API_SECRET = "syn_w6x1_content_api_workload_credential";
  public static final int POOL_QUESTIONS = 487;
  /** The poll interval every served content-api uses (brief §4 W6-X0 / W6-X Group 3). */
  public static final int SERVE_POLL_MS = 200;

  /** sha256 of {@code w6x/ke-fixture-snapshot.json} (LF line endings) — the W5-F snapshot it copies (see the README). */
  static final String KE_FIXTURE_SHA256 = "92e683a6e7e6b812ffb442fdcc7dd16bdd3cf65a659794c7fce09f3b969194bd";
  static final String KE_FIXTURE_RESOURCE = "/w6x/ke-fixture-snapshot.json";
  static final long KE_FIXTURE_WATERMARK = 7;
  /** The fixture's published, usable concept (the authored question's concept ref). */
  public static final String USABLE_CONCEPT = "00000000-0000-4000-8000-0000000c0001";

  static final UUID AUTHOR = UUID.fromString("00000000-0000-4000-8000-0000000a6001");
  static final UUID REVIEWER = UUID.fromString("00000000-0000-4000-8000-0000000a6002");
  static final UUID RELEASE_MANAGER = UUID.fromString("00000000-0000-4000-8000-0000000a6003");
  static final UUID UNIT_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000a6004");
  static final UUID DOMAIN_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000a6005");

  private static final String AUTHORING_DB = "kpss_platform_w6x";
  private static final String BACKBONE_DB = "kpss_backbone_w6x";
  private static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String KE_BACKFILL_ROLE = "kpss_knowledge_engine_backfill";
  private static final String QB_ROLE = "kpss_question_bank_app";
  // synthetic — never real secrets
  private static final String KE_PW = "syn_w6x1_ke_pw";
  private static final String KE_BACKFILL_PW = "syn_w6x1_ke_bf_pw";
  private static final String QB_PW = "syn_w6x1_qb_pw";
  private static final String RUN_KEY = "w6x1-pipeline-harness";
  private static final Duration DRAIN_BOUND = Duration.ofMinutes(3);
  private static final Duration MATERIALIZE_BOUND = Duration.ofMinutes(12);
  private static final Duration SERVE_READY_BOUND = Duration.ofMinutes(2);
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JwksTestFixture JWKS = new JwksTestFixture();

  private final Path workDir;
  private final PostgreSQLContainer<?> authoring;
  private final PostgreSQLContainer<?> backbone;
  private final List<ContentApi> served = new CopyOnWriteArrayList<>();
  private KillableTcpProxy proxy;
  private ConfigurableApplicationContext context;
  private Path generationsRoot;
  private int platformPort;
  private boolean closed;

  private WaveSixPipelineHarness(Path workDir) {
    this.workDir = workDir;
    this.authoring =
        new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
            .withDatabaseName(AUTHORING_DB)
            .withUsername("w6x_admin")
            .withPassword("w6x_admin_pw");
    this.backbone =
        new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
            .withDatabaseName(BACKBONE_DB)
            .withUsername("w6x_bb_admin")
            .withPassword("w6x_bb_admin_pw");
  }

  /**
   * Boots fresh AUTHORING + BACKBONE containers, the proxy, the platform-app context (relays + both owner routes, KE
   * backfill + QB baseline import at startup) and a temp copy of g0 under {@code workDir/generations}.
   */
  public static WaveSixPipelineHarness start(Path workDir) {
    WaveSixPipelineHarness h = new WaveSixPipelineHarness(workDir);
    try {
      h.boot();
      return h;
    } catch (RuntimeException | Error e) {
      h.close();
      throw e;
    }
  }

  private void boot() {
    CrossRuntimeNode.repoRoot(); // node_modules/tsx present (fails, never skips)
    Path snapshot = writeKeSnapshotPages(workDir.resolve("ke-snapshot"));
    generationsRoot = copyG0(workDir.resolve("generations"));

    authoring.start();
    backbone.start();
    try (Connection c = authoringAdmin(); Statement s = c.createStatement()) {
      // every context role exists BEFORE the migrations run, so V016 / V017 provision their grants
      String[][] roles = {{KE_ROLE, KE_PW}, {KE_BACKFILL_ROLE, KE_BACKFILL_PW}, {QB_ROLE, QB_PW}};
      for (String[] r : roles) {
        s.execute("DROP ROLE IF EXISTS " + r[0]);
        s.execute("CREATE ROLE " + r[0] + " LOGIN PASSWORD '" + r[1] + "'");
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the AUTHORING context roles", e);
    }
    proxy = KillableTcpProxy.inFrontOf(authoring.getHost(), authoring.getMappedPort(PostgreSQLContainer.POSTGRESQL_PORT));

    String viaProxy = proxy.jdbcUrl(AUTHORING_DB, PLATFORM_APPLICATION_NAME);
    Map<String, String> props = new LinkedHashMap<>();
    props.put("spring.datasource.url", viaProxy);
    props.put("spring.datasource.username", authoring.getUsername());
    props.put("spring.datasource.password", authoring.getPassword());
    props.put("kpss.platform.knowledgeengine.datasource.jdbc-url", viaProxy);
    props.put("kpss.platform.knowledgeengine.datasource.username", KE_ROLE);
    props.put("kpss.platform.knowledgeengine.datasource.password", KE_PW);
    props.put("kpss.platform.knowledgeengine.backfill.enabled", "true");
    props.put("kpss.platform.knowledgeengine.backfill.datasource.jdbc-url", viaProxy);
    props.put("kpss.platform.knowledgeengine.backfill.datasource.username", KE_BACKFILL_ROLE);
    props.put("kpss.platform.knowledgeengine.backfill.datasource.password", KE_BACKFILL_PW);
    props.put("kpss.platform.knowledgeengine.backfill.snapshot-directory", snapshot.toString());
    props.put("kpss.platform.knowledgeengine.backfill.run-key", RUN_KEY);
    props.put("kpss.platform.questionbank.datasource.jdbc-url", viaProxy);
    props.put("kpss.platform.questionbank.datasource.username", QB_ROLE);
    props.put("kpss.platform.questionbank.datasource.password", QB_PW);
    props.put("kpss.platform.questionbank.baseline-import.enabled", "true");
    props.put("kpss.platform.backbone.jdbc-url", backbone.getJdbcUrl());
    props.put("kpss.platform.backbone.username", backbone.getUsername());
    props.put("kpss.platform.backbone.password", backbone.getPassword());
    props.put("kpss.platform.publication.relay.enabled", "true");
    props.put("kpss.platform.knowledgeengine.delivery-route.enabled", "true");
    props.put("kpss.platform.questionbank.learner-artifact-route.enabled", "true");
    props.put("kpss.platform.workload.caller-registry-json", "{\"" + CONTENT_API_CALLER + "\":\"" + CONTENT_API_SECRET + "\"}");
    props.put("kpss.platform.auth.jwks-uri", "https://kpss-os.test/jwks.json");
    props.put("kpss.platform.auth.issuer", JwksTestFixture.ISSUER);

    List<String> args = new ArrayList<>();
    args.add("--server.port=0");
    args.add("--server.address=127.0.0.1");
    props.forEach((k, v) -> args.add("--" + k + "=" + v));
    context = new SpringApplicationBuilder(PlatformApplication.class, HarnessBeans.class).run(args.toArray(String[]::new));
    String port = context.getEnvironment().getProperty("local.server.port");
    if (port == null) {
      throw new IllegalStateException("the platform-app context did not report local.server.port");
    }
    platformPort = Integer.parseInt(port);
    grantAuthoringRoles();
  }

  // ---- the pipeline ---------------------------------------------------------------------------------------------------

  /**
   * Waits until both module outboxes are fully processed (no unprocessed row) and the backbone holds one row per outbox
   * row — i.e. the relays have published everything. Fails after a bound (never returns early on a stuck relay).
   */
  public void drain() {
    long deadline = System.nanoTime() + DRAIN_BOUND.toNanos();
    String last = "";
    while (true) {
      try {
        long kePending = authoringCount("SELECT count(*) FROM knowledge_engine.platform_outbox WHERE processed_at IS NULL");
        long qbPending = authoringCount("SELECT count(*) FROM question_bank.platform_outbox WHERE processed_at IS NULL");
        long outboxTotal =
            authoringCount("SELECT count(*) FROM knowledge_engine.platform_outbox")
                + authoringCount("SELECT count(*) FROM question_bank.platform_outbox");
        long published = backboneRows();
        last = "kePending=" + kePending + " qbPending=" + qbPending + " outbox=" + outboxTotal + " backbone=" + published;
        if (kePending == 0 && qbPending == 0 && outboxTotal > 0 && published == outboxTotal) {
          return;
        }
      } catch (Exception e) {
        last = e.toString();
      }
      if (System.nanoTime() > deadline) {
        throw new IllegalStateException("outboxes did not drain within " + DRAIN_BOUND + " (" + last + ")");
      }
      sleep(100);
    }
  }

  /** The W6-X0 driver's {@code materialize} result: M's exit code and the sealed generation id (exit 0 only). */
  public record MaterializeResult(int exitCode, String generationId) {}

  /** Runs W6-M's materializer once (W6-X0 driver {@code materialize}) against {@code root}. */
  public MaterializeResult materialize(Path root) {
    ObjectNode cfg = JSON.createObjectNode();
    cfg.put("backboneUrl", backboneNodeUrl());
    cfg.put("platformBaseUrl", platformBaseUrl());
    cfg.put("serviceSecret", CONTENT_API_SECRET);
    cfg.put("generationsRoot", root.toAbsolutePath().toString());
    cfg.put("timeoutMs", MATERIALIZE_BOUND.toMillis() - 30_000);
    JsonNode r = CrossRuntimeNode.runOnce(DRIVER, "materialize", cfg.toString(), MATERIALIZE_BOUND);
    JsonNode id = r.get("generationId");
    return new MaterializeResult(r.get("exitCode").asInt(), id == null || id.isNull() ? null : id.asText());
  }

  /** A content-api started by the W6-X0 driver {@code serve} step; {@link #close()} stops it. */
  public static final class ContentApi implements AutoCloseable {
    private final CrossRuntimeNode.Running running;
    private final String baseUrl;

    private ContentApi(CrossRuntimeNode.Running running) {
      this.running = running;
      JsonNode url = running.ready().get("baseUrl");
      if (url == null || !url.isTextual()) {
        running.close();
        throw new IllegalStateException("XRT-READY without baseUrl: " + running.ready());
      }
      this.baseUrl = url.asText();
    }

    public String baseUrl() {
      return baseUrl;
    }

    public boolean isAlive() {
      return running.isAlive();
    }

    public String stderrSoFar() {
      return running.stderrSoFar();
    }

    @Override
    public void close() {
      running.close();
    }
  }

  /** Starts a content-api serving {@code root} (pollMs {@link #SERVE_POLL_MS}). */
  public ContentApi serve(Path root) {
    return startServe(root, false);
  }

  /**
   * Starts the NEGATIVE-CONTROL content-api: as {@link #serve(Path)} plus the coupled route {@link #COUPLED_ROUTE}, which
   * runs {@code SELECT 1} on AUTHORING through {@link #proxy()} (application name {@link #COUPLED_APPLICATION_NAME}).
   */
  public ContentApi serveCoupled(Path root) {
    return startServe(root, true);
  }

  private ContentApi startServe(Path root, boolean coupled) {
    ObjectNode cfg = JSON.createObjectNode();
    cfg.put("generationsRoot", root.toAbsolutePath().toString());
    cfg.put("pollMs", SERVE_POLL_MS);
    if (coupled) {
      cfg.putObject("coupleToAuthoring").put("authoringUrl", proxy.postgresUrl(AUTHORING_DB, authoring.getUsername(), authoring.getPassword()));
    }
    ContentApi api = new ContentApi(CrossRuntimeNode.start(DRIVER, cfg.toString(), SERVE_READY_BOUND, "serve"));
    served.add(api);
    return api;
  }

  /**
   * Publishes ONE new question through the real authored path — {@code create → submitForReview → review(approve) →
   * publish} on the application's {@link QuestionBankAuthoringService}, with synthetic author / reviewer / release-manager
   * contexts and a draft over the fixture's usable concept (no exam mapping) — and returns its {@code questionVersionId}.
   * Its outbox event is relayed like any other (call {@link #drain()}).
   */
  public UUID publishQuestion(String key) {
    QuestionBankAuthoringService authoringService = context.getBean(QuestionBankAuthoringService.class);
    UUID questionId = UUID.randomUUID();
    authoringService.create(as(AUTHOR), createRequest(questionId, draft(key)));
    QuestionBankSubmitQuestionForReviewRequest submit = new QuestionBankSubmitQuestionForReviewRequest();
    submit.setQuestionId(questionId.toString());
    submit.setRevision(1);
    authoringService.submitForReview(as(AUTHOR), submit);
    QuestionBankReviewQuestionRequest review = new QuestionBankReviewQuestionRequest();
    review.setQuestionId(questionId.toString());
    review.setRevision(1);
    review.setOutcome(QuestionBankReviewOutcome.fromWire("approve"));
    review.setNote(null);
    authoringService.review(as(REVIEWER), review);
    QuestionBankPublishQuestionRequest publish = new QuestionBankPublishQuestionRequest();
    publish.setQuestionId(questionId.toString());
    publish.setRevision(1);
    QuestionBankPublishQuestionResponse published = authoringService.publish(as(RELEASE_MANAGER), publish);
    return UUID.fromString(published.getQuestionVersionId());
  }

  private static AuthoringContext as(UUID actor) {
    return new AuthoringContext(actor, "w6x1-harness");
  }

  private static QuestionBankDraft draft(String key) {
    QuestionBankDraft draft = new QuestionBankDraft();
    draft.setStem("Sentetik W6-X1 sorusu (" + key + "): hangi seçenek doğrudur?");
    List<QuestionBankDraftOption> options = new ArrayList<>();
    for (String text : new String[] {"birinci", "ikinci", "üçüncü", "dördüncü"}) {
      QuestionBankDraftOption option = new QuestionBankDraftOption();
      option.setText(text + " (" + key + ")");
      options.add(option);
    }
    draft.setOptions(options);
    draft.setCorrectOptionPosition(1);
    draft.setRubric(null);
    draft.setRationale("Sentetik açıklama (" + key + ").");
    draft.setRationaleReleasePolicy(QuestionBankRationaleReleasePolicy.fromWire("AFTER_ANSWER"));
    draft.setDifficulty("orta");
    draft.setConceptIds(new ArrayList<>(List.of(USABLE_CONCEPT)));
    draft.setExamMappings(new ArrayList<>());
    return draft;
  }

  private static QuestionBankCreateQuestionRequest createRequest(UUID questionId, QuestionBankDraft draft) {
    QuestionBankCreateQuestionRequest r = new QuestionBankCreateQuestionRequest();
    r.setQuestionId(questionId.toString());
    r.setSubject(QuestionBankSubject.fromWire("tarih"));
    r.setUnitOwnerId(UNIT_OWNER.toString());
    r.setDomainOwnerId(DOMAIN_OWNER.toString());
    r.setDraft(draft);
    return r;
  }

  /** The QB role log: the runtime role only READS it, so grants are written as the administrator (operator path). */
  private void grantAuthoringRoles() {
    try (Connection c = authoringAdmin();
        PreparedStatement s =
            c.prepareStatement(
                "INSERT INTO question_bank.question_bank_role_grant (user_id, role, action, recorded_at, recorded_by, reason)"
                    + " VALUES (?::uuid, ?, 'GRANT', clock_timestamp(), ?::uuid, 'w6x1 synthetic')")) {
      Object[][] grants = {{AUTHOR, "author"}, {REVIEWER, "reviewer"}, {RELEASE_MANAGER, "release_manager"}};
      for (Object[] g : grants) {
        s.setString(1, g[0].toString());
        s.setString(2, (String) g[1]);
        s.setString(3, REVIEWER.toString());
        s.executeUpdate();
      }
    } catch (Exception e) {
      throw new IllegalStateException("failed to seed the question bank role log", e);
    }
  }

  // ---- generations on disk (read-only helpers) ------------------------------------------------------------------------

  /** {@code <root>/CURRENT.json}, parsed. */
  public static JsonNode pointer(Path root) {
    return readJson(root.resolve("CURRENT.json"));
  }

  /** The manifest of the generation {@code CURRENT.json} names (its sha256 must equal the pointer's {@code manifestKey}). */
  public static JsonNode currentManifest(Path root) {
    JsonNode pointer = pointer(root);
    Path file = root.resolve(String.format(Locale.ROOT, "%06d", pointer.get("generationSequence").asInt())).resolve("manifest.json");
    try {
      byte[] bytes = Files.readAllBytes(file);
      String key = sha256(bytes);
      if (!key.equals(pointer.get("manifestKey").asText())) {
        throw new IllegalStateException("manifest " + file + " does not hash to the pointer's manifestKey");
      }
      return JSON.readTree(bytes);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** {@code "g" + sequence + "-" + manifestKey[0:12]} of the generation {@code CURRENT.json} names (brief T2). */
  public static String currentGenerationId(Path root) {
    JsonNode pointer = pointer(root);
    return "g" + pointer.get("generationSequence").asInt() + "-" + pointer.get("manifestKey").asText().substring(0, 12);
  }

  private static JsonNode readJson(Path file) {
    try {
      return JSON.readTree(Files.readAllBytes(file));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  // ---- accessors (frozen for W6-X) ------------------------------------------------------------------------------------

  /** The temp copy of g0 the pipeline materializes into. */
  public Path generationsRoot() {
    return generationsRoot;
  }

  public Path workDir() {
    return workDir;
  }

  /** The proxy every application connection to AUTHORING goes through. */
  public KillableTcpProxy proxy() {
    return proxy;
  }

  public ConfigurableApplicationContext context() {
    return context;
  }

  public PostgreSQLContainer<?> authoring() {
    return authoring;
  }

  public PostgreSQLContainer<?> backbone() {
    return backbone;
  }

  public String authoringDatabase() {
    return AUTHORING_DB;
  }

  /** {@code http://127.0.0.1:<port>} of the running platform-app. */
  public String platformBaseUrl() {
    return "http://127.0.0.1:" + platformPort;
  }

  /** The backbone as a {@code postgres://} URL for the Node materializer (direct, local, synthetic credentials). */
  public String backboneNodeUrl() {
    return CrossRuntimeNode.postgresUrl(backbone.getJdbcUrl(), backbone.getUsername(), backbone.getPassword());
  }

  /** A DIRECT administrator connection to AUTHORING (observation only; never through the proxy). */
  public Connection authoringAdmin() throws java.sql.SQLException {
    return DriverManager.getConnection(authoring.getJdbcUrl(), authoring.getUsername(), authoring.getPassword());
  }

  /** A direct administrator connection to BACKBONE. */
  public Connection backboneAdmin() throws java.sql.SQLException {
    return DriverManager.getConnection(backbone.getJdbcUrl(), backbone.getUsername(), backbone.getPassword());
  }

  public long authoringCount(String sql) throws java.sql.SQLException {
    try (Connection c = authoringAdmin(); Statement s = c.createStatement(); ResultSet rs = s.executeQuery(sql)) {
      rs.next();
      return rs.getLong(1);
    }
  }

  /** Rows in {@code platform_event_backbone} (0 before the backbone schema exists). */
  public long backboneRows() throws java.sql.SQLException {
    try (Connection c = backboneAdmin(); Statement s = c.createStatement()) {
      try (ResultSet t = s.executeQuery("SELECT to_regclass('public.platform_event_backbone') IS NOT NULL")) {
        t.next();
        if (!t.getBoolean(1)) {
          return 0;
        }
      }
      try (ResultSet rs = s.executeQuery("SELECT count(*) FROM platform_event_backbone")) {
        rs.next();
        return rs.getLong(1);
      }
    }
  }

  @Override
  public void close() {
    if (closed) {
      return;
    }
    closed = true;
    for (ContentApi api : served) {
      try {
        api.close();
      } catch (RuntimeException ignored) {
        // best effort
      }
    }
    if (context != null) {
      try {
        context.close();
      } catch (RuntimeException ignored) {
        // already closed by the scenario
      }
    }
    if (proxy != null) {
      proxy.close();
    }
    for (PostgreSQLContainer<?> c : List.of(authoring, backbone)) {
      try {
        c.stop();
      } catch (RuntimeException ignored) {
        // already stopped by the scenario
      }
    }
  }

  // ---- fixtures -------------------------------------------------------------------------------------------------------

  /**
   * Lays the hash-pinned w6x copy of the W5-F snapshot out as exporter-shaped page files (one page per table, every table
   * emitted, {@code nextCursor = null} on the last page) — the layout the operator backfill reads (W3-6).
   */
  static Path writeKeSnapshotPages(Path dir) {
    try (InputStream in = WaveSixPipelineHarness.class.getResourceAsStream(KE_FIXTURE_RESOURCE)) {
      if (in == null) {
        throw new IllegalStateException("fixture " + KE_FIXTURE_RESOURCE + " is not on the test classpath");
      }
      String text = new String(in.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
      String hash = sha256(text.getBytes(StandardCharsets.UTF_8));
      if (!hash.equals(KE_FIXTURE_SHA256)) {
        throw new IllegalStateException("w6x/ke-fixture-snapshot.json drifted from its recorded provenance (sha256 " + hash + ")");
      }
      JsonNode root = KeCanonicalJson.parseStrict(text);
      long watermark = root.get("watermark").asLong();
      if (watermark != KE_FIXTURE_WATERMARK) {
        throw new IllegalStateException("the w6x KE fixture watermark changed");
      }
      Files.createDirectories(dir);
      List<ObjectNode> pages = new ArrayList<>();
      for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
        ObjectNode page = JsonNodeFactory.instance.objectNode();
        page.put("watermark", watermark);
        page.put("table", table.wireValue());
        page.put("tableRowOffset", 0);
        ArrayNode rows = page.putArray("rows");
        root.get("tables").get(table.wireValue()).forEach(rows::add);
        pages.add(page);
      }
      for (int i = 0; i < pages.size(); i++) {
        ObjectNode page = pages.get(i);
        if (i + 1 < pages.size()) {
          page.put("nextCursor", "c:" + watermark + ":" + pages.get(i + 1).get("table").asText() + ":0");
        } else {
          page.putNull("nextCursor");
        }
        Files.writeString(dir.resolve(String.format(Locale.ROOT, "page-%06d.json", i + 1)), KeCanonicalJson.canonicalize(page), StandardCharsets.UTF_8);
      }
      return dir;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** Copies the committed g0 root ({@code services/content-api/generations}) to {@code target} (never written in place). */
  static Path copyG0(Path target) {
    Path source = CrossRuntimeNode.repoRoot().resolve("services").resolve("content-api").resolve("generations");
    if (!Files.isRegularFile(source.resolve("CURRENT.json"))) {
      throw new IllegalStateException("the committed g0 root is missing: " + source);
    }
    try (Stream<Path> files = Files.walk(source)) {
      for (Path p : (Iterable<Path>) files::iterator) {
        Path dest = target.resolve(source.relativize(p).toString());
        if (Files.isDirectory(p)) {
          Files.createDirectories(dest);
        } else {
          Files.copy(p, dest);
        }
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return target;
  }

  static String sha256(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }

  private static void sleep(long millis) {
    try {
      Thread.sleep(millis);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException(e);
    }
  }

  /** Test-only beans (a {@code @TestConfiguration}, so no component scan picks it up): hermetic JWKS, in-memory metrics. */
  @TestConfiguration
  static class HarnessBeans {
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
