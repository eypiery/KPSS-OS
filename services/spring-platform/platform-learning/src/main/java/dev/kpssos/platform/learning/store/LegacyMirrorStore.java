package dev.kpssos.platform.learning.store;

import dev.kpssos.platform.learning.port.LegacyTags;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The five legacy mirrors (WAVE7_EXECUTION_BRIEF §2 T2 item 2, T19, T22): mutable, keyed by the legacy id (topic
 * progress by {@code (user_id, topic_key)}), stored in canonical mirror form. Mirrors follow legacy edits and
 * deletions. {@code rowSha256} is computed over the canonical mirror form, never over raw text. Implemented by W7-E.
 */
public interface LegacyMirrorStore {

  /** Bookkeeping of one mirror row. */
  record MirrorMeta(String rowSha256, long sourcePosition, LearningOrigin origin, Instant migratedAt, Instant mirroredAt) {
    public MirrorMeta {
      StoreValues.sha256(rowSha256, "rowSha256");
      if (sourcePosition < 0) {
        throw new IllegalArgumentException("sourcePosition is never negative");
      }
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(mirroredAt, "mirroredAt");
    }
  }

  /**
   * A free-text (or {@code mastery_components}) value in canonical form: the digest pair always, the raw value only when
   * a baseline / re-baseline wrote it ({@code null} after a tail update, whose fact carries only the digest; T19).
   *
   * @param raw the raw value, or {@code null} when unknown
   * @param sha256 lowercase hex sha256 of the UTF-8 bytes
   * @param length UTF-8 byte count
   */
  record DigestedText(String raw, String sha256, int length) {
    public DigestedText {
      StoreValues.sha256(sha256, "sha256");
      if (length < 0) {
        throw new IllegalArgumentException("length is never negative");
      }
    }
  }

  /**
   * {@code wrong_answers.tags} in canonical form: the digest of the canonical JSON array and the leaf count ({@code
   * cardinality}) always, the raw value in its lossless {@link LegacyTags} form (NULL elements and the sub-arrays of a
   * multi-dimensional TEXT[] kept) only when a baseline / re-baseline wrote it ({@code null} after a tail update).
   */
  record DigestedTags(List<Object> raw, String sha256, int count) {
    public DigestedTags {
      raw = raw == null ? null : LegacyTags.copyOf(raw);
      StoreValues.sha256(sha256, "sha256");
      if (count < 0) {
        throw new IllegalArgumentException("count is never negative");
      }
    }
  }

  /** One mirrored row of any of the five datasets. */
  sealed interface MirrorRow permits StudySession, WrongAnswer, SrItem, SrReview, TopicProgress {
    LearningDataset dataset();

    UUID userId();

    /** The legacy key: the row id as text, or the topic key for topic progress. */
    String legacyRef();

    MirrorMeta meta();
  }

  /** {@code legacy_study_session}; {@code source} is {@code null} iff the legacy column is NULL. */
  record StudySession(
      UUID id,
      UUID userId,
      String date,
      String subjectId,
      String topicId,
      UUID taskId,
      int questionCount,
      int correct,
      int wrong,
      int blank,
      Integer durationMin,
      DigestedText source,
      String createdAt,
      MirrorMeta meta)
      implements MirrorRow {
    public StudySession {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(userId, "userId");
      StoreValues.dateToken(date, "date");
      StoreValues.code(subjectId, 128, "subjectId");
      StoreValues.code(topicId, 128, "topicId");
      StoreValues.smallint(questionCount, "questionCount");
      StoreValues.smallint(correct, "correct");
      StoreValues.smallint(wrong, "wrong");
      StoreValues.smallint(blank, "blank");
      if (durationMin != null) {
        StoreValues.smallint(durationMin, "durationMin");
      }
      StoreValues.timestampToken(createdAt, "createdAt");
      Objects.requireNonNull(meta, "meta");
    }

    @Override
    public LearningDataset dataset() {
      return LearningDataset.STUDY_SESSION;
    }

    @Override
    public String legacyRef() {
      return id.toString();
    }
  }

  /** {@code legacy_wrong_answer}; {@code photo_path} is reduced to {@code hasPhoto}; {@code source} null iff legacy NULL. */
  record WrongAnswer(
      UUID id,
      UUID userId,
      String subjectId,
      String topicId,
      boolean hasPhoto,
      DigestedText source,
      String difficulty,
      String mistakeReason,
      DigestedText correctReasoning,
      DigestedTags tags,
      String status,
      int consecutiveCorrect,
      UUID examId,
      String createdAt,
      String updatedAt,
      MirrorMeta meta)
      implements MirrorRow {
    public WrongAnswer {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(userId, "userId");
      StoreValues.code(subjectId, 128, "subjectId");
      StoreValues.code(topicId, 128, "topicId");
      StoreValues.code(difficulty, 24, "difficulty");
      StoreValues.code(mistakeReason, 128, "mistakeReason");
      Objects.requireNonNull(correctReasoning, "correctReasoning");
      Objects.requireNonNull(tags, "tags");
      StoreValues.code(status, 24, "status");
      StoreValues.smallint(consecutiveCorrect, "consecutiveCorrect");
      StoreValues.timestampToken(createdAt, "createdAt");
      StoreValues.timestampToken(updatedAt, "updatedAt");
      Objects.requireNonNull(meta, "meta");
    }

    @Override
    public LearningDataset dataset() {
      return LearningDataset.WRONG_ANSWER;
    }

    @Override
    public String legacyRef() {
      return id.toString();
    }
  }

