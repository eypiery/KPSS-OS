package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The shadow consumer's per-learner cursor, receipts, incidents and the parity report write path, all through the V019
 * SECURITY DEFINER functions only ({@code learning_shadow_open_cursor}, {@code _claim_cursor}, {@code _record_applied},
 * {@code _record_hold}, {@code _record_incident}, {@code _record_consumer_incident}, {@code
 * learning_record_parity_report}; WAVE7_EXECUTION_BRIEF §2 T2
 * item 8, T5). The runtime role has no raw INSERT / UPDATE on those tables. One cursor per {@code (consumer, learner)}:
 * the stream key is the learner id. Implemented by W7-E; used by the shadow (W7-F) and the reconciliation (W7-K).
 *
 * <p>Refusals surface as exceptions carrying the function's SQLSTATE: {@code LS001} not settled / no completed backfill
 * for the learner, {@code LS002} a rebase would move back, {@code LS003} stream not open, {@code LS004} stream halted,
 * {@code LS005} not {@code applied_sequence + 1}, {@code LS009} invalid argument.
 */
public interface ShadowCursorStore {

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

  enum ParityVerdict {
    CLEAN,
    DRIFT,
    /** Zero compared learners — never reported as CLEAN. */
    NO_COMPARABLE_LEARNERS
  }

  /** The five {@code learning_fact_stream} event types the shadow consumes (T4). */
  List<String> EVENT_TYPES =
      List.of(
          "topic.progress.changed",
          "wrong.answer.changed",
          "sr.review.recorded",
          "study.session.state.changed",
          "sr.item.state.changed");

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

  /**
   * One applied fact's receipt.
   *
   * @param affectedTopicKeys the pre-image and post-image legacy topic keys of a {@code study.session.state.changed} or
   *     konu {@code sr.item.state.changed} fact (T20), at most 2; empty for every other fact
   */
  record AppliedFact(long streamPosition, UUID eventId, String eventType, String payloadDigest, List<String> affectedTopicKeys, Instant occurredAt) {
    public AppliedFact {
      if (streamPosition < 1) {
        throw new IllegalArgumentException("streamPosition starts at 1");
      }
      Objects.requireNonNull(eventId, "eventId");
      if (!EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learning_fact_stream event type: " + eventType);
      }
      StoreValues.sha256(payloadDigest, "payloadDigest");
      affectedTopicKeys = List.copyOf(Objects.requireNonNull(affectedTopicKeys, "affectedTopicKeys"));
      if (affectedTopicKeys.size() > 2) {
        throw new IllegalArgumentException("at most the pre-image and the post-image topic");
      }
      Objects.requireNonNull(occurredAt, "occurredAt");
    }
  }

  /** One incident (keys, codes and digests only — never row values or bodies). */
  record Incident(IncidentKind kind, Long streamPosition, UUID eventId, String eventType, String detail, List<String> refs, String payloadDigest) {
    public Incident {
      Objects.requireNonNull(kind, "kind");
      if (eventType != null && !EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learning_fact_stream event type: " + eventType);
      }
      StoreValues.token(detail, 2000, "detail");
      refs = List.copyOf(Objects.requireNonNull(refs, "refs"));
      if (refs.size() > 200) {
        throw new IllegalArgumentException("at most 200 refs");
      }
      if (payloadDigest != null) {
        StoreValues.sha256(payloadDigest, "payloadDigest");
      }
    }
  }

  /** The kinds of a consumer-level incident ({@code learning_consumer_incident.kind}). */
  enum ConsumerIncidentKind {
    /** An invalid learning-fact envelope that names NO learner (D-W7-F-incident-2). */
    INVALID_ENVELOPE
  }

