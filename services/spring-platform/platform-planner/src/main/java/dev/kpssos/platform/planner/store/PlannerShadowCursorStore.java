package dev.kpssos.platform.planner.store;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The shadow consumer's per-learner cursor, receipts and incidents, all through the V020 SECURITY DEFINER functions only
 * ({@code planner_shadow_open_cursor}, {@code _claim_cursor}, {@code _record_applied}, {@code _record_hold}, {@code
 * _record_incident}; WAVE8_EXECUTION_BRIEF §2 T2 item 7). The runtime role has no raw INSERT / UPDATE on those tables.
 * One cursor per {@code (consumer, learner)}: the stream key is the learner id. Implemented by W8-E; used by the shadow
 * (W8-F) and the reconciliation (W8-K).
 *
 * <p>Refusals surface as exceptions carrying the function's SQLSTATE: {@code PS001} not settled / no completed backfill
 * for the learner, {@code PS002} a rebase would move back, {@code PS003} stream not open, {@code PS004} stream halted,
 * {@code PS005} not {@code applied_sequence + 1}, {@code PS009} invalid argument.
 */
public interface PlannerShadowCursorStore {

  enum CursorStatus {
    OPEN,
    HOLDING,
    HALTED
  }

  enum IncidentKind {
    INVALID_FACT,
    STALE_PRIOR_STATE,
    DOMAIN_RULE_DIVERGENCE,
    APPLY_REJECTED,
    EFFECT_MISMATCH,
    UNEXPECTED_FAILURE,
    SEQUENCE_GAP,
    REPLAY_CONFLICT
  }

  /** The two {@code learner_planner_facts} event types the shadow consumes (T4). */
  List<String> EVENT_TYPES = List.of("planner.program-day.state.changed", "planner.task.state.changed");

  record CursorRow(
      String consumerName,
      UUID userId,
      String baseRunKey,
      long baseWatermark,
      long appliedSequence,
      UUID lastEventId,
      CursorStatus status,
      Instant holdingSince,
      int holdPasses,
      UUID haltedIncidentId,
      long appliedCount,
      int rebaseCount) {
    public CursorRow {
      Objects.requireNonNull(consumerName, "consumerName");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(baseRunKey, "baseRunKey");
      Objects.requireNonNull(status, "status");
    }
  }

  /** One applied fact's receipt. */
  record AppliedFact(long streamPosition, UUID eventId, String eventType, String payloadDigest, Instant occurredAt) {
    public AppliedFact {
      if (streamPosition < 1) {
        throw new IllegalArgumentException("streamPosition starts at 1");
      }
      Objects.requireNonNull(eventId, "eventId");
      if (!EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learner_planner_facts event type: " + eventType);
      }
      PlannerLegacyValues.requireSha256(payloadDigest, "payloadDigest");
      Objects.requireNonNull(occurredAt, "occurredAt");
    }
  }

  /** One incident (keys, codes and digests only — never row values or bodies). */
  record Incident(IncidentKind kind, Long streamPosition, UUID eventId, String eventType, String detail, List<String> refs, String payloadDigest) {
    public Incident {
      Objects.requireNonNull(kind, "kind");
      if (eventType != null && !EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learner_planner_facts event type: " + eventType);
      }
      PlannerLegacyValues.requireToken(detail, 2000, "detail");
      refs = List.copyOf(Objects.requireNonNull(refs, "refs"));
      if (refs.size() > 200) {
        throw new IllegalArgumentException("at most 200 refs");
      }
      if (payloadDigest != null) {
        PlannerLegacyValues.requireSha256(payloadDigest, "payloadDigest");
      }
    }
  }

  /**
   * {@code planner_shadow_open_cursor}: open the learner's stream at its latest completed checkpoint (the backfill
   * watermark's {@code plannerFactStream}, derived server-side and never taken from the caller), or rebase it onto a
   * newer one. A rebase below the applied sequence is refused ({@code PS002}). Runtime role only.
   */
  CursorRow open(String consumerName, UUID userId);

  /** {@code planner_shadow_claim_cursor}: lock the learner's cursor for the caller's transaction. */
  CursorRow claim(String consumerName, UUID userId);

  /** {@code planner_shadow_record_applied}: receipt + cursor advance (strictly {@code applied_sequence + 1}). */
  long recordApplied(String consumerName, UUID userId, AppliedFact fact);

  /** {@code planner_shadow_record_hold}: one more HOLD pass on a sequence gap; returns the new pass count. */
  int recordHold(String consumerName, UUID userId);

  /** {@code planner_shadow_record_incident}: persist an incident and halt the learner's stream. */
  UUID recordIncident(String consumerName, UUID userId, Incident incident);

  /** The learner's cursor, if open (a plain read; does not lock). */
  Optional<CursorRow> find(String consumerName, UUID userId);
}
