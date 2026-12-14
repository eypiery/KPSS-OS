package dev.kpssos.platform.app.assessment.snapshot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.assessment.pinning.JdbcPinningLedger;
import dev.kpssos.platform.assessment.pinning.PinningBackboneReader;
import dev.kpssos.platform.assessment.pinning.PinningIncidentCode;
import dev.kpssos.platform.assessment.pinning.PinningPassResult;
import dev.kpssos.platform.assessment.pinning.QuestionPinningConsumer;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.support.AbstractBeanDefinition;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-S exit evidence (WAVE9_EXECUTION_BRIEF §2.1 T5 = D-W9-2, §4 W9-S "AssessmentPinningIT"): Assessment question
 * pinning on the real application against real PostgreSQL 17, from the 487-version Question Bank baseline (operator
 * import) and synthetic backbone rows of the W6-R type (the real outbox envelopes, published one per backbone
 * transaction), read through the narrow reader role granted as in {@code KeShadowHarness}.
 *
 * <ol>
 *   <li>wiring — the reader pool is a separate, non-default-candidate pool authenticating as the reader role (never the
 *       runtime pool or an Assessment pool) and it cannot write the backbone;
 *   <li>an unconfigured secure reader (a second context without {@code questionbank.secure-datasource}) → {@code
 *       SECURE_READER_UNAVAILABLE}, 0 rows, the lifecycle thread halts;
 *   <li>a hash mismatch (a tampered event of a real version) → one {@code CONTENT_HASH_MISMATCH} incident, 0 rows, halt;
 *   <li>487/487 pinned; {@code content_hash} = the event hash; {@code correct_option_id} = Java {@code derive()}; the
 *       snapshot = {@code toJson()}; the cursor advances to the last backbone transaction;
 *   <li>a redelivery under a new {@code eventId} → 0 rows (dedupe by {@code questionVersionId}), the cursor moves on.
 * </ol>
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AssessmentPinningIT {

  private static final String BB_MAIN = "w9s_bb_main";
  private static final String BB_UNCONFIGURED = "w9s_bb_unconfigured";
  private static final String BB_MISMATCH = "w9s_bb_mismatch";
  private static final Duration HALT_BOUND = Duration.ofSeconds(60);

  private static PinningItStack stack;
  private static ConfigurableApplicationContext context;
  private static List<OutboxEnvelope> envelopes;

  @BeforeAll
  static void boot() {
    stack = PinningItStack.start("kpss_platform_w9s");
    stack.createBackbone(BB_MAIN);
    stack.createBackbone(BB_UNCONFIGURED);
    stack.createBackbone(BB_MISMATCH);
    context = stack.boot(true, true, BB_MAIN, Map.of());
    // drive the consumer deterministically from here on (the backbone is still empty: nothing was consumed)
    context.getBean(AssessmentPinningLifecycle.class).stop();
    envelopes = stack.questionBankEnvelopes();
  }

  @AfterAll
  static void teardown() {
    if (stack != null) stack.close();
  }

  private static long pinnedRows() {
    return stack.count("SELECT count(*) FROM assessment.pinned_question");
  }

  private static long gradingRows() {
    return stack.count("SELECT count(*) FROM assessment.grading_key");
  }

  private static long cursorOf(String key) {
    return stack.adminJdbc()
        .sql("SELECT coalesce((SELECT last_backbone_sequence FROM assessment.pin_cursor WHERE consumer_key = ?), 0)")
        .param(key)
        .query(Long.class)
        .single();
  }

  @Test
  @Order(1)
  void theBaselineIsImportedAndTheReaderPoolIsADedicatedReadOnlyPool() {
    assertThat(envelopes).hasSize(PinningItStack.POOL_QUESTIONS);

    HikariDataSource reader = context.getBean(AssessmentPinningConfiguration.READER_POOL, HikariDataSource.class);
    assertThat(((AbstractBeanDefinition) context.getBeanFactory().getBeanDefinition(AssessmentPinningConfiguration.READER_POOL)).isDefaultCandidate())
        .as("the reader pool is never a default autowire candidate")
        .isFalse();
    JdbcClient readerJdbc = JdbcClient.create(reader);
    assertThat(readerJdbc.sql("SELECT current_user").query(String.class).single()).isEqualTo(PinningItStack.READER_ROLE);

    ContextBoundDataSource assessment = context.getBean(AssessmentPinningConfiguration.ASSESSMENT_RUNTIME_POOL, ContextBoundDataSource.class);
    DataSource runtime = context.getBean("dataSource", DataSource.class);
    assertThat((Object) reader).isNotSameAs(assessment.dataSource()).isNotSameAs(runtime);
    for (ContextBoundDataSource pool : context.getBeansOfType(ContextBoundDataSource.class).values()) {
      assertThat(pool.jdbc().sql("SELECT current_user").query(String.class).single())
          .as("no context-bound pool is the reader role")
          .isNotEqualTo(PinningItStack.READER_ROLE);
    }
    // the reader can never write the backbone: read-only connections AND a role without any write grant
    assertThatThrownBy(
            () -> readerJdbc.sql("DELETE FROM platform_event_backbone WHERE event_id = ?::uuid").param(UUID.randomUUID().toString()).update())
        .rootCause()
        .hasMessageFindingMatch("permission denied|read-only transaction");
    assertThat(
            readerJdbc.sql(
                    "SELECT has_table_privilege('platform_event_backbone', 'INSERT') OR has_table_privilege('platform_event_backbone', 'UPDATE')"
                        + " OR has_table_privilege('platform_event_backbone', 'DELETE')")
                .query(Boolean.class)
                .single())
        .isFalse();
    assertThat(context.getBean(AssessmentPinningLifecycle.class).isRunning()).isFalse();
    assertThat(pinnedRows()).isZero();
  }

  @Test
  @Order(2)
  void anUnconfiguredSecureReaderRaisesSecureReaderUnavailableAndPinsNothing() throws Exception {
    stack.publish(BB_UNCONFIGURED, envelopes.get(1));
    try (ConfigurableApplicationContext unsecured = stack.boot(false, false, BB_UNCONFIGURED, Map.of())) {
      assertThat(unsecured.containsBean("questionBankSecureDataSource")).isFalse();
      AssessmentPinningLifecycle lifecycle = unsecured.getBean(AssessmentPinningLifecycle.class);
      QuestionPinningConsumer consumer = unsecured.getBean(QuestionPinningConsumer.class);
      long deadline = System.nanoTime() + HALT_BOUND.toNanos();
      while (!consumer.halted() && System.nanoTime() < deadline) {
        Thread.sleep(100);
      }
      assertThat(consumer.haltedOn()).contains(PinningIncidentCode.SECURE_READER_UNAVAILABLE);
      long joinDeadline = System.nanoTime() + Duration.ofSeconds(10).toNanos();
      while (lifecycle.isWorkerAlive() && System.nanoTime() < joinDeadline) {
        Thread.sleep(50);
      }
      assertThat(lifecycle.isWorkerAlive()).as("a halted consumer's thread ends").isFalse();
    }
    String qv = PinningItStack.payloadText(envelopes.get(1), "questionVersionId");
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident WHERE code = 'SECURE_READER_UNAVAILABLE'"
            + " AND question_version_id::text = '" + qv + "'"))
        .isEqualTo(1);
    assertThat(pinnedRows()).isZero();
    assertThat(gradingRows()).isZero();
    assertThat(cursorOf(QuestionPinningConsumer.CONSUMER_KEY)).isZero();
  }

  @Test
  @Order(3)
  void aContentHashMismatchRaisesOneIncidentPinsNothingAndHalts() {
    OutboxEnvelope real = envelopes.get(0);
    String realHash = PinningItStack.payloadText(real, "contentHash");
    String wrong = (realHash.charAt(0) == '0' ? "1" : "0") + realHash.substring(1);
    stack.publish(BB_MISMATCH, PinningItStack.tampered(real, wrong));

    QuestionPinningConsumer consumer = scenarioConsumer(BB_MISMATCH, "w9s-it-mismatch");
    PinningPassResult r = consumer.runOnce();

    assertThat(r.halted()).isTrue();
    assertThat(r.incident()).isEqualTo(PinningIncidentCode.CONTENT_HASH_MISMATCH);
    assertThat(pinnedRows()).isZero();
    assertThat(gradingRows()).isZero();
    assertThat(cursorOf("w9s-it-mismatch")).isZero();
    String qv = PinningItStack.payloadText(real, "questionVersionId");
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident WHERE code = 'CONTENT_HASH_MISMATCH'"
            + " AND question_version_id::text = '" + qv + "'"))
        .isEqualTo(1);

    // halted: a further pass polls nothing and raises nothing
    assertThat(consumer.runOnce().halted()).isTrue();
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident WHERE code = 'CONTENT_HASH_MISMATCH'")).isEqualTo(1);
    assertThat(pinnedRows()).isZero();
  }

  @Test
  @Order(4)
  void all487VersionsArePinnedWithTheEventHashAndTheDerivedKey() {
    Map<UUID, String> eventHash = new HashMap<>();
    for (OutboxEnvelope e : envelopes) {
      stack.publish(BB_MAIN, e);
      eventHash.put(UUID.fromString(PinningItStack.payloadText(e, "questionVersionId")), PinningItStack.payloadText(e, "contentHash"));
    }
    QuestionPinningConsumer consumer = context.getBean(QuestionPinningConsumer.class);
    int pinned = 0;
    for (int pass = 0; pass < 20; pass++) {
      PinningPassResult r = consumer.runOnce();
      assertThat(r.halted()).as("no incident on the real baseline").isFalse();
      pinned += r.pinned();
      if (r.read() == 0) break;
    }
    assertThat(pinned).isEqualTo(PinningItStack.POOL_QUESTIONS);
    assertThat(pinnedRows()).isEqualTo(PinningItStack.POOL_QUESTIONS);
    assertThat(gradingRows()).isEqualTo(PinningItStack.POOL_QUESTIONS);
    assertThat(cursorOf(QuestionPinningConsumer.CONSUMER_KEY)).isEqualTo(stack.maxXid(BB_MAIN));

    QuestionArtifactDeriver deriver = context.getBean("questionBankArtifactDeriver", QuestionArtifactDeriver.class);
    List<Map<String, Object>> rows =
        stack.adminJdbc()
            .sql(
                "SELECT p.question_version_id::text AS qv, p.content_hash AS pinned_hash, p.subject, p.snapshot::text AS snapshot,"
                    + " p.publish_sequence, p.question_id::text AS q, g.content_hash AS key_hash, g.correct_option_id::text AS correct"
                    + " FROM assessment.pinned_question p JOIN assessment.grading_key g USING (question_version_id)")
            .query()
            .listOfRows();
    assertThat(rows).hasSize(PinningItStack.POOL_QUESTIONS);
    for (Map<String, Object> row : rows) {
      UUID qv = UUID.fromString((String) row.get("qv"));
      assertThat(row.get("pinned_hash")).as("content_hash = event hash").isEqualTo(eventHash.get(qv));
      assertThat(row.get("key_hash")).isEqualTo(eventHash.get(qv));
      DerivedQuestionArtifacts derived = deriver.derive(qv).orElseThrow();
      assertThat(row.get("correct")).as("correct_option_id = Java derive()").isEqualTo(derived.grading().correctOptionId().toString());
      AttemptServingQuestionSnapshot snapshot = derived.attemptSnapshot();
      assertThat(row.get("subject")).isEqualTo(snapshot.subject().wire());
      assertThat(row.get("q")).isEqualTo(snapshot.questionId().toString());
      assertThat(((Number) row.get("publish_sequence")).intValue()).isEqualTo(snapshot.publishSequence());
      JsonNode stored = readTree((String) row.get("snapshot"));
      assertThat(stored).isEqualTo(PinningItStack.JSON.valueToTree(snapshot.toJson()));
      assertThat(stored.has("answerKey") || stored.has("correctOptionId") || stored.has("rubric")).isFalse();
    }
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident WHERE code NOT IN ('SECURE_READER_UNAVAILABLE', 'CONTENT_HASH_MISMATCH')"))
        .isZero();
  }

  @Test
  @Order(5)
  void aRedeliveryUnderANewEventIdWritesNothing() {
    long before = cursorOf(QuestionPinningConsumer.CONSUMER_KEY);
    long xid = stack.publish(BB_MAIN, PinningItStack.reidentified(envelopes.get(0)));

    PinningPassResult r = context.getBean(QuestionPinningConsumer.class).runOnce();

    assertThat(r.read()).isEqualTo(1);
    assertThat(r.pinned()).isZero();
    assertThat(r.deduplicated()).isEqualTo(1);
    assertThat(r.halted()).isFalse();
    assertThat(pinnedRows()).isEqualTo(PinningItStack.POOL_QUESTIONS);
    assertThat(gradingRows()).isEqualTo(PinningItStack.POOL_QUESTIONS);
    assertThat(cursorOf(QuestionPinningConsumer.CONSUMER_KEY)).isEqualTo(xid).isGreaterThan(before);
  }

  /** A consumer over the application's ledger and supplier, reading another backbone under its own cursor key. */
  private static QuestionPinningConsumer scenarioConsumer(String backboneDatabase, String key) {
    return new QuestionPinningConsumer(
        new PinningBackboneReader(stack.readerPool(backboneDatabase)),
        context.getBean("assessmentPinningLedger", JdbcPinningLedger.class),
        context.getBean("assessmentQuestionArtifactSupplier", QuestionArtifactSupplier.class),
        PinningItStack.JSON,
        Clock.systemUTC(),
        UUID::randomUUID,
        key,
        QuestionPinningConsumer.DEFAULT_BATCH);
  }

  private static JsonNode readTree(String json) {
    try {
      return PinningItStack.JSON.readTree(json);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }
}