  /**
   * One consumer-level incident (D-W7-F-incident-2): an invalid learning-fact envelope from which NO learner can be
   * derived (neither {@code envelope.aggregateId} nor {@code payload.userId} is a UUID), so it has no learner stream to
   * file a {@link Incident} on. Keyed by its backbone row: {@code backboneEventId} (the row's {@code event_id}) and
   * {@code backboneAppendXid} (its backbone transaction). Keys, codes and digests only.
   */
  record ConsumerIncident(
      ConsumerIncidentKind kind, UUID backboneEventId, long backboneAppendXid, String eventType, String detail, String payloadDigest) {
    public ConsumerIncident {
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(backboneEventId, "backboneEventId");
      if (backboneAppendXid < 1) {
        throw new IllegalArgumentException("backboneAppendXid is a real backbone transaction id (>= 1)");
      }
      if (eventType != null && !EVENT_TYPES.contains(eventType)) {
        throw new IllegalArgumentException("not a learning_fact_stream event type: " + eventType);
      }
      StoreValues.token(detail, 2000, "detail");
      if (payloadDigest != null) {
        StoreValues.sha256(payloadDigest, "payloadDigest");
      }
    }
  }

  /** One reconciliation report (W7-K); never CLEAN over zero compared learners. */
  record ParityReport(ParityVerdict verdict, int comparedCount, int notComparedCount, int driftCount, String summaryJson, String artifactSha256) {
    public ParityReport {
      Objects.requireNonNull(verdict, "verdict");
      if (comparedCount < 0 || notComparedCount < 0 || driftCount < 0) {
        throw new IllegalArgumentException("counts are never negative");
      }
      if ((verdict == ParityVerdict.NO_COMPARABLE_LEARNERS) != (comparedCount == 0)) {
        throw new IllegalArgumentException("NO_COMPARABLE_LEARNERS iff zero learners were compared");
      }
      if ((verdict == ParityVerdict.DRIFT) != (driftCount > 0)) {
        throw new IllegalArgumentException("DRIFT iff at least one drift");
      }
      Objects.requireNonNull(summaryJson, "summaryJson");
      if (artifactSha256 != null) {
        StoreValues.sha256(artifactSha256, "artifactSha256");
      }
    }
  }

  /**
   * {@code learning_shadow_open_cursor}: open the learner's stream at its latest completed checkpoint, or rebase it onto
   * a newer one (WAVE7_EXECUTION_BRIEF §4 W7-E's {@code openAt(watermark)}: the watermark is that checkpoint's
   * {@code learningFactStream}, derived server-side and never taken from the caller). A rebase below the applied
   * sequence is refused ({@code LS002}). Runtime role only (V019 §10): the backfill writes the checkpoint, the shadow
   * consumer (W7-F) opens / rebases the cursor; see {@code LearningSchema.BACKFILL_FUNCTIONS}.
   */
  CursorRow open(String consumerName, UUID userId);

  /** {@code learning_shadow_claim_cursor}: lock the learner's cursor for the caller's transaction. */
  CursorRow claim(String consumerName, UUID userId);

  /** {@code learning_shadow_record_applied}: receipt + cursor advance (strictly {@code applied_sequence + 1}). */
  long recordApplied(String consumerName, UUID userId, AppliedFact fact);

  /** {@code learning_shadow_record_hold}: one more HOLD pass on a sequence gap; returns the new pass count. */
  int recordHold(String consumerName, UUID userId);

  /** {@code learning_shadow_record_incident}: persist an incident and halt the learner's stream. */
  UUID recordIncident(String consumerName, UUID userId, Incident incident);

  /**
   * {@code learning_shadow_record_consumer_incident}: persist one consumer-level incident (D-W7-F-incident-2). Idempotent
   * per {@code (consumer, backboneEventId)}: a second call for the same backbone row inserts nothing and returns the
   * first row's id. Halts no learner stream.
   */
  UUID recordConsumerIncident(String consumerName, ConsumerIncident incident);

  /** {@code learning_record_parity_report}: append one reconciliation report. */
  UUID recordParityReport(ParityReport report);

  /** The learner's cursor, if open (a plain read; does not lock). */
  Optional<CursorRow> find(String consumerName, UUID userId);
}
