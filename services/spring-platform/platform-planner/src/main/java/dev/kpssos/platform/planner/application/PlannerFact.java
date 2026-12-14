package dev.kpssos.platform.planner.application;

import dev.kpssos.contracts.generated.PlannerProgramDayStateChangedPayload;
import dev.kpssos.contracts.generated.PlannerTaskStateChangedPayload;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * W8-F — one VALIDATED {@code learner_planner_facts} fact (WAVE8_EXECUTION_BRIEF §2 T4, §4 W8-C / W8-F): the envelope
 * identity the shadow consumer orders and receipts by, plus the payload deserialized into W8-C's generated contract
 * type. Only {@code shadow.PlannerFactEnvelopeValidator} creates one in production, so every instance passed the
 * closed-payload, required-field, T22 bound, coupling and row-digest checks.
 */
public sealed interface PlannerFact permits PlannerFact.TaskStateChanged, PlannerFact.ProgramDayStateChanged {

  /**
   * The envelope identity of a fact.
   *
   * @param eventId the envelope {@code eventId} (equals the backbone row's {@code event_id})
   * @param eventType one of the two {@code learner_planner_facts} types
   * @param userId the learner ({@code aggregateId} = {@code payload.userId})
   * @param sequence the learner's {@code planner_fact_stream} position ({@code aggregateVersion}, at least 1)
   * @param occurredAt the envelope {@code occurredAt}
   * @param payloadDigest sha256 of the backbone row's canonical envelope text (the receipt's payload digest)
   */
  record Header(UUID eventId, String eventType, UUID userId, long sequence, Instant occurredAt, String payloadDigest) {
    public Header {
      Objects.requireNonNull(eventId, "eventId");
      if (!PlannerShadowCursorStore.EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learner_planner_facts event type");
      }
      Objects.requireNonNull(userId, "userId");
      if (sequence < 1) {
        throw new IllegalArgumentException("a planner fact sequence starts at 1");
      }
      Objects.requireNonNull(occurredAt, "occurredAt");
      Objects.requireNonNull(payloadDigest, "payloadDigest");
    }
  }

  Header header();

  default UUID eventId() {
    return header().eventId();
  }

  default String eventType() {
    return header().eventType();
  }

  default UUID userId() {
    return header().userId();
  }

  default long sequence() {
    return header().sequence();
  }

  default Instant occurredAt() {
    return header().occurredAt();
  }

  default String payloadDigest() {
    return header().payloadDigest();
  }

  /** {@code planner.task.state.changed} v1: the full state of one legacy {@code tasks} row after a write. */
  record TaskStateChanged(Header header, PlannerTaskStateChangedPayload payload) implements PlannerFact {
    public TaskStateChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }

  /** {@code planner.program-day.state.changed} v1: the full state of one legacy {@code program_days} row after a write. */
  record ProgramDayStateChanged(Header header, PlannerProgramDayStateChangedPayload payload) implements PlannerFact {
    public ProgramDayStateChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }
}
