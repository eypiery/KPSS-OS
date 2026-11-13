package dev.kpssos.platform.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the thin repository seam and the outbox wiring of the Question Bank, both as
 * the runtime role: the repository only ever names the closed table set (never the secret table),
 * the EXISTING {@code OutboxStore} / {@code OutboxRelay} work unchanged against {@code
 * question_bank.platform_outbox}, and a version + its secret + its event share one transaction.
 */
class QuestionBankRepositoryIT {

  private static final Instant AT = Instant.parse("2026-11-13T10:00:00Z");

  private static OutboxEnvelope publishedEvent(UUID versionId, String padding) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("questionVersionId", versionId.toString());
    payload.put("questionId", Fixtures.QUESTION.toString());
    payload.put("publishSequence", 1);
    if (padding != null) payload.put("padding", padding);
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        "question_bank.question_version.published",
        "1.0.0",
        AT.toString(),
        "platform-question-bank",
        "w5k-repository-it",
        null,
        "question_bank_question_version",
        versionId.toString(),
        null,
        null,
        null,
        payload);
  }

  private static String incompressible(int length) {
    StringBuilder blob = new StringBuilder();
    while (blob.length() < length) blob.append(UUID.randomUUID());
    return blob.toString();
  }

  @Test
  void theRepositoryCountsOnlyTheClosedReadableTableSet() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      PostgresQuestionBankRepository repo = new PostgresQuestionBankRepository(runtime.dataSource());
      for (String table : QuestionBankSchema.TABLES) {
        if (table.equals(QuestionBankSchema.SECRET_TABLE)) continue;
        assertThat(repo.countRows(table)).as(table).isZero();
      }
      for (String refused : new String[] {QuestionBankSchema.SECRET_TABLE, "concept", "question; DROP TABLE x", "public.platform_outbox", "", null}) {
        assertThatThrownBy(() -> repo.countRows(refused)).as("refused: %s", refused).isInstanceOf(IllegalArgumentException.class);
      }
    }
  }

  @Test
  void latestPublishSequenceFollowsThePublishedVersions() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      PostgresQuestionBankRepository repo = new PostgresQuestionBankRepository(runtime.dataSource());
      Fixtures.authoredChain(runtime.jdbc());
      assertThat(repo.latestPublishSequence(Fixtures.QUESTION)).isEmpty();
      Fixtures.authoredVersion(runtime.jdbc(), Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      Fixtures.authoredVersion(runtime.jdbc(), QuestionBankIdentity.questionVersionId(Fixtures.QUESTION, 2), Fixtures.QUESTION, 2, 1);
      assertThat(repo.latestPublishSequence(Fixtures.QUESTION)).isEqualTo(OptionalInt.of(2));
      assertThat(repo.latestPublishSequence(UUID.randomUUID())).isEmpty();
      assertThat(repo.countRows("question_version")).isEqualTo(2);
    }
  }

  @Test
  void aVersionItsSecretAndItsEventCommitOrRollBackTogether() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      PostgresQuestionBankRepository repo = new PostgresQuestionBankRepository(runtime.dataSource());
      OutboxStore outbox = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
      Fixtures.authoredChain(runtime.jdbc());

      assertThatThrownBy(
              () ->
                  tx.executeWithoutResult(
                      status -> {
                        Fixtures.authoredVersion(runtime.jdbc(), Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
                        Fixtures.secret(runtime.jdbc(), Fixtures.VERSION);
                        outbox.append(publishedEvent(Fixtures.VERSION, incompressible(30_000)));
                      }))
          .as("an oversize event breaks the 16384-byte cap")
          .hasStackTraceContaining("chk_question_bank_outbox_envelope_size");
      assertThat(repo.countRows("question_version")).as("no version without its event").isZero();
      assertThat(repo.countRows("platform_outbox")).isZero();
      assertThat(
              JdbcOwner.count(p, "question_bank.question_version_secret"))
          .as("and no orphan secret (checked as the owner — the runtime role cannot read it)")
          .isZero();

      tx.executeWithoutResult(
          status -> {
            Fixtures.authoredVersion(runtime.jdbc(), Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
            Fixtures.secret(runtime.jdbc(), Fixtures.VERSION);
            outbox.append(publishedEvent(Fixtures.VERSION, null));
          });
      assertThat(repo.countRows("question_version")).isEqualTo(1);
      assertThat(repo.countRows("platform_outbox")).isEqualTo(1);
      assertThat(JdbcOwner.count(p, "question_bank.question_version_secret")).isEqualTo(1);
    }
  }

  private static final class RecordingBackbone implements EventBackbone {
    final List<OutboxEnvelope> delivered = new ArrayList<>();
    private int failuresRemaining;

    RecordingBackbone failFirst(int n) {
      this.failuresRemaining = n;
      return this;
    }

    @Override
    public PublishOutcome publish(OutboxEnvelope envelope) {
      if (failuresRemaining > 0) {
        failuresRemaining--;
        throw new IllegalStateException("simulated transport failure");
      }
      delivered.add(envelope);
      return PublishOutcome.PUBLISHED;
    }
  }

  @Test
  void theExistingRelayDrainsTheContextOutboxAtLeastOnceAndRetriesAfterATransportFailure() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migrated();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      OutboxStore outbox = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      UUID v1 = UUID.randomUUID();
      UUID v2 = UUID.randomUUID();
      outbox.append(publishedEvent(v1, null));
      outbox.append(publishedEvent(v2, null));

      RecordingBackbone backbone = new RecordingBackbone().failFirst(1);
      OutboxRelay relay = new OutboxRelay(outbox, backbone, new DataSourceTransactionManager(runtime.dataSource()));
      RelayResult first = relay.drainOnce(10);
      assertThat(first.failed()).isEqualTo(1);
      RelayResult second = relay.drainOnce(10);
      assertThat(first.published() + second.published()).isEqualTo(2);
      assertThat(backbone.delivered).extracting(OutboxEnvelope::aggregateId).containsExactlyInAnyOrder(v1.toString(), v2.toString());
      assertThat(runtime.jdbc().sql("SELECT count(*)::bigint FROM question_bank.platform_outbox WHERE processed_at IS NULL").query(Long.class).single()).isZero();
    }
  }

  /** Owner-side reads of the secret table (the runtime role has no SELECT on it, by design). */
  private static final class JdbcOwner {
    static long count(QuestionBankProvisioning p, String table) {
      return org.springframework.jdbc.core.simple.JdbcClient.create(p.ownerConnection())
          .sql("SELECT count(*)::bigint FROM " + table)
          .query(Long.class)
          .single();
    }
  }
}
