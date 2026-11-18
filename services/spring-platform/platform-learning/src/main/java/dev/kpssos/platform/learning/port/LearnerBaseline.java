package dev.kpssos.platform.learning.port;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * One learner's legacy Learning state as served by {@code progress.get-learning-baseline} v1 (WAVE7_EXECUTION_BRIEF §2
 * T6 / T19 / T22, §4 W7-C): the five progress-api datasets RAW (free text included — the response is not an outbox
 * envelope), plus the learner's {@link StreamWatermark}. No Preparation key exists anywhere in it (T8).
 *
 * <p>Lossless legacy values (T22): enum-like {@code VARCHAR(24)} columns are open strings of 0-24 code points (empty and
 * unknown values included), {@code VARCHAR(128)} keys 0-128 code points, every SMALLINT column an integer in
 * -32 768..32 767 (no CHECK range assumed), and every DATE / TIMESTAMPTZ column its fixed-width token: {@code
 * YYYY-MM-DD} (DATE), {@code YYYY-MM-DDTHH:MM:SS.ffffffZ} (TIMESTAMPTZ, UTC, microseconds) or the literal {@value
 * #UNREPRESENTABLE}. Tokens stay {@code String}s here on purpose: a BC, five-digit-year or infinite legacy date has no
 * {@code LocalDate} / {@code Instant} form and must still be mirrored exactly.
 *
 * <p>{@code photo_path} is reduced to {@code hasPhoto}; {@code mastery_components} is its PostgreSQL {@code ::text}
 * rendering ({@code masteryComponentsText}, T19). {@code user_topic_progress.id}, {@code mastery_input_version} and
 * {@code updated_at} are not carried: the nightly cron bumps them with no fact, so they are outside the canonical
 * mirror form (T19, D-W7-14).
 */
public record LearnerBaseline(
    UUID userId,
    StreamWatermark watermark,
    List<StudySessionRow> studySessions,
    List<WrongAnswerRow> wrongAnswers,
    List<SrItemRow> srItems,
    List<SrReviewRow> srReviews,
    List<TopicProgressRow> topicProgress) {

  /** The token of a legacy date / timestamp with no ISO form (BC, a year above 9999, +/-infinity). */
  public static final String UNREPRESENTABLE = "UNREPRESENTABLE";

  private static final Pattern DATE_TOKEN = Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}|UNREPRESENTABLE)$");
  private static final Pattern TIMESTAMP_TOKEN =
      Pattern.compile("^([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{6}Z|UNREPRESENTABLE)$");

  public LearnerBaseline {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(watermark, "watermark");
    studySessions = List.copyOf(Objects.requireNonNull(studySessions, "studySessions"));
    wrongAnswers = List.copyOf(Objects.requireNonNull(wrongAnswers, "wrongAnswers"));
    srItems = List.copyOf(Objects.requireNonNull(srItems, "srItems"));
    srReviews = List.copyOf(Objects.requireNonNull(srReviews, "srReviews"));
    topicProgress = List.copyOf(Objects.requireNonNull(topicProgress, "topicProgress"));
  }

  /** True iff {@code token} is a valid T22 DATE token. */
  public static boolean isDateToken(String token) {
    return token != null && DATE_TOKEN.matcher(token).matches();
  }

  /** True iff {@code token} is a valid T22 TIMESTAMPTZ token (microsecond precision). */
  public static boolean isTimestampToken(String token) {
    return token != null && TIMESTAMP_TOKEN.matcher(token).matches();
  }

  static String requireDate(String token, String field) {
    if (!isDateToken(token)) {
      throw new IllegalArgumentException(field + " is not a T22 date token");
    }
    return token;
  }

  static String requireTimestamp(String token, String field) {
    if (!isTimestampToken(token)) {
      throw new IllegalArgumentException(field + " is not a T22 timestamp token");
    }
    return token;
  }

  static String requireCode(String value, int maxCodePoints, String field) {
    Objects.requireNonNull(value, field);
    if (value.codePointCount(0, value.length()) > maxCodePoints) {
      throw new IllegalArgumentException(field + " exceeds " + maxCodePoints + " code points");
    }
    return value;
  }

  static int requireSmallint(int value, String field) {
    if (value < Short.MIN_VALUE || value > Short.MAX_VALUE) {
      throw new IllegalArgumentException(field + " is outside the SMALLINT range");
    }
    return value;
  }

  /** One {@code study_sessions} row (C3: incl. subject, task, duration and source). */
  public record StudySessionRow(
      UUID id,
      String date,
      String subjectId,
      String topicId,
      UUID taskId,
      int questionCount,
      int correct,
      int wrong,
      int blank,
      Integer durationMin,
      String source,
      String createdAt) {

    public StudySessionRow {
      Objects.requireNonNull(id, "id");
      requireDate(date, "date");
      requireCode(subjectId, 128, "subjectId");
      requireCode(topicId, 128, "topicId");
      requireSmallint(questionCount, "questionCount");
      requireSmallint(correct, "correct");
      requireSmallint(wrong, "wrong");
      requireSmallint(blank, "blank");
      if (durationMin != null) {
        requireSmallint(durationMin, "durationMin");
      }
      requireTimestamp(createdAt, "createdAt");
    }
  }

  /**
   * One {@code wrong_answers} row ({@code photo_path} reduced to {@code hasPhoto}). {@code tags} is the raw TEXT[] in
   * its lossless {@link LegacyTags} form: strings, NULL elements and nested sub-arrays of a multi-dimensional value
   * (schema {@code LegacyTagsElement}, W7-C D8 / D9), deep-copied and unmodifiable; a shape no TEXT[] can have is
   * refused.
   */
  public record WrongAnswerRow(
      UUID id,
      String subjectId,
      String topicId,
      boolean hasPhoto,
      String source,
      String difficulty,
      String mistakeReason,
      String correctReasoning,
      List<Object> tags,
      String status,
      int consecutiveCorrect,
      UUID examId,
      String createdAt,
      String updatedAt) {

    public WrongAnswerRow {
      Objects.requireNonNull(id, "id");
      requireCode(subjectId, 128, "subjectId");
      requireCode(topicId, 128, "topicId");
      requireCode(difficulty, 24, "difficulty");
      requireCode(mistakeReason, 128, "mistakeReason");
      Objects.requireNonNull(correctReasoning, "correctReasoning");
      // TEXT[] may legally hold NULL elements and be multi-dimensional: copied deeply as-is, never flattened or dropped
      tags = LegacyTags.copyOf(tags);
      requireCode(status, 24, "status");
      requireSmallint(consecutiveCorrect, "consecutiveCorrect");
      requireTimestamp(createdAt, "createdAt");
      requireTimestamp(updatedAt, "updatedAt");
    }
  }

  /** One {@code sr_items} row ({@code refType} / {@code status} raw; a {@code yanlis} item has no topic). */
  public record SrItemRow(
      UUID id,
      String refType,
      String topicId,
      UUID wrongAnswerId,
      int currentStep,
      String nextReviewDate,
      String status,
      int lapseCount,
      String createdAt,
      String updatedAt) {

    public SrItemRow {
      Objects.requireNonNull(id, "id");
      requireCode(refType, 24, "refType");
      if (topicId != null) {
        requireCode(topicId, 128, "topicId");
      }
      requireSmallint(currentStep, "currentStep");
      requireDate(nextReviewDate, "nextReviewDate");
      requireCode(status, 24, "status");
      requireSmallint(lapseCount, "lapseCount");
      requireTimestamp(createdAt, "createdAt");
      requireTimestamp(updatedAt, "updatedAt");
    }
  }

  /** One {@code sr_reviews} row ({@code result} raw). */
  public record SrReviewRow(UUID id, UUID srItemId, String reviewedAt, String result, int stepBefore, int stepAfter) {

    public SrReviewRow {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(srItemId, "srItemId");
      requireTimestamp(reviewedAt, "reviewedAt");
      requireCode(result, 24, "result");
      requireSmallint(stepBefore, "stepBefore");
      requireSmallint(stepAfter, "stepAfter");
    }
  }

  /**
   * One {@code user_topic_progress} row in canonical form. {@code masteryCalculatedAt == null} with score 0 means the
   * mastery was never computed (C7), not a real 0.
   */
  public record TopicProgressRow(
      String topicKey,
      boolean isCompleted,
      int masteryScore,
      String masteryComponentsText,
      String masteryCalculatedAt,
      String createdAt) {

    public TopicProgressRow {
      requireCode(topicKey, 128, "topicKey");
      requireSmallint(masteryScore, "masteryScore");
      if (masteryCalculatedAt != null) {
        requireTimestamp(masteryCalculatedAt, "masteryCalculatedAt");
      }
      requireTimestamp(createdAt, "createdAt");
    }
  }
}
