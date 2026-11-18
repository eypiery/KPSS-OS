package dev.kpssos.platform.learning.persistence;

import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LegacyTags;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedTags;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.DigestedText;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.MirrorMeta;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.MirrorRow;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.SrItem;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.SrReview;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.StudySession;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.TopicProgress;
import dev.kpssos.platform.learning.store.LegacyMirrorStore.WrongAnswer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * W7-E — THE canonical mirror form (WAVE7_EXECUTION_BRIEF §2 T19 / T22): the input of every mirror's {@code row_sha256},
 * of every baseline evidence {@code payload} / {@code payload_sha256}, of W7-K's checksums and of its TypeScript
 * recomputation. The same function applies to baseline rows (raw text known) and to tail facts (digests only), so a
 * tail row and a baseline row of the same legacy row hash identically.
 *
 * <p>The canonical JSON of each dataset ({@link CanonicalJson}: no whitespace, these key orders exactly):
 *
 * <ul>
 *   <li>{@code study_session}: {@code id, userId, date, subjectId, topicId, taskId|null, questionCount, correct, wrong,
 *       blank, durationMin|null, source: {sha256,length}|null, createdAt};
 *   <li>{@code wrong_answer}: {@code id, userId, subjectId, topicId, hasPhoto, source: {sha256,length}|null, difficulty,
 *       mistakeReason, correctReasoning: {sha256,length}, tags: {sha256,count}, status, consecutiveCorrect, examId|null,
 *       createdAt, updatedAt};
 *   <li>{@code sr_item}: {@code id, userId, refType, topicId|null, wrongAnswerId|null, currentStep, nextReviewDate,
 *       status, lapseCount, createdAt, updatedAt};
 *   <li>{@code sr_review}: {@code id, userId, srItemId, reviewedAt, result, stepBefore, stepAfter};
 *   <li>{@code topic_progress}: {@code userId, topicKey, isCompleted, masteryScore, masteryComponents:
 *       {sha256,length}|null, masteryCalculated, createdAt} — the legacy {@code id}, {@code mastery_input_version} and
 *       {@code updated_at} are excluded and {@code mastery_calculated_at} is reduced to its presence (D-W7-14).
 * </ul>
 *
 * Every legacy value is its T22 value (raw codes and keys, full SMALLINT range, date tokens incl. {@code
 * UNREPRESENTABLE}); free text and {@code mastery_components} are {@code {sha256 of the UTF-8 bytes, UTF-8 byte
 * length}}, {@code tags} is {@code {sha256 of the JCS JSON array, leaf count}}, {@code photo_path} is {@code hasPhoto}.
 */
public final class CanonicalMirrorForm {

  private CanonicalMirrorForm() {}

  // ---------------------------------------------------------------------------------------------- digests

  /** The {@code TextDigest} of one legacy free-text value; {@code null} for a SQL NULL. Keeps the raw value. */
  public static DigestedText text(String raw) {
    return raw == null ? null : new DigestedText(raw, CanonicalJson.sha256(raw), CanonicalJson.utf8Length(raw));
  }

  /**
   * The {@code TagsDigest} of {@code wrong_answers.tags} (T19, schema {@code TagsDigest}): SHA-256 of the UTF-8 bytes of
   * the JCS serialisation of the value exactly as {@code to_jsonb(tags)} renders it (order, nesting and NULL elements
   * kept; for strings, nulls and arrays JCS = {@code JSON.stringify}) and its PostgreSQL {@code cardinality} (leaf
   * count, NULL elements included). Keeps the raw value in its lossless {@link LegacyTags} form.
   */
  public static DigestedTags tags(List<?> raw) {
    List<Object> copy = LegacyTags.copyOf(raw);
    return new DigestedTags(copy, CanonicalJson.sha256(CanonicalJson.write(copy)), LegacyTags.cardinality(copy));
  }

  private static Map<String, Object> digest(DigestedText d) {
    if (d == null) {
      return null;
    }
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("sha256", d.sha256());
    m.put("length", d.length());
    return m;
  }

