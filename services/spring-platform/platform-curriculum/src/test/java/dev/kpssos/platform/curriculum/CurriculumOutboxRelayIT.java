package dev.kpssos.platform.curriculum;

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
 * Real PostgreSQL 17 — proves {@code CurriculumVersionPublished} is wired through the EXISTING
 * transactional-outbox convention (§M9.3), reusing {@link OutboxStore} / {@link OutboxRelay}
 * unchanged against Curriculum Registry's own schema-pinned outbox table (no second event
 * backbone, §M28): state mutation + outbox record in ONE transaction, at-least-once relay
 * publication, and envelope shape compatible with the accepted W3-A neutral contract
 * ({@code contracts/schema/events/curriculum-version-published.v1.json}).
 */
class CurriculumOutboxRelayIT {

  private ContextBoundDataSource runtime(CurriculumRegistryProvisioning p) {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(
            "curriculum-registry",
            p.adminUrl,
            CurriculumRegistryProvisioning.SCHEMA,
            CurriculumRegistryProvisioning.RUNTIME_ROLE,
            CurriculumRegistryProvisioning.RUNTIME_PW,
            4));
  }

  @Test
  void publishingACurriculumVersionWritesExactlyOneOutboxRowInTheSameTransaction() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      CurriculumRegistryRepository repo = new PostgresCurriculumRegistryRepository(runtime.dataSource(), outboxStore);
      CurriculumPublicationService svc = new CurriculumPublicationService(repo, new SyntheticLegacyCurriculumSource());

      CurriculumVersion published = svc.importFromLegacySource("relay-it-1");

      long outboxRows =
          runtime
              .jdbc()
              .sql("SELECT count(*)::bigint FROM curriculum_registry.platform_outbox WHERE processed_at IS NULL")
              .query(Long.class)
              .single();
      assertThat(outboxRows).isEqualTo(1);

      String envelopeJson =
          runtime
              .jdbc()
              .sql("SELECT envelope::text FROM curriculum_registry.platform_outbox WHERE aggregate_id = ?")
              .param(published.id().toString())
              .query(String.class)
              .single();

      assertEnvelopeMatchesTheAcceptedContract(envelopeJson, published.id().toString());
    }
  }

  @Test
  void theExistingOutboxRelayDrainsAndPublishesTheCurriculumEventAtLeastOnce() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        ContextBoundDataSource runtime = runtime(p)) {
      OutboxStore outboxStore = new OutboxStore(runtime.jdbc(), new ObjectMapper());
      CurriculumRegistryRepository repo = new PostgresCurriculumRegistryRepository(runtime.dataSource(), outboxStore);
      CurriculumPublicationService svc = new CurriculumPublicationService(repo, new SyntheticLegacyCurriculumSource());
      CurriculumVersion published = svc.importFromLegacySource("relay-it-2");

      RecordingEventBackbone backbone = new RecordingEventBackbone();
      OutboxRelay relay =
          new OutboxRelay(outboxStore, backbone, new DataSourceTransactionManager(runtime.dataSource()));

      RelayResult result = relay.drainOnce(10);

      assertThat(result.claimed()).isEqualTo(1);
      assertThat(result.published()).isEqualTo(1);
      assertThat(backbone.published).hasSize(1);
      OutboxEnvelope envelope = backbone.published.get(0);
      assertThat(envelope.aggregateId()).isEqualTo(published.id().toString());
      assertThat(envelope.aggregateType()).isEqualTo("curriculumVersion");
      assertThat(envelope.type()).isEqualTo("curriculum.curriculumVersionPublished");
      assertThat(envelope.correlationId()).isEqualTo("relay-it-2");
      assertThat(envelope.causationId()).isNull();

      long processed =
          runtime
              .jdbc()
              .sql("SELECT count(*)::bigint FROM curriculum_registry.platform_outbox WHERE processed_at IS NOT NULL")
              .query(Long.class)
              .single();
      assertThat(processed).isEqualTo(1);
    }
  }

  private static final Pattern LINEAGE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

  private void assertEnvelopeMatchesTheAcceptedContract(String envelopeJson, String expectedAggregateId) {
    try {
      JsonNode node = new ObjectMapper().readTree(envelopeJson);
      // required — strict enriched new-producer envelope (M9.2) matching
      // contracts/schema/events/curriculum-version-published.v1.json.
      assertThat(node.path("type").asText()).isEqualTo("curriculum.curriculumVersionPublished");
      assertThat(node.path("version").asText()).matches("^1\\.\\d+\\.\\d+$");
      assertThat(node.has("correlationId")).isTrue();
      assertThat(LINEAGE_ID.matcher(node.path("correlationId").asText()).matches()).isTrue();
      assertThat(node.has("causationId")).isTrue(); // required KEY; value may be null (root fact)
      assertThat(node.path("aggregateType").asText()).isEqualTo("curriculumVersion");
      assertThat(node.path("aggregateId").asText()).isEqualTo(expectedAggregateId);
      assertThat(node.path("payload").path("curriculumVersionId").asText()).isEqualTo(expectedAggregateId);
    } catch (Exception e) {
      throw new AssertionError("envelope JSON did not parse: " + envelopeJson, e);
    }
  }

  /** A trivial in-memory {@link EventBackbone} — idempotent by eventId, records what it saw. */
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
