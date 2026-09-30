package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Builds the accepted W3-A {@code preparation.preparationCreated} envelope
 * ({@code contracts/schema/events/preparation-created.v1.json}). One builder for both creation
 * paths (user-created and migration baseline) so the event shape can never diverge.
 *
 * <p>There is deliberately NO selected-pointer event: no accepted contract for one exists, and
 * inventing a speculative public event is out of scope (see {@link PreparationService#selectPreparation}).
 */
final class PreparationEvents {

  static final String EVENT_TYPE = "preparation.preparationCreated";
  static final String EVENT_CONTRACT_VERSION = "1.0.0"; // MAJOR pinned to the accepted W3-A contract
  static final String AGGREGATE_TYPE = "preparation";
  static final String PRODUCER = "platform-preparation";

  private PreparationEvents() {}

  /**
   * @param correlationId a strict LineageId — the caller's request lineage, or the migration run key
   * @param occurredAt the committing-transaction time the caller read from its clock
   */
  static OutboxEnvelope created(Preparation preparation, String correlationId, Instant occurredAt) {
    return new OutboxEnvelope(
        UUID.randomUUID().toString(),
        EVENT_TYPE,
        EVENT_CONTRACT_VERSION,
        occurredAt.toString(),
        PRODUCER,
        correlationId,
        null, // causationId — a root fact (a create command / a migration run), never caused by another event
        AGGREGATE_TYPE,
        preparation.id().toString(),
        null, // aggregateVersion — Preparation creation is a single fact, not an ordered stream
        null,
        null,
        Map.of(
            "preparationId", preparation.id().toString(),
            "userId", preparation.userId().toString(),
            "examVersionId", preparation.examVersionId().toString(),
            "curriculumVersionId", preparation.curriculumVersionId().toString()));
  }
}
