package dev.kpssos.platform.assessment.domain.history;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One historical (legacy) deneme as the T7 hash sees it (Wave 9 W9-D; WAVE9_EXECUTION_BRIEF T7): the members {@code id,
 * userId, date, name, publisher, note, type, durationMin, totalQuestions, createdAt, updatedAt, subjects, topics}.
 *
 * <p>Every value is required except the nullable legacy columns ({@code publisher}, {@code note}, {@code durationMin});
 * {@code ""} stays {@code ""} and is never folded into {@code null}. Strings are kept verbatim (no trim, no Unicode
 * normalization). Timestamps must be microsecond-representable (the legacy {@code timestamptz} precision); a value with
 * sub-microsecond digits is a defect and is refused. A section's {@code net} must be exact at scale 2. Subject and topic
 * lines may be given in any order; a repeated {@code subjectId} / {@code topicId} is refused (the legacy {@code UNIQUE}).
 */
public record HistoricalResultRecord(
    UUID id,
    UUID userId,
    LocalDate date,
    String name,
    String publisher,
    String note,
    String type,
    Integer durationMin,
    int totalQuestions,
    Instant createdAt,
    Instant updatedAt,
    List<SubjectLine> subjects,
    List<TopicLine> topics) {

  /** One {@code exam_subject_results} row: counts and the net as recorded. */
  public record SubjectLine(String subjectId, int correct, int wrong, int blank, BigDecimal net) {

    public SubjectLine {
      Objects.requireNonNull(subjectId, "subjectId");
      Objects.requireNonNull(net, "net");
      if (correct < 0 || wrong < 0 || blank < 0) {
        throw new IllegalArgumentException("subject counts must not be negative");
      }
      try {
        net = net.setScale(2);
      } catch (ArithmeticException e) {
        throw new IllegalArgumentException("net must be exact at scale 2");
      }
    }
  }

  /** One {@code exam_topic_results} row: counts only (the legacy topic row has no net). */
  public record TopicLine(String topicId, int correctCount, int wrongCount, int blankCount) {

    public TopicLine {
      Objects.requireNonNull(topicId, "topicId");
      if (correctCount < 0 || wrongCount < 0 || blankCount < 0) {
        throw new IllegalArgumentException("topic counts must not be negative");
      }
    }
  }

  public HistoricalResultRecord {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(date, "date");
    Objects.requireNonNull(name, "name");
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(createdAt, "createdAt");
    Objects.requireNonNull(updatedAt, "updatedAt");
    Objects.requireNonNull(subjects, "subjects");
    Objects.requireNonNull(topics, "topics");
    requireMicros(createdAt, "createdAt");
    requireMicros(updatedAt, "updatedAt");
    if (date.getYear() < 0 || date.getYear() > 9999) {
      throw new IllegalArgumentException("date must have a 4-digit year");
    }
    Set<String> subjectIds = new HashSet<>();
    for (SubjectLine s : subjects) {
      if (!subjectIds.add(Objects.requireNonNull(s, "subject").subjectId())) {
        throw new IllegalArgumentException("a subjectId appears twice in one record");
      }
    }
    Set<String> topicIds = new HashSet<>();
    for (TopicLine t : topics) {
      if (!topicIds.add(Objects.requireNonNull(t, "topic").topicId())) {
        throw new IllegalArgumentException("a topicId appears twice in one record");
      }
    }
    subjects = List.copyOf(subjects);
    topics = List.copyOf(topics);
  }

  private static void requireMicros(Instant instant, String field) {
    if (instant.getNano() % 1_000 != 0) {
      throw new IllegalArgumentException(field + " has sub-microsecond precision");
    }
  }
}
