package dev.kpssos.platform.app.assessment.snapshot;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.assessment.pinning.JdbcPinningLedger;
import dev.kpssos.platform.assessment.pinning.PinnableQuestionSupplierUnavailableException;
import dev.kpssos.platform.assessment.pinning.PinningPassResult;
import dev.kpssos.platform.assessment.pinning.QuestionPinningConsumer;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-S (WAVE9_EXECUTION_BRIEF §2.1 T5 / D-W9-2, §4 W9-S "PinnedReadUnderQbOutageIT"): once versions are pinned, a Question
 * Bank outage — {@code ALTER ROLE kpss_question_bank_secure NOLOGIN} (and the runtime role) plus every Question Bank
 * session terminated — leaves the pinned rows readable through the Assessment roles: the snapshot through {@code
 * kpss_assessment_app}, the key through {@code kpss_assessment_grader}. The same outage makes {@code derive()} fail, which
 * proves the outage is real and that the pinned read never touches the Question Bank.
 *
 * <p>Decision S-3: a version published DURING the outage is an infrastructure error, not a content fault: the consumer
 * throws {@link PinnableQuestionSupplierUnavailableException}, writes no {@code pin_incident}, does not halt, and pins the
 * version once the Question Bank is back, without a process restart.
 */
class PinnedReadUnderQbOutageIT {

  private static final String BB = "w9s_bb_outage";
  private static final int PINNED = 12;

  private static PinningItStack stack;

  @AfterAll
  static void teardown() {
    if (stack != null) stack.close();
  }

