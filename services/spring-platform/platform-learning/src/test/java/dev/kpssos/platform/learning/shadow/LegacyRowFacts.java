package dev.kpssos.platform.learning.shadow;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.ProgressBaselinePort;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W7-F test bridge between the two drivers of the Learning state (WAVE7_EXECUTION_BRIEF §4 W7-F replay parity): a
 * legacy row as the baseline route serves it ({@link LearnerBaseline}) and the state fact progress-api emits for the
 * same row (W7-C v1 shapes, free text by digest). One source of truth: the facts are derived FROM the rows, so {@code
 * replay(1..W)} and {@code backfill at W} start from identical legacy values.
 */
final class LegacyRowFacts {

  private LegacyRowFacts() {}

  static ObjectNode fact(UUID user, long seq, LearnerBaseline.StudySessionRow r) {
    ObjectNode p = LearningFacts.JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("studySessionId", r.id().toString());
    p.put("deleted", false);
    ObjectNode s = p.putObject("state");
    s.put("date", r.date());
    s.put("subjectId", r.subjectId());
    s.put("topicId", r.topicId());
    if (r.taskId() == null) {
      s.putNull("taskId");
    } else {
      s.put("taskId", r.taskId().toString());
    }
    s.put("questionCount", r.questionCount());
    s.put("correct", r.correct());
    s.put("wrong", r.wrong());
    s.put("blank", r.blank());
    if (r.durationMin() == null) {
      s.putNull("durationMin");
    } else {
      s.put("durationMin", r.durationMin());
    }
    if (r.source() == null) {
      s.putNull("source");
    } else {
      s.set("source", LearningFacts.textDigest(r.source()));
    }
    s.put("createdAt", r.createdAt());
    return LearningFacts.envelope("study.session.state.changed", user, seq, p);
  }

  static ObjectNode fact(UUID user, long seq, LearnerBaseline.WrongAnswerRow r) {
    ObjectNode p = LearningFacts.JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("wrongAnswerId", r.id().toString());
    p.put("deleted", false);
    ObjectNode s = p.putObject("state");
    s.put("subjectId", r.subjectId());
    s.put("topicId", r.topicId());
    if (r.source() == null) {
      s.putNull("source");
    } else {
      s.set("source", LearningFacts.textDigest(r.source()));
    }
    s.put("difficulty", r.difficulty());
    s.put("mistakeReason", r.mistakeReason());
    s.set("correctReasoning", LearningFacts.textDigest(r.correctReasoning()));
    s.set("tags", LearningFacts.tagsDigest(r.tags()));
    s.put("status", r.status());
    s.put("consecutiveCorrect", r.consecutiveCorrect());
    if (r.examId() == null) {
      s.putNull("examId");
    } else {
      s.put("examId", r.examId().toString());
    }
    s.put("hasPhoto", r.hasPhoto());
    s.put("createdAt", r.createdAt());
    s.put("updatedAt", r.updatedAt());
    return LearningFacts.envelope("wrong.answer.changed", user, seq, p);
  }

  static ObjectNode fact(UUID user, long seq, LearnerBaseline.SrItemRow r) {
    return LearningFacts.srItem(
        user, seq, r.id(), r.refType(), r.topicId(), r.wrongAnswerId(), r.lapseCount(), r.nextReviewDate(), r.status(), r.currentStep());
  }

  static ObjectNode fact(UUID user, long seq, LearnerBaseline.SrReviewRow r) {
    return LearningFacts.srReview(user, seq, r.id(), r.srItemId(), r.result(), r.stepBefore(), r.stepAfter(), r.reviewedAt());
  }

  static ObjectNode fact(UUID user, long seq, LearnerBaseline.TopicProgressRow r, String cause) {
    ObjectNode p = LearningFacts.JSON.createObjectNode();
    p.put("userId", user.toString());
    p.put("topicKey", r.topicKey());
    p.put("deleted", false);
    p.put("cause", cause);
    ObjectNode s = p.putObject("state");
    s.put("isCompleted", r.isCompleted());
    s.put("masteryScore", r.masteryScore());
    if (r.masteryComponentsText() == null) {
      s.putNull("masteryComponents");
    } else {
      s.set("masteryComponents", LearningFacts.textDigest(r.masteryComponentsText()));
    }
    if (r.masteryCalculatedAt() == null) {
      s.putNull("masteryCalculatedAt");
    } else {
      s.put("masteryCalculatedAt", r.masteryCalculatedAt());
    }
    s.put("createdAt", r.createdAt());
    s.put("updatedAt", LearningFacts.UPDATED);
    return LearningFacts.envelope("topic.progress.changed", user, seq, p);
  }

  /** An in-memory baseline route: learners in uuid text order, keyset paging as the route does. */
  static final class FakeBaseline implements ProgressBaselinePort {
    private final TreeMap<String, LearnerBaseline> learners = new TreeMap<>();

    FakeBaseline put(LearnerBaseline learner) {
      learners.put(learner.userId().toString(), learner);
      return this;
    }

    @Override
    public LearnerBaselinePage fetchPage(UUID afterUserId, int limit) {
      Map<String, LearnerBaseline> tail = afterUserId == null ? learners : learners.tailMap(afterUserId.toString(), false);
      List<LearnerBaseline> page = new ArrayList<>();
      for (LearnerBaseline l : tail.values()) {
        if (page.size() == limit) {
          break;
        }
        page.add(l);
      }
      boolean more = tail.size() > page.size();
      return new LearnerBaselinePage(page, more ? page.get(page.size() - 1).userId() : null);
    }
  }
}
