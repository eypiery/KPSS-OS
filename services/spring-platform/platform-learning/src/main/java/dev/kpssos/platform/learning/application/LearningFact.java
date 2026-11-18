package dev.kpssos.platform.learning.application;

import dev.kpssos.contracts.generated.SrItemStateChangedPayload;
import dev.kpssos.contracts.generated.SrReviewRecordedPayload;
import dev.kpssos.contracts.generated.StudySessionStateChangedPayload;
import dev.kpssos.contracts.generated.TopicProgressChangedPayload;
import dev.kpssos.contracts.generated.WrongAnswerChangedPayload;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

/**
 * One VALIDATED {@code learning_fact_stream} fact (WAVE7_EXECUTION_BRIEF §2 T4, §4 W7-C / W7-F): the envelope identity
 * the consumer orders and receipts by, plus the payload deserialized into C's generated contract type. Only {@code
 * shadow.LearningFactEnvelopeValidator} creates one, so every instance passed the closed-payload, required-field, T22 bound and
 * coupling checks.
 */
public sealed interface LearningFact
    permits LearningFact.TopicProgressChanged,
        LearningFact.WrongAnswerChanged,
        LearningFact.SrReviewRecorded,
        LearningFact.StudySessionStateChanged,
        LearningFact.SrItemStateChanged {

  /**
   * The envelope identity of a fact.
   *
   * @param eventId the envelope {@code eventId} (equals the backbone row's {@code event_id})
   * @param eventType one of the five types
   * @param userId the learner ({@code aggregateId} = {@code payload.userId})
   * @param sequence the learner's {@code learning_fact_stream} position ({@code aggregateVersion}, at least 1)
   * @param occurredAt the envelope {@code occurredAt}
   * @param payloadDigest sha256 of the backbone row's canonical envelope text (the receipt's payload digest)
   */
  record Header(UUID eventId, String eventType, UUID userId, long sequence, Instant occurredAt, String payloadDigest) {
    public Header {
      Objects.requireNonNull(eventId, "eventId");
      Objects.requireNonNull(eventType, "eventType");
      Objects.requireNonNull(userId, "userId");
      if (sequence < 1) {
        throw new IllegalArgumentException("a learning fact sequence starts at 1");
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

  /** {@code topic.progress.changed} v1. */
  record TopicProgressChanged(Header header, TopicProgressChangedPayload payload) implements LearningFact {
    public TopicProgressChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }

  /** {@code wrong.answer.changed} v1. */
  record WrongAnswerChanged(Header header, WrongAnswerChangedPayload payload) implements LearningFact {
    public WrongAnswerChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }

  /** {@code sr.review.recorded} v1. */
  record SrReviewRecorded(Header header, SrReviewRecordedPayload payload) implements LearningFact {
    public SrReviewRecorded {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }

  /** {@code study.session.state.changed} v1. */
  record StudySessionStateChanged(Header header, StudySessionStateChangedPayload payload) implements LearningFact {
    public StudySessionStateChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }

  /** {@code sr.item.state.changed} v1. */
  record SrItemStateChanged(Header header, SrItemStateChangedPayload payload) implements LearningFact {
    public SrItemStateChanged {
      Objects.requireNonNull(header, "header");
      Objects.requireNonNull(payload, "payload");
    }
  }
}
