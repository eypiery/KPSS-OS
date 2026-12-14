package dev.kpssos.platform.assessment.application;

import dev.kpssos.platform.assessment.domain.attempt.Attempt;
import dev.kpssos.platform.assessment.domain.grading.QuestionOutcome;
import dev.kpssos.platform.assessment.domain.grading.SectionTally;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * Builds the {@code assessment.attempt.completed} v1 envelope (WAVE9_EXECUTION_BRIEF T6 and §4 W9-C) for one submitted
 * attempt. Envelope as {@code assessment-exam-changed} v1 (strict enriched new-producer shape); producer {@value
 * #PRODUCER}, aggregate {@value #AGGREGATE_TYPE} = the attempt.
 *
 * <p><b>Payload bound (T6):</b> per question only {@code {questionVersionId, outcome}}. No selected option, no key, no
 * content hash and no concept id ever ride along: a consumer reads hash and concepts from the immutable {@code
 * pinned_question} row of that id. At n = 120 with 6 sections the envelope stays far below the outbox CHECK {@code
 * pg_column_size(envelope) <= 16384}.
 *
 * <p>Identity is deterministic per attempt: {@code eventId = nameUUID("kpss-os:assessment:v1:attempt-completed-event:"
 * + attemptId)}, so a replayed submit could never mint a second event id. {@code correlationId} = the attempt id (a
 * strict LineageId), {@code causationId} = {@code null} (a submit is a root fact), {@code aggregateVersion} = 1 (the
 * attempt's first and only completion).
 */
public final class AttemptCompletedEvents {

  public static final String EVENT_TYPE = "assessment.attempt.completed";
  /** MAJOR pinned to the v1 contract. */
  public static final String CONTRACT_VERSION = "1.0.0";
  public static final String AGGREGATE_TYPE = "assessment_attempt";
  public static final String PRODUCER = "kpss-platform-assessment";

  static final String EVENT_ID_PATH = "kpss-os:assessment:v1:attempt-completed-event:";

  /** RFC 3339 UTC, exactly 6 fraction digits and {@code Z} (the T7 timestamp form). */
  public static final DateTimeFormatter TIMESTAMP = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSSSSS'Z'").withZone(ZoneOffset.UTC);

  private AttemptCompletedEvents() {}

  /** The deterministic event id of {@code attemptId}'s completion. */
  public static UUID eventId(UUID attemptId) {
    return UUID.nameUUIDFromBytes((EVENT_ID_PATH + Objects.requireNonNull(attemptId, "attemptId")).getBytes(StandardCharsets.UTF_8));
  }

  /** The completed envelope of {@code attempt} graded as {@code sections} / {@code questions} at {@code completedAt}. */
  public static OutboxEnvelope envelope(Attempt attempt, List<SectionTally> sections, List<QuestionOutcome> questions, Instant completedAt) {
    Objects.requireNonNull(attempt, "attempt");
    Objects.requireNonNull(completedAt, "completedAt");
    String at = TIMESTAMP.format(completedAt);
    return new OutboxEnvelope(
        eventId(attempt.id()).toString(),
        EVENT_TYPE,
        CONTRACT_VERSION,
        at,
        PRODUCER,
        attempt.id().toString(),
        null,
        AGGREGATE_TYPE,
        attempt.id().toString(),
        1L,
        null,
        null,
        payload(attempt, sections, questions, at));
  }

  /** The closed payload object, members in the contract order. */
  static Map<String, Object> payload(Attempt attempt, List<SectionTally> sections, List<QuestionOutcome> questions, String completedAt) {
    if (questions.size() != attempt.questionCount()) {
      throw new IllegalArgumentException("one outcome per attempt question is required");
    }
    Map<String, Object> p = new LinkedHashMap<>();
    p.put("attemptId", attempt.id().toString());
    p.put("userId", attempt.userId().toString());
    p.put("preparationId", attempt.preparationId().toString());
    p.put("examVersionId", attempt.examVersionId().toString());
    p.put("scoringPolicyId", attempt.scoringPolicyId().toString());
    p.put("completedAt", completedAt);
    List<Map<String, Object>> s = new ArrayList<>(sections.size());
    for (SectionTally t : sections) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("subject", t.section());
      m.put("correct", t.correct());
      m.put("wrong", t.wrong());
      m.put("blank", t.blank());
      m.put("net", t.net());
      s.add(m);
    }
    p.put("sections", s);
    List<Map<String, Object>> q = new ArrayList<>(questions.size());
    for (QuestionOutcome o : questions) {
      Map<String, Object> m = new LinkedHashMap<>();
      m.put("questionVersionId", o.questionVersionId().toString());
      m.put("outcome", o.outcome().name());
      q.add(m);
    }
    p.put("questions", q);
    return p;
  }
}
