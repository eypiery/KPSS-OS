package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.platform.app.PlatformApplication;
import dev.kpssos.platform.app.questionbank.UnconfiguredExamCatalogLookup;
import dev.kpssos.platform.app.questionbank.UnconfiguredKnowledgeEngineConceptUsabilityPort;
import dev.kpssos.platform.app.questionbank.UnconfiguredSecureAnswerKeyReader;
import dev.kpssos.platform.foundation.health.ReadinessCheck;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankPersistenceProbe;
import dev.kpssos.platform.questionbank.QuestionBankRepository;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import dev.kpssos.platform.questionbank.application.QuestionBankAuthoringService;
import dev.kpssos.platform.questionbank.delivery.LearnerQuestionDelivery;
import dev.kpssos.platform.questionbank.derivation.PostgresQuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import dev.kpssos.platform.questionbank.derivation.QuestionVersionSecretReader;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * The full application with the Question Bank context ENABLED, against real PostgreSQL 17 — mirrors
 * {@code KnowledgeEngineAppIT}'s discipline for Wave 5 W5-K.
 *
 * <ul>
 *   <li>the app boots cleanly with the Question Bank wired alongside the foundation (no other business
 *       context is configured here — proving the Question Bank requires none of them);
 *   <li>{@code /health/ready} includes a {@code question_bank} check; DB up -> green;
 *   <li>the Question Bank DB unavailable -> readiness 503, liveness still 200; recovers;
 *   <li>the persistence probe is observed through the foundation OpenTelemetry SDK with a bounded
 *       {@code outcome} label only;
 *   <li>the least-privilege startup guard passes against the real migrated schema and role;
 *   <li>the secure answer-key reader is NOT wired by default (decision T6); when opted in, both guards
 *       pass, every runtime bean stays on the runtime pool and readiness ignores the secure pool;
 *   <li>health output never leaks a URL, a credential or the role name;
 *   <li>no public Question Bank route exists;
 *   <li>W5-W: the composition beans (authoring service, artifact deriver, learner delivery) are wired
 *       behind the same switch; with the Knowledge Engine, the Exam Catalog and the secure reader all
 *       off, their ports are the FAIL-CLOSED adapters (never the W5-L stub): submit is refused
 *       CONCEPT_USABILITY_UNAVAILABLE, no exam version is known and no answer key is readable; with the
 *       secure reader opted in, the deriver reads the answer key through the secure pool.
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, classes = PlatformApplication.class)
@Import(QuestionBankAppIT.ItBeans.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class QuestionBankAppIT {

  private static final String QB_ROLE = "kpss_question_bank_app";
  private static final String QB_PW = "syn_question_bank_it_pw"; // synthetic — never a real secret

  private static final PostgreSQLContainer<?> DB =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform_qb")
          .withUsername("qb_admin")
          .withPassword("qb_admin_pw");

  private static final String QB_SECURE_ROLE = "kpss_question_bank_secure";
  private static final String QB_SECURE_PW = "syn_question_bank_it_sec_pw"; // synthetic — never a real secret

  static {
    DB.start();
    // both roles exist BEFORE the migrations run, so V017's conditional grants provision them; the
    // default context below never wires the secure reader — only the opt-in test does
    try (Connection c = DriverManager.getConnection(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
        Statement s = c.createStatement()) {
      s.execute("DROP ROLE IF EXISTS " + QB_ROLE);
      s.execute("CREATE ROLE " + QB_ROLE + " LOGIN PASSWORD '" + QB_PW + "'");
      s.execute("DROP ROLE IF EXISTS " + QB_SECURE_ROLE);
      s.execute("CREATE ROLE " + QB_SECURE_ROLE + " LOGIN PASSWORD '" + QB_SECURE_PW + "'");
    } catch (Exception e) {
      throw new IllegalStateException("failed to provision the question bank roles", e);
    }
  }

  @LocalServerPort int port;
  @Autowired TestRestTemplate rest;
  @Autowired InMemoryMetricReader metricReader;
  @Autowired QuestionBankRepository questionBankRepository;
  @Autowired ApplicationContext context;

  @DynamicPropertySource
  static void props(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", DB::getJdbcUrl);
    registry.add("spring.datasource.username", DB::getUsername);
    registry.add("spring.datasource.password", DB::getPassword);
    registry.add("spring.datasource.hikari.connection-timeout", () -> "2000");
    registry.add("spring.datasource.hikari.validation-timeout", () -> "1500");
    registry.add("kpss.platform.questionbank.datasource.jdbc-url", DB::getJdbcUrl);
    registry.add("kpss.platform.questionbank.datasource.username", () -> QB_ROLE);
    registry.add("kpss.platform.questionbank.datasource.password", () -> QB_PW);
    registry.add("kpss.platform.auth.jwks-uri", () -> "https://kpss-os.test/jwks.json");
    registry.add("kpss.platform.auth.issuer", () -> "https://kpss-os.test/auth/v1");
  }

  @AfterAll
  static void stop() {
    try {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    } catch (RuntimeException ignored) {
      // already running
    }
    DB.stop();
  }

  private int status(String path) {
    return rest.getForEntity("http://localhost:" + port + path, Map.class).getStatusCode().value();
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> readyChecks() {
    return (Map<String, Object>) rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getBody().get("checks");
  }

  @Test
  void theAppBootsWithTheQuestionBankContextAndReadinessIncludesIt() {
    assertThat(status("/health/live")).isEqualTo(200);
    assertThat(status("/health/ready")).isEqualTo(200);
    Map<String, Object> checks = readyChecks();
    assertThat(checks).containsKeys("database", "migration", "auth_config", "question_bank");
    assertThat(checks.get("question_bank").toString()).startsWith("ok");
    // the thin repository seam is wired against the real, empty, migrated schema
    assertThat(questionBankRepository.countRows("question")).isZero();
    assertThat(questionBankRepository.countRows("question_version")).isZero();
  }

  @Test
  void theSecureAnswerKeyReaderIsNotWiredByDefault() {
    assertThat(context.containsBean("questionBankDataSource")).isTrue();
    assertThat(context.containsBean("questionBankRuntimePrivilegeGuard")).isTrue();
    assertThat(context.containsBean("questionBankSecureDataSource")).as("T6: the secure reader is opt-in").isFalse();
    assertThat(context.containsBean("questionBankSecureReaderPrivilegeGuard")).isFalse();
  }

  /**
   * The opt-in path (T6): with {@code secure-datasource.*} configured, a SECOND {@link
   * ContextBoundDataSource} and a second privilege guard exist. The whole application must still
   * boot (both guards pass against the real migrated roles), every runtime bean must stay on the
   * runtime pool, and readiness must not follow the secure pool.
   */
  @Test
  void theOptInSecureReaderBootsBesideTheRuntimePoolWithoutReroutingAnyRuntimeBean() {
    String[] args = {
      "--server.port=0",
      "--spring.datasource.url=" + DB.getJdbcUrl(),
      "--spring.datasource.username=" + DB.getUsername(),
      "--spring.datasource.password=" + DB.getPassword(),
      "--kpss.platform.questionbank.datasource.jdbc-url=" + DB.getJdbcUrl(),
      "--kpss.platform.questionbank.datasource.username=" + QB_ROLE,
      "--kpss.platform.questionbank.datasource.password=" + QB_PW,
      "--kpss.platform.questionbank.secure-datasource.jdbc-url=" + DB.getJdbcUrl(),
      "--kpss.platform.questionbank.secure-datasource.username=" + QB_SECURE_ROLE,
      "--kpss.platform.questionbank.secure-datasource.password=" + QB_SECURE_PW,
      "--kpss.platform.auth.jwks-uri=https://kpss-os.test/jwks.json",
      "--kpss.platform.auth.issuer=https://kpss-os.test/auth/v1"
    };
    try (ConfigurableApplicationContext secured = new SpringApplicationBuilder(PlatformApplication.class, ItBeans.class).run(args)) {
      // both startup guards ran as ApplicationRunners: reaching this line means both boundaries passed
      assertThat(secured.containsBean("questionBankRuntimePrivilegeGuard")).isTrue();
      assertThat(secured.containsBean("questionBankSecureReaderPrivilegeGuard")).isTrue();

      ContextBoundDataSource runtimePool = secured.getBean("questionBankDataSource", ContextBoundDataSource.class);
      ContextBoundDataSource securePool = secured.getBean("questionBankSecureDataSource", ContextBoundDataSource.class);
      assertThat(runtimePool.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(QB_ROLE);
      assertThat(securePool.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(QB_SECURE_ROLE);
      assertThat(securePool.jdbc().sql("SELECT count(*)::int FROM question_bank.question_version_secret").query(Integer.class).single())
          .as("the secure pool reads the answer-key table")
          .isZero();

      // the repository, the outbox store and the probe read tables the secure role cannot read:
      // success proves each of them is bound to the RUNTIME pool, not the secure one
      assertThat(secured.getBean("questionBankRepository", QuestionBankRepository.class).countRows("question")).isZero();
      assertThat(secured.getBean("questionBankOutboxStore", OutboxStore.class).lag().pendingCount()).isZero();
      assertThat(secured.getBean("questionBankPersistenceProbe", QuestionBankPersistenceProbe.class).probe()).isTrue();

      // readiness: exactly one Question Bank check, and it is the runtime one
      Map<String, ReadinessCheck> checks = secured.getBeansOfType(ReadinessCheck.class);
      assertThat(checks.values().stream().map(ReadinessCheck::name).filter(n -> n.startsWith("question_bank")).toList())
          .containsExactly("question_bank");
      int securedPort = Integer.parseInt(secured.getEnvironment().getProperty("local.server.port"));
      @SuppressWarnings("unchecked")
      Map<String, Object> securedChecks =
          (Map<String, Object>) rest.getForEntity("http://localhost:" + securedPort + "/health/ready", Map.class).getBody().get("checks");
      assertThat(securedChecks.keySet().stream().filter(k -> k.contains("question_bank") || k.contains("secure")).toList())
          .containsExactly("question_bank");
      assertThat(securedChecks.get("question_bank").toString()).startsWith("ok");

      // W5-W: the deriver's answer-key reader is the secure-pool adapter, and a real read through it succeeds
      QuestionVersionSecretReader answerKeys = secured.getBean("questionBankAnswerKeyReader", QuestionVersionSecretReader.class);
      assertThat(answerKeys).isInstanceOf(PostgresQuestionVersionSecretReader.class);
      assertThat(answerKeys.find(UUID.randomUUID())).isEmpty();
      assertThat(secured.getBean(QuestionArtifactDeriver.class).derive(UUID.randomUUID())).isEmpty();
      assertThat(secured.getBeanNamesForType(QuestionBankAuthoringService.class)).containsExactly("questionBankAuthoringService");
    }
  }

  @Test
  void theCompositionIsWiredBehindTheSameSwitchWithFailClosedAdaptersWhileItsSiblingsAreOff() {
    assertThat(context.getBeanNamesForType(QuestionBankAuthoringService.class)).containsExactly("questionBankAuthoringService");
    assertThat(context.getBean(ConceptUsabilityPort.class)).isInstanceOf(UnconfiguredKnowledgeEngineConceptUsabilityPort.class);
    assertThat(context.getBean(ExamVersionLookup.class)).isInstanceOf(UnconfiguredExamCatalogLookup.class);
    assertThat(context.getBean(QuestionVersionSecretReader.class)).isInstanceOf(UnconfiguredSecureAnswerKeyReader.class);
    assertThat(context.getBeanNamesForType(QuestionArtifactDeriver.class)).containsExactly("questionBankArtifactDeriver");
    assertThat(context.getBeanNamesForType(LearnerQuestionDelivery.class)).containsExactly("questionBankLearnerQuestionDelivery");
    // no pool beyond the module's runtime pool: the composition opens no connection of its own
    assertThat(context.getBeanNamesForType(ContextBoundDataSource.class)).containsExactly("questionBankDataSource");
    // learner delivery works without the secure plane (unknown version -> empty, no answer-key read)
    UUID unknown = UUID.randomUUID();
    assertThat(context.getBean(LearnerQuestionDelivery.class).learnerArtifactJson(unknown)).isEmpty();
    assertThat(context.getBean(LearnerQuestionDelivery.class).attemptSnapshotJson(unknown)).isEmpty();
  }

  /** Runs LAST: it commits a draft question, and the other tests assert the migrated schema is still empty. */
  @Test
  @Order(Integer.MAX_VALUE)
  void authoringRefusesSubmitWhileTheKnowledgeEngineIsOff() {
    QuestionBankRequests.grantRoles(DB.getJdbcUrl(), DB.getUsername(), DB.getPassword());
    QuestionBankAuthoringService authoring = context.getBean(QuestionBankAuthoringService.class);
    UUID question = UUID.randomUUID();
    // create validates no cross-context reference, so it works with every sibling off
    authoring.create(
        QuestionBankRequests.as(QuestionBankRequests.AUTHOR),
        QuestionBankRequests.create(question, QuestionBankRequests.draft(List.of("00000000-0000-4000-8000-0000000c0001"), List.of())));
    assertThatThrownBy(() -> authoring.submitForReview(QuestionBankRequests.as(QuestionBankRequests.AUTHOR), QuestionBankRequests.submit(question, 1)))
        .isInstanceOfSatisfying(
            QuestionBankCommandException.class,
            e -> assertThat(e.failure()).isEqualTo(QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE));
    assertThat(questionBankRepository.countRows("question_version")).isZero();
  }

  @Test
  void healthOutputNeverLeaksAUrlOrCredential() {
    String body = String.valueOf(rest.getForEntity("http://localhost:" + port + "/health/ready", Map.class).getBody());
    assertThat(body).doesNotContain("jdbc:postgresql");
    assertThat(body).doesNotContain(DB.getPassword());
    assertThat(body).doesNotContain(QB_PW);
    assertThat(body).doesNotContain(QB_ROLE);
  }

  @Test
  void noPublicQuestionBankRouteExists() {
    for (String path :
        new String[] {
          "/question-bank", "/question-bank/questions", "/v1/question-bank", "/v1/internal/question-bank/questions", "/questions",
          "/question-versions", "/question_bank", "/answer-keys"
        }) {
      assertThat(status(path)).as("question bank route %s must not exist", path).isEqualTo(404);
    }
  }

  @Test
  void livenessStaysHealthyWhileReadinessFollowsTheQuestionBankDatabase() {
    assertThat(status("/health/ready")).isEqualTo(200);

    DB.getDockerClient().pauseContainerCmd(DB.getContainerId()).exec();
    try {
      assertThat(status("/health/live")).as("liveness must not follow the DB").isEqualTo(200);
      assertThat(status("/health/ready")).as("readiness must go 503 when the question bank DB is unusable").isEqualTo(503);
      assertThat(readyChecks().get("question_bank").toString()).startsWith("down");
    } finally {
      DB.getDockerClient().unpauseContainerCmd(DB.getContainerId()).exec();
    }

    int ready = 0;
    for (int i = 0; i < 20 && ready != 200; i++) {
      ready = status("/health/ready");
      if (ready != 200) {
        sleep();
      }
    }
    assertThat(ready).as("readiness recovers once the question bank DB is back").isEqualTo(200);
  }

  @Test
  void thePersistenceProbeIsObservedThroughOtelWithOnlyABoundedOutcomeLabel() {
    for (int i = 0; i < 3; i++) {
      status("/health/ready");
    }
    boolean found = false;
    for (MetricData metric : metricReader.collectAllMetrics()) {
      if (!metric.getName().equals("question_bank.persistence.probe")) {
        continue;
      }
      found = true;
      metric
          .getLongSumData()
          .getPoints()
          .forEach(
              point -> {
                assertThat(point.getAttributes().size()).isEqualTo(1);
                String outcome = point.getAttributes().get(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"));
                assertThat(outcome).isIn("ok", "unreachable");
              });
    }
    assertThat(found).as("question_bank.persistence.probe metric is exported via the foundation OTel SDK").isTrue();
  }

  private static void sleep() {
    try {
      Thread.sleep(250);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  @TestConfiguration
  static class ItBeans {
    @Bean
    com.nimbusds.jose.jwk.source.JWKSource<com.nimbusds.jose.proc.SecurityContext> testJwkSource() {
      return AbstractAppIT.JWKS.jwkSource();
    }

    @Bean
    InMemoryMetricReader inMemoryMetricReader() {
      return InMemoryMetricReader.create();
    }
  }
}