  /** {@code legacy_sr_item}; {@code refType} / {@code status} raw, {@code currentStep} possibly off-ladder (T22). */
  record SrItem(
      UUID id,
      UUID userId,
      String refType,
      String topicId,
      UUID wrongAnswerId,
      int currentStep,
      String nextReviewDate,
      String status,
      int lapseCount,
      String createdAt,
      String updatedAt,
      MirrorMeta meta)
      implements MirrorRow {
    public SrItem {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(userId, "userId");
      StoreValues.code(refType, 24, "refType");
      if (topicId != null) {
        StoreValues.code(topicId, 128, "topicId");
      }
      StoreValues.smallint(currentStep, "currentStep");
      StoreValues.dateToken(nextReviewDate, "nextReviewDate");
      StoreValues.code(status, 24, "status");
      StoreValues.smallint(lapseCount, "lapseCount");
      StoreValues.timestampToken(createdAt, "createdAt");
      StoreValues.timestampToken(updatedAt, "updatedAt");
      Objects.requireNonNull(meta, "meta");
    }

    @Override
    public LearningDataset dataset() {
      return LearningDataset.SR_ITEM;
    }

    @Override
    public String legacyRef() {
      return id.toString();
    }
  }

  /** {@code legacy_sr_review}; {@code result} raw. */
  record SrReview(
      UUID id, UUID userId, UUID srItemId, String reviewedAt, String result, int stepBefore, int stepAfter, MirrorMeta meta)
      implements MirrorRow {
    public SrReview {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(srItemId, "srItemId");
      StoreValues.timestampToken(reviewedAt, "reviewedAt");
      StoreValues.code(result, 24, "result");
      StoreValues.smallint(stepBefore, "stepBefore");
      StoreValues.smallint(stepAfter, "stepAfter");
      Objects.requireNonNull(meta, "meta");
    }

    @Override
    public LearningDataset dataset() {
      return LearningDataset.SR_REVIEW;
    }

    @Override
    public String legacyRef() {
      return id.toString();
    }
  }

  /**
   * {@code legacy_topic_progress}. {@code masteryComponents} is {@code null} iff legacy {@code mastery_components} is
   * NULL. {@code masteryCause} / {@code masteryPosition} name the latest applied {@code topic.progress.changed} fact
   * (both {@code null} for a row only the baseline wrote; T20).
   */
  record TopicProgress(
      UUID userId,
      String topicKey,
      boolean isCompleted,
      int masteryScore,
      DigestedText masteryComponents,
      boolean masteryCalculated,
      String masteryCalculatedAt,
      String masteryCause,
      Long masteryPosition,
      String createdAt,
      MirrorMeta meta)
      implements MirrorRow {

    /** The four producer-defined causes of {@code topic.progress.changed} v1. */
    public static final List<String> CAUSES = List.of("topic_completed", "mastery_updated", "cron_mastery", "import_backup");

    public TopicProgress {
      Objects.requireNonNull(userId, "userId");
      StoreValues.code(topicKey, 128, "topicKey");
      StoreValues.smallint(masteryScore, "masteryScore");
      if (masteryCalculatedAt != null) {
        if (!masteryCalculated) {
          throw new IllegalArgumentException("a calculated-at token implies masteryCalculated");
        }
        StoreValues.timestampToken(masteryCalculatedAt, "masteryCalculatedAt");
      }
      if ((masteryCause == null) != (masteryPosition == null)) {
        throw new IllegalArgumentException("masteryCause and masteryPosition are set together");
      }
      if (masteryCause != null && (!CAUSES.contains(masteryCause) || masteryPosition < 1)) {
        throw new IllegalArgumentException("unknown mastery cause or non-positive position");
      }
      StoreValues.timestampToken(createdAt, "createdAt");
      Objects.requireNonNull(meta, "meta");
    }

    @Override
    public LearningDataset dataset() {
      return LearningDataset.TOPIC_PROGRESS;
    }

    @Override
    public String legacyRef() {
      return topicKey;
    }
  }

  /** Inserts or replaces the mirror row of {@code row.legacyRef()} (the first write's origin and migrated_at are kept). */
  void upsert(MirrorRow row);

  /** Deletes one mirrored row; {@code true} iff a row was deleted. */
  boolean delete(LearningDataset dataset, UUID userId, String legacyRef);

  /** One mirrored row, if present. */
  Optional<MirrorRow> find(LearningDataset dataset, UUID userId, String legacyRef);

  /** Every mirrored row of a learner in one dataset, ordered by legacy ref. */
  List<MirrorRow> listForUser(LearningDataset dataset, UUID userId);

  /** Deletes every mirrored row of a learner in every dataset (the re-baseline path); returns the row count. */
  int deleteAllForUser(UUID userId);
}
