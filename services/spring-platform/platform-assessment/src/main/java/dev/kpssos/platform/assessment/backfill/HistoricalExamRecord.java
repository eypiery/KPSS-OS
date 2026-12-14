package dev.kpssos.platform.assessment.backfill;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One legacy {@code exams} row with its subject and topic results, exactly as the exams-api baseline query
 * ({@code assessment.get-historical-results-baseline} v1) carries it (WAVE9_EXECUTION_BRIEF §2 T7 / T8, §4 W9-C / W9-H).
 *
 * <p>Values are carried verbatim: {@code name}, {@code publisher}, {@code note} and {@code type} are never trimmed or
 * normalized; {@code ""} stays {@code ""} (≠ {@code null}); timestamps keep their microseconds; {@code net} is the legacy
 * recorded {@code NUMERIC(5,2)} value at scale 2 (never recomputed). Bounds follow the exams DDL ({@code SMALLINT}
 * counts, {@code total_questions > 0}, {@code duration_min IS NULL OR > 0}, {@code type VARCHAR(32)}, {@code subject_id}
 * / {@code topic_id VARCHAR(128)}, unique subject and topic per exam). A violation is a defect: it throws, nothing is
 * defaulted.
 */
public record HistoricalExamRecord(
    UUID id,
    UUID userId,
    LocalDate date,
    String name,
    String publisher,
    String type,
    Integer durationMin,
    int totalQuestions,
    String note,
    Instant createdAt,
    Instant updatedAt,
    List<SubjectResult> subjects,
    List<TopicResult> topics) {

  /** {@code exam_subject_results.subject_id} / {@code exam_topic_results.topic_id} are {@code VARCHAR(128)}. */
  public static final int MAX_LEGACY_ID_LENGTH = 128;

  /** {@code exams.type} is {@code VARCHAR(32)}. */
  public static final int MAX_TYPE_LENGTH = 32;

  /** {@code NUMERIC(5,2)}: strictly below 1000 in absolute value. */
  private static final BigDecimal NET_LIMIT = new BigDecimal("1000");

  public HistoricalExamRecord {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(date, "date");
    Objects.requireNonNull(name, "name");
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(createdAt, "createdAt");
    Objects.requireNonNull(updatedAt, "updatedAt");
    if (type.isEmpty() || type.length() > MAX_TYPE_LENGTH) {
      throw new IllegalArgumentException("type must be 1.." + MAX_TYPE_LENGTH + " characters");
    }
    if (durationMin != null && (durationMin <= 0 || durationMin > Short.MAX_VALUE)) {
      throw new IllegalArgumentException("durationMin must be NULL or 1..32767");
    }
    if (totalQuestions <= 0 || totalQuestions > Short.MAX_VALUE) {
      throw new IllegalArgumentException("totalQuestions must be 1..32767");
    }
    subjects = List.copyOf(Objects.requireNonNull(subjects, "subjects"));
    topics = List.copyOf(Objects.requireNonNull(topics, "topics"));
    Set<String> seenSubjects = new HashSet<>();
    for (SubjectResult s : subjects) {
      if (!seenSubjects.add(s.subjectId())) throw new IllegalArgumentException("a subject appears twice in one exam");
    }
    Set<String> seenTopics = new HashSet<>();
    for (TopicResult t : topics) {
      if (!seenTopics.add(t.topicId())) throw new IllegalArgumentException("a topic appears twice in one exam");
    }
  }

  /** One {@code exam_subject_results} row: counts and the legacy recorded net (scale 2). */
  public record SubjectResult(String subjectId, int correct, int wrong, int blank, BigDecimal net) {
    public SubjectResult {
      legacyId(subjectId, "subjectId");
      count(correct, "correct");
      count(wrong, "wrong");
      count(blank, "blank");
      Objects.requireNonNull(net, "net");
      try {
        net = net.setScale(2, java.math.RoundingMode.UNNECESSARY);
      } catch (ArithmeticException moreThanTwoDecimals) {
        throw new IllegalArgumentException("net carries more than two decimals");
      }
      if (net.abs().compareTo(NET_LIMIT) >= 0) throw new IllegalArgumentException("net is outside NUMERIC(5,2)");
    }
  }

  /** One {@code exam_topic_results} row: counts only (the legacy table has no net). */
  public record TopicResult(String topicId, int correctCount, int wrongCount, int blankCount) {
    public TopicResult {
      legacyId(topicId, "topicId");
      count(correctCount, "correctCount");
      count(wrongCount, "wrongCount");
      count(blankCount, "blankCount");
    }
  }

  private static void legacyId(String value, String field) {
    if (value == null || value.isEmpty() || value.length() > MAX_LEGACY_ID_LENGTH) {
      throw new IllegalArgumentException(field + " must be 1.." + MAX_LEGACY_ID_LENGTH + " characters");
    }
  }

  private static void count(int value, String field) {
    if (value < 0 || value > Short.MAX_VALUE) throw new IllegalArgumentException(field + " must be 0..32767");
  }
}
