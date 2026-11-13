package dev.kpssos.platform.questionbank.application;

import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.questionbank.domain.PublishedQuestionVersion;
import java.util.Objects;
import java.util.UUID;

/**
 * Builds the {@code question_bank.question_version.published} v1 envelope (contract {@code
 * events/question-bank-question-version-published.v1.json}) for one minted version, in the strict
 * enriched new-producer shape: aggregate = the question ({@value #AGGREGATE_TYPE}), {@code
 * aggregateVersion} = the gapless publish sequence, {@code causationId} = {@code null} (an authoring
 * publish is a root fact), payload = {@link PublishedQuestionVersion#eventPayload()} (CLOSED: identity +
 * learner-safe ids, never the answer key, rubric, rationale or any text).
 */
public final class QuestionVersionPublishedEvents {

  public static final String EVENT_TYPE = "question_bank.question_version.published";
  /** MAJOR pinned to the v1 contract. */
  public static final String CONTRACT_VERSION = "1.0.0";
  public static final String AGGREGATE_TYPE = "question_bank_question";
  public static final String PRODUCER = "platform-question-bank";

  private QuestionVersionPublishedEvents() {}

  public static OutboxEnvelope envelope(PublishedQuestionVersion version, UUID eventId, String correlationId) {
    Objects.requireNonNull(version, "version");
    Objects.requireNonNull(eventId, "eventId");
    return new OutboxEnvelope(
        eventId.toString(),
        EVENT_TYPE,
        CONTRACT_VERSION,
        version.publishedAtText(),
        PRODUCER,
        correlationId,
        null,
        AGGREGATE_TYPE,
        version.questionId().toString(),
        (long) version.publishSequence(),
        null,
        null,
        version.eventPayload());
  }
}