  private static Map<String, Object> digest(DigestedTags d) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("sha256", d.sha256());
    m.put("count", d.count());
    return m;
  }

  // ---------------------------------------------------------------------------------------------- canonical JSON

  public static String studySessionJson(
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
      String createdAt) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("userId", userId);
    m.put("date", date);
    m.put("subjectId", subjectId);
    m.put("topicId", topicId);
    m.put("taskId", taskId);
    m.put("questionCount", questionCount);
    m.put("correct", correct);
    m.put("wrong", wrong);
    m.put("blank", blank);
    m.put("durationMin", durationMin);
    m.put("source", digest(source));
    m.put("createdAt", createdAt);
    return CanonicalJson.write(m);
  }

  public static String wrongAnswerJson(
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
      String updatedAt) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("userId", userId);
    m.put("subjectId", subjectId);
    m.put("topicId", topicId);
    m.put("hasPhoto", hasPhoto);
    m.put("source", digest(source));
    m.put("difficulty", difficulty);
    m.put("mistakeReason", mistakeReason);
    m.put("correctReasoning", digest(correctReasoning));
    m.put("tags", digest(tags));
    m.put("status", status);
    m.put("consecutiveCorrect", consecutiveCorrect);
    m.put("examId", examId);
    m.put("createdAt", createdAt);
    m.put("updatedAt", updatedAt);
    return CanonicalJson.write(m);
  }

  public static String srItemJson(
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
      String updatedAt) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("userId", userId);
    m.put("refType", refType);
    m.put("topicId", topicId);
    m.put("wrongAnswerId", wrongAnswerId);
    m.put("currentStep", currentStep);
    m.put("nextReviewDate", nextReviewDate);
    m.put("status", status);
    m.put("lapseCount", lapseCount);
    m.put("createdAt", createdAt);
    m.put("updatedAt", updatedAt);
    return CanonicalJson.write(m);
  }

  public static String srReviewJson(
      UUID id, UUID userId, UUID srItemId, String reviewedAt, String result, int stepBefore, int stepAfter) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("id", id);
    m.put("userId", userId);
    m.put("srItemId", srItemId);
    m.put("reviewedAt", reviewedAt);
    m.put("result", result);
    m.put("stepBefore", stepBefore);
    m.put("stepAfter", stepAfter);
    return CanonicalJson.write(m);
  }

  public static String topicProgressJson(
      UUID userId,
      String topicKey,
      boolean isCompleted,
      int masteryScore,
      DigestedText masteryComponents,
      boolean masteryCalculated,
      String createdAt) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("userId", userId);
    m.put("topicKey", topicKey);
    m.put("isCompleted", isCompleted);
    m.put("masteryScore", masteryScore);
    m.put("masteryComponents", digest(masteryComponents));
    m.put("masteryCalculated", masteryCalculated);
    m.put("createdAt", createdAt);
    return CanonicalJson.write(m);
  }

  /** The canonical JSON of a mirror row (its {@code meta} is ignored). */
  public static String json(MirrorRow row) {
    return switch (row) {
      case StudySession s ->
          studySessionJson(
              s.id(), s.userId(), s.date(), s.subjectId(), s.topicId(), s.taskId(), s.questionCount(), s.correct(), s.wrong(),
              s.blank(), s.durationMin(), s.source(), s.createdAt());
      case WrongAnswer w ->
          wrongAnswerJson(
              w.id(), w.userId(), w.subjectId(), w.topicId(), w.hasPhoto(), w.source(), w.difficulty(), w.mistakeReason(),
              w.correctReasoning(), w.tags(), w.status(), w.consecutiveCorrect(), w.examId(), w.createdAt(), w.updatedAt());
      case SrItem i ->
          srItemJson(
              i.id(), i.userId(), i.refType(), i.topicId(), i.wrongAnswerId(), i.currentStep(), i.nextReviewDate(), i.status(),
              i.lapseCount(), i.createdAt(), i.updatedAt());
      case SrReview r -> srReviewJson(r.id(), r.userId(), r.srItemId(), r.reviewedAt(), r.result(), r.stepBefore(), r.stepAfter());
      case TopicProgress t ->
          topicProgressJson(
              t.userId(), t.topicKey(), t.isCompleted(), t.masteryScore(), t.masteryComponents(), t.masteryCalculated(), t.createdAt());
    };
  }

  /** The canonical {@code row_sha256} of a mirror row (its {@code meta} is ignored). */
  public static String sha256(MirrorRow row) {
    return CanonicalJson.sha256(json(row));
  }

  // ---------------------------------------------------------------------------------------------- baseline -> mirror

  /** The bookkeeping of one baseline-written mirror row: origin {@code MIGRATION_BASELINE}, {@code migrated_at = now}. */
  public static MirrorMeta baselineMeta(String rowSha256, long sourcePosition, Instant now) {
    return new MirrorMeta(rowSha256, sourcePosition, LearningOrigin.MIGRATION_BASELINE, now, now);
  }

  public static StudySession studySession(UUID userId, LearnerBaseline.StudySessionRow r, long sourcePosition, Instant now) {
    DigestedText source = text(r.source());
    String sha =
        CanonicalJson.sha256(
            studySessionJson(
                r.id(), userId, r.date(), r.subjectId(), r.topicId(), r.taskId(), r.questionCount(), r.correct(), r.wrong(), r.blank(),
                r.durationMin(), source, r.createdAt()));
    return new StudySession(
        r.id(), userId, r.date(), r.subjectId(), r.topicId(), r.taskId(), r.questionCount(), r.correct(), r.wrong(), r.blank(),
        r.durationMin(), source, r.createdAt(), baselineMeta(sha, sourcePosition, now));
  }

  public static WrongAnswer wrongAnswer(UUID userId, LearnerBaseline.WrongAnswerRow r, long sourcePosition, Instant now) {
    DigestedText source = text(r.source());
    DigestedText reasoning = text(r.correctReasoning());
    DigestedTags tags = tags(r.tags());
    String sha =
        CanonicalJson.sha256(
            wrongAnswerJson(
                r.id(), userId, r.subjectId(), r.topicId(), r.hasPhoto(), source, r.difficulty(), r.mistakeReason(), reasoning, tags,
                r.status(), r.consecutiveCorrect(), r.examId(), r.createdAt(), r.updatedAt()));
    return new WrongAnswer(
        r.id(), userId, r.subjectId(), r.topicId(), r.hasPhoto(), source, r.difficulty(), r.mistakeReason(), reasoning, tags,
        r.status(), r.consecutiveCorrect(), r.examId(), r.createdAt(), r.updatedAt(), baselineMeta(sha, sourcePosition, now));
  }

  public static SrItem srItem(UUID userId, LearnerBaseline.SrItemRow r, long sourcePosition, Instant now) {
    String sha =
        CanonicalJson.sha256(
            srItemJson(
                r.id(), userId, r.refType(), r.topicId(), r.wrongAnswerId(), r.currentStep(), r.nextReviewDate(), r.status(),
                r.lapseCount(), r.createdAt(), r.updatedAt()));
    return new SrItem(
        r.id(), userId, r.refType(), r.topicId(), r.wrongAnswerId(), r.currentStep(), r.nextReviewDate(), r.status(), r.lapseCount(),
        r.createdAt(), r.updatedAt(), baselineMeta(sha, sourcePosition, now));
  }

  public static SrReview srReview(UUID userId, LearnerBaseline.SrReviewRow r, long sourcePosition, Instant now) {
    String sha =
        CanonicalJson.sha256(srReviewJson(r.id(), userId, r.srItemId(), r.reviewedAt(), r.result(), r.stepBefore(), r.stepAfter()));
    return new SrReview(
        r.id(), userId, r.srItemId(), r.reviewedAt(), r.result(), r.stepBefore(), r.stepAfter(), baselineMeta(sha, sourcePosition, now));
  }

  /** A baseline topic-progress row: no applied fact yet, so {@code masteryCause} / {@code masteryPosition} are null. */
  public static TopicProgress topicProgress(UUID userId, LearnerBaseline.TopicProgressRow r, long sourcePosition, Instant now) {
    DigestedText components = text(r.masteryComponentsText());
    boolean calculated = r.masteryCalculatedAt() != null;
    String sha =
        CanonicalJson.sha256(
            topicProgressJson(userId, r.topicKey(), r.isCompleted(), r.masteryScore(), components, calculated, r.createdAt()));
    return new TopicProgress(
        userId, r.topicKey(), r.isCompleted(), r.masteryScore(), components, calculated, r.masteryCalculatedAt(), null, null,
        r.createdAt(), baselineMeta(sha, sourcePosition, now));
  }

  /** Every mirror row of one learner's baseline, in dataset order then input order. */
  public static List<MirrorRow> mirrorRows(LearnerBaseline baseline, Instant now) {
    long position = baseline.watermark().learningFactStream();
    UUID user = baseline.userId();
    List<MirrorRow> rows = new ArrayList<>();
    baseline.studySessions().forEach(r -> rows.add(studySession(user, r, position, now)));
    baseline.wrongAnswers().forEach(r -> rows.add(wrongAnswer(user, r, position, now)));
    baseline.srItems().forEach(r -> rows.add(srItem(user, r, position, now)));
    baseline.srReviews().forEach(r -> rows.add(srReview(user, r, position, now)));
    baseline.topicProgress().forEach(r -> rows.add(topicProgress(user, r, position, now)));
    return rows;
  }

  /** The dataset a legacy evidence kind mirrors. */
  public static LearningDataset datasetOf(dev.kpssos.platform.learning.store.EvidenceKind kind) {
    return switch (kind) {
      case STUDY_SESSION -> LearningDataset.STUDY_SESSION;
      case SR_REVIEW -> LearningDataset.SR_REVIEW;
      case WRONG_ANSWER -> LearningDataset.WRONG_ANSWER;
    };
  }
}
