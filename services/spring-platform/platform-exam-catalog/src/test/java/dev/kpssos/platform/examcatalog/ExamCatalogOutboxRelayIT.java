package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;

/**
 * Real PostgreSQL 17 — proves {@code ExamVersionPublished} is wired through the EXISTING
 * transactional-outbox convention (§M9.3), reusing {@link OutboxStore} / {@link OutboxRelay}
 * unchanged against Exam Catalog's own schema-pinned outbox table: state mutation + outbox
 * record in ONE transaction, at-least-once relay publication, and envelope shape compatible with
 * the accepted W3-A neutral contract ({@code contracts/schema/events/exam-version-published.v1.json}).
 */
class ExamCatalogOutboxRelayIT {

  private ContextBoundDataSource runtime(ExamCatalogProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "exam-catalog", p.adminUrl, ExamCatalogProvisioning.SCHEMA, ExamCatalogProvisioning.RUNTIME_ROLE, ExamCatalogProvisioning.RUNTIME_PW, 4));
  }

  @Test
  void publishingAnExamVersionWritesExactlyOneOutboxRowInTheSameTransaction() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), outboxStore);
      ExamCatalogPublicationService svc = new ExamCatalogPublicationService(repo, new SyntheticKpssExamSource());

      ExamVersion published = svc.importFromExamSource("relay-it-1");

      long outboxRows = runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox WHERE processed_at IS NULL").query(Long.class).single();
      assertThat(outboxRows).isEqualTo(1);

      String envelopeJson =
          runtime.jdbc().sql("SELECT envelope::text FROM exam_catalog.platform_outbox WHERE aggregate_id = ?").param(published.id().toString()).query(String.class).single();

      assertEnvelopeMatchesTheAcceptedContract(envelopeJson, published.id().toString(), published.examDefinitionId().toString());
    }
  }

  @Test
  void theExistingOutboxRelayDrainsAndPublishesTheExamEventAtLeastOnce() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), outboxStore);
      ExamCatalogPublicationService svc = new ExamCatalogPublicationService(repo, new SyntheticKpssExamSource());
      ExamVersion published = svc.importFromExamSource("relay-it-2");

      RecordingEventBackbone backbone = new RecordingEventBackbone();
      OutboxRelay relay = new OutboxRelay(outboxStore, backbone, new DataSourceTransactionManager(runtime.dataSource()));

      RelayResult result = relay.drainOnce(10);

      assertThat(result.claimed()).isEqualTo(1);
      assertThat(result.published()).isEqualTo(1);
      assertThat(backbone.published).hasSize(1);
      OutboxEnvelope envelope = backbone.published.get(0);
      assertThat(envelope.aggregateId()).isEqualTo(published.id().toString());
      assertThat(envelope.aggregateType()).isEqualTo("examVersion");
      assertThat(envelope.type()).isEqualTo("examCatalog.examVersionPublished");
      assertThat(envelope.correlationId()).isEqualTo("relay-it-2");
      assertThat(envelope.causationId()).isNull();

      long processed = runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox WHERE processed_at IS NOT NULL").query(Long.class).single();
      assertThat(processed).isEqualTo(1);
    }
  }

  /**
   * No dual-write: the state rows and the outbox row are ONE transaction. If the outbox append
   * fails AFTER the definition/version/section rows were written, NOTHING may remain — no
   * half-published ExamVersion without its event.
   */
  @Test
  void aFailedOutboxAppendRollsBackTheDefinitionVersionAndSectionRows() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), outboxStore);
      ExamCatalogPublicationService svc = new ExamCatalogPublicationService(repo, new SyntheticKpssExamSource());
      ExamDefinition definition = svc.buildDefinitionFromExamSource();
      ExamVersion version = svc.buildVersionFromExamSource();

      // Incompressible oversized payload: violates the outbox envelope-size CHECK (<= 16384
      // bytes), so the outbox INSERT fails after the three state inserts already ran.
      StringBuilder blob = new StringBuilder();
      while (blob.length() < 30_000) {
        blob.append(java.util.UUID.randomUUID());
      }
      OutboxEnvelope oversized =
          new OutboxEnvelope(
              java.util.UUID.randomUUID().toString(),
              "examCatalog.examVersionPublished",
              "1.0.0",
              java.time.Instant.now().toString(),
              "platform-exam-catalog",
              "atomicity-it",
              null,
              "examVersion",
              version.id().toString(),
              null,
              null,
              null,
              java.util.Map.of("examVersionId", version.id().toString(), "examDefinitionId", version.examDefinitionId().toString(), "blob", blob.toString()));

      org.assertj.core.api.Assertions.assertThatThrownBy(() -> repo.publish(definition, version, oversized)).isInstanceOf(RuntimeException.class);

      for (String table : new String[] {"exam_definition", "exam_version", "exam_version_section", "platform_outbox"}) {
        long rows = runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog." + table).query(Long.class).single();
        assertThat(rows).as("rolled back — no residue in exam_catalog.%s", table).isZero();
      }

      // and the very same version is still cleanly publishable afterwards (nothing was poisoned)
      svc.importFromExamSource("atomicity-it-retry");
      long outboxRows = runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox").query(Long.class).single();
      assertThat(outboxRows).isEqualTo(1);
    }
  }

  /**
   * At-least-once: a transport failure leaves the outbox row unprocessed and retryable; the next
   * drain delivers it. A backbone that already holds the event answers ALREADY_PRESENT, so the
   * replay is idempotent downstream.
   */
  @Test
  void aFailedPublishStaysPendingAndIsDeliveredOnTheNextDrainThenReplayIsIdempotent() {
    try (ExamCatalogProvisioning p = ExamCatalogProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      ExamCatalogRepository repo = new PostgresExamCatalogRepository(runtime.dataSource(), outboxStore);
      ExamVersion published = new ExamCatalogPublicationService(repo, new SyntheticKpssExamSource()).importFromExamSource("relay-it-retry");

      FlakyEventBackbone backbone = new FlakyEventBackbone();
      OutboxRelay relay = new OutboxRelay(outboxStore, backbone, new DataSourceTransactionManager(runtime.dataSource()));

      RelayResult first = relay.drainOnce(10);
      assertThat(first.claimed()).isEqualTo(1);
      assertThat(first.failed()).isEqualTo(1);
      assertThat(first.published()).isZero();
      assertThat(runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox WHERE processed_at IS NULL").query(Long.class).single())
          .as("still pending after a transport failure")
          .isEqualTo(1);
      assertThat(runtime.jdbc().sql("SELECT attempt_count FROM exam_catalog.platform_outbox WHERE aggregate_id = ?").param(published.id().toString()).query(Integer.class).single())
          .isEqualTo(1);

      RelayResult second = relay.drainOnce(10);
      assertThat(second.published()).isEqualTo(1);
      assertThat(backbone.delivered).hasSize(1);
      assertThat(runtime.jdbc().sql("SELECT count(*)::bigint FROM exam_catalog.platform_outbox WHERE processed_at IS NULL").query(Long.class).single()).isZero();

      // the backbone re-delivered the same event id: it answers ALREADY_PRESENT, never a duplicate
      assertThat(backbone.publish(backbone.delivered.get(0))).isEqualTo(EventBackbone.PublishOutcome.ALREADY_PRESENT);
      assertThat(backbone.delivered).hasSize(1);
    }
  }

  private static final class FlakyEventBackbone implements EventBackbone {
    final List<OutboxEnvelope> delivered = new ArrayList<>();
    private final java.util.Set<String> seen = new java.util.HashSet<>();
    private boolean failedOnce;

    @Override
    public PublishOutcome publish(OutboxEnvelope envelope) {
      if (!failedOnce) {
        failedOnce = true;
        throw new IllegalStateException("simulated transport failure");
      }
      if (!seen.add(envelope.eventId())) {
        return PublishOutcome.ALREADY_PRESENT;
      }
      delivered.add(envelope);
      return PublishOutcome.PUBLISHED;
    }
  }

  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  private void assertEnvelopeMatchesTheAcceptedContract(String envelopeJson, String expectedAggregateId, String expectedExamDefinitionId) {
    try {
      JsonNode node = new ObjectMapper().readTree(envelopeJson);
      assertThat(node.path("type").asText()).isEqualTo("examCatalog.examVersionPublished");
      assertThat(node.path("version").asText()).matches("^1\\.\\d+\\.\\d+$");
      assertThat(node.has("correlationId")).isTrue();
      assertThat(LINEAGE_ID.matcher(node.path("correlationId").asText()).matches()).isTrue();
      assertThat(node.has("causationId")).isTrue();
      assertThat(node.path("aggregateType").asText()).isEqualTo("examVersion");
      assertThat(node.path("aggregateId").asText()).isEqualTo(expectedAggregateId);
      assertThat(node.path("payload").path("examVersionId").asText()).isEqualTo(expectedAggregateId);
      assertThat(node.path("payload").path("examDefinitionId").asText()).isEqualTo(expectedExamDefinitionId);
    } catch (Exception e) {
      throw new AssertionError("envelope JSON did not parse: " + envelopeJson, e);
    }
  }

  private static final class RecordingEventBackbone implements EventBackbone {
    final List<OutboxEnvelope> published = new ArrayList<>();
    private final java.util.Set<String> seen = new java.util.HashSet<>();

    @Override
    public PublishOutcome publish(OutboxEnvelope envelope) {
      if (!seen.add(envelope.eventId())) {
        return PublishOutcome.ALREADY_PRESENT;
      }
      published.add(envelope);
      return PublishOutcome.PUBLISHED;
    }
  }
}
