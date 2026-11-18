package dev.kpssos.platform.learning.backfill;

import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LegacyTags;
import dev.kpssos.platform.learning.port.StreamWatermark;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** W7-E test builder of synthetic {@link LearnerBaseline}s (synthetic values only — never real learner data). */
public final class W7eBaselines {

  public static final String TS = "2026-03-01T10:15:30.123456Z";
  public static final String TS2 = "2026-03-02T08:00:00.000001Z";

  private W7eBaselines() {}

  /** A deterministic id for a named synthetic row. */
  public static UUID id(String name) {
    return UUID.nameUUIDFromBytes(("w7e-test-row:" + name).getBytes(StandardCharsets.UTF_8));
  }

  public static Builder learner(UUID userId) {
    return new Builder(userId);
  }

  public static final class Builder {
    private final UUID userId;
    private StreamWatermark watermark = new StreamWatermark(3, 2, 7);
    private final List<LearnerBaseline.StudySessionRow> sessions = new ArrayList<>();
    private final List<LearnerBaseline.WrongAnswerRow> wrongs = new ArrayList<>();
    private final List<LearnerBaseline.SrItemRow> items = new ArrayList<>();
    private final List<LearnerBaseline.SrReviewRow> reviews = new ArrayList<>();
    private final List<LearnerBaseline.TopicProgressRow> topics = new ArrayList<>();

    private Builder(UUID userId) {
      this.userId = userId;
    }

    public Builder watermark(long session, long review, long fact) {
      this.watermark = new StreamWatermark(session, review, fact);
      return this;
    }

    public Builder session(UUID id, String subject, String topic, int questions, String source) {
      sessions.add(new LearnerBaseline.StudySessionRow(id, "2026-03-01", subject, topic, null, questions, questions - 2, 1, 1, 25, source, TS));
      return this;
    }

    public Builder session(LearnerBaseline.StudySessionRow row) {
      sessions.add(row);
      return this;
    }

    public Builder wrongAnswer(UUID id, String subject, String topic, String reasoning, List<?> tags) {
      wrongs.add(new LearnerBaseline.WrongAnswerRow(id, subject, topic, true, "deneme kitabı", "orta", "dikkat", reasoning, LegacyTags.copyOf(tags), "acik", 0, null, TS, TS2));
      return this;
    }

    public Builder srItem(UUID id, String refType, String topic, UUID wrongAnswerId, int step, String due, String status, int lapses) {
      items.add(new LearnerBaseline.SrItemRow(id, refType, topic, wrongAnswerId, step, due, status, lapses, TS, TS2));
      return this;
    }

    public Builder review(UUID id, UUID itemId, String result, int before, int after) {
      reviews.add(new LearnerBaseline.SrReviewRow(id, itemId, TS2, result, before, after));
      return this;
    }

    /** A topic row; {@code calculated == false} = mastery never computed (C7). */
    public Builder topic(String topicKey, boolean completed, int score, boolean calculated) {
      topics.add(new LearnerBaseline.TopicProgressRow(
          topicKey, completed, score, calculated ? "{\"sessionPerf\": 0.8, \"srStability\": 60}" : null, calculated ? TS2 : null, TS));
      return this;
    }

    public LearnerBaseline build() {
      return new LearnerBaseline(userId, watermark, sessions, wrongs, items, reviews, topics);
    }
  }
}