  @Test
  void pinnedRowsStayReadableWhileTheQuestionBankIsDown() throws Exception {
    stack = PinningItStack.start("kpss_platform_w9s_outage");
    stack.createBackbone(BB);
    ConfigurableApplicationContext context = stack.boot(true, true, BB, Map.of());
    context.getBean(AssessmentPinningLifecycle.class).stop();

    List<OutboxEnvelope> envelopes = stack.questionBankEnvelopes().subList(0, PINNED);
    for (OutboxEnvelope e : envelopes) {
      stack.publish(BB, e);
    }
    QuestionPinningConsumer consumer = context.getBean(QuestionPinningConsumer.class);
    PinningPassResult r = consumer.runOnce();
    assertThat(r.halted()).isFalse();
    assertThat(r.pinned()).isEqualTo(PINNED);

    QuestionArtifactDeriver deriver = context.getBean("questionBankArtifactDeriver", QuestionArtifactDeriver.class);
    Map<UUID, UUID> keys = new LinkedHashMap<>();
    Map<UUID, String> hashes = new LinkedHashMap<>();
    for (OutboxEnvelope e : envelopes) {
      UUID qv = UUID.fromString(PinningItStack.payloadText(e, "questionVersionId"));
      keys.put(qv, deriver.derive(qv).orElseThrow().grading().correctOptionId());
      hashes.put(qv, PinningItStack.payloadText(e, "contentHash"));
    }

    // ---- the Question Bank goes down: both roles NOLOGIN, every Question Bank session terminated ----
    stack.admin(
        "ALTER ROLE " + PinningItStack.QB_SECURE_ROLE + " NOLOGIN",
        "ALTER ROLE " + PinningItStack.QB_ROLE + " NOLOGIN",
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename IN ('"
            + PinningItStack.QB_SECURE_ROLE + "', '" + PinningItStack.QB_ROLE + "')");
    String qbSessions =
        "SELECT count(*) FROM pg_stat_activity WHERE usename IN ('" + PinningItStack.QB_SECURE_ROLE + "', '" + PinningItStack.QB_ROLE + "')";
    long deadline = System.nanoTime() + 10_000_000_000L;
    while (stack.count(qbSessions) > 0 && System.nanoTime() < deadline) {
      Thread.sleep(100);
    }
    assertThat(stack.count(qbSessions)).as("no Question Bank session survives").isZero();
    UUID first = keys.keySet().iterator().next();
    assertThatThrownBy(() -> deriver.derive(first)).as("the outage is real: derive() fails").isInstanceOf(RuntimeException.class);

    // ---- a version published during the outage: retried as infrastructure, never an incident, never a halt ----
    OutboxEnvelope late = stack.questionBankEnvelopes().get(PINNED);
    UUID lateVersion = UUID.fromString(PinningItStack.payloadText(late, "questionVersionId"));
    stack.publish(BB, late);
    assertThatThrownBy(consumer::runOnce)
        .as("a Question Bank outage propagates as an infrastructure error")
        .isInstanceOf(PinnableQuestionSupplierUnavailableException.class);
    assertThat(consumer.halted()).as("an outage does not halt pinning").isFalse();
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident")).as("an outage writes no incident").isZero();

    // ---- pinned snapshot readable through the Assessment runtime role (the application's own ledger and pool) ----
    JdbcPinningLedger ledger = context.getBean("assessmentPinningLedger", JdbcPinningLedger.class);
    for (Map.Entry<UUID, String> h : hashes.entrySet()) {
      assertThat(ledger.pinnedContentHash(h.getKey())).contains(h.getValue());
    }
    JdbcClient app =
        JdbcClient.create(stack.pool("w9s-asm-app", stack.jdbcUrl(), PinningItStack.ASM_ROLE, PinningItStack.ASM_PW));
    List<String> snapshots =
        app.sql("SELECT snapshot::text FROM assessment.pinned_question ORDER BY question_version_id").query(String.class).list();
    assertThat(snapshots).hasSize(PINNED).allSatisfy(s -> assertThat(s).contains("\"stem\""));

    // ---- the key readable through the grader role only ----
    JdbcClient grader =
        JdbcClient.create(stack.pool("w9s-asm-grader", stack.jdbcUrl(), PinningItStack.ASM_GRADER_ROLE, PinningItStack.ASM_GRADER_PW));
    List<UUID> seen = new ArrayList<>();
    for (Map.Entry<UUID, UUID> k : keys.entrySet()) {
      String stored =
          grader.sql("SELECT correct_option_id::text FROM assessment.grading_key WHERE question_version_id = ?::uuid")
              .param(k.getKey().toString())
              .query(String.class)
              .single();
      assertThat(stored).isEqualTo(k.getValue().toString());
      seen.add(k.getKey());
    }
    assertThat(seen).hasSize(PINNED);
    assertThatThrownBy(() -> app.sql("SELECT correct_option_id FROM assessment.grading_key LIMIT 1").query(String.class).list())
        .as("the runtime role has no readable column on grading_key")
        .rootCause()
        .hasMessageContaining("permission denied");
    assertThatThrownBy(() -> app.sql("SELECT count(*) FROM question_bank.question_version").query(Long.class).single())
        .as("the Assessment role has no USAGE on the question_bank schema")
        .rootCause()
        .hasMessageContaining("permission denied for schema question_bank");

    // ---- the Question Bank comes back: the same consumer, no restart, pins the late version ----
    stack.admin(
        "ALTER ROLE " + PinningItStack.QB_SECURE_ROLE + " LOGIN",
        "ALTER ROLE " + PinningItStack.QB_ROLE + " LOGIN");
    PinningPassResult recovered = null;
    long recoveryDeadline = System.nanoTime() + 30_000_000_000L;
    while (recovered == null) {
      try {
        recovered = consumer.runOnce();
      } catch (PinnableQuestionSupplierUnavailableException stillDown) {
        if (System.nanoTime() > recoveryDeadline) throw stillDown;
        Thread.sleep(250);
      }
    }
    assertThat(recovered.halted()).isFalse();
    assertThat(recovered.pinned()).as("the late version is pinned after recovery").isEqualTo(1);
    assertThat(ledger.pinnedContentHash(lateVersion)).contains(PinningItStack.payloadText(late, "contentHash"));
    assertThat(stack.count("SELECT count(*) FROM assessment.pin_incident")).as("still no incident").isZero();
  }
}
