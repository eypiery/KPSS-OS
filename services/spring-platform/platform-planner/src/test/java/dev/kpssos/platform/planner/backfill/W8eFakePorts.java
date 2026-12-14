package dev.kpssos.platform.planner.backfill;

import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerBaselinePort;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerEligibilityPort;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * W8-E test fakes of the four Planner ports. Synthetic values only — no real learner data. The baseline pages exactly as
 * the planner-api route does (ascending uuid keyset, {@code nextAfterUserId} = the last learner or {@code null} on the last
 * page); the topic port answers by key prefix; every other learner is ELIGIBLE and Attributed.
 */
final class W8eFakePorts {

  static final UUID CURRICULUM_VERSION = UUID.fromString("0e800000-0000-4000-8000-000000000001");
  static final UUID EXAM_VERSION = UUID.fromString("0e800000-0000-4000-8000-000000000002");

  private W8eFakePorts() {}

  static UUID preparationOf(UUID userId) {
    return UUID.nameUUIDFromBytes(("w8e-test-preparation:" + userId).getBytes(StandardCharsets.UTF_8));
  }

  static UUID topicId(String subjectKey, String topicKey) {
    return UUID.nameUUIDFromBytes(("w8e-test-topic:" + subjectKey + "/" + topicKey).getBytes(StandardCharsets.UTF_8));
  }

  /** An in-memory baseline: learners in uuid order (lowercase text order = PostgreSQL uuid order). */
  static final class FakeBaseline implements PlannerBaselinePort {
    final TreeMap<String, LearnerPlannerBaseline> learners = new TreeMap<>();
    final AtomicInteger pages = new AtomicInteger();
    final List<Integer> limits = new ArrayList<>();

    FakeBaseline put(LearnerPlannerBaseline learner) {
      learners.put(learner.userId().toString(), learner);
      return this;
    }

    @Override
    public PlannerBaselinePage fetchPage(UUID afterUserId, int limit) {
      if (limit < 1 || limit > PlannerBaselinePage.MAX_LEARNERS) {
        throw new IllegalArgumentException("limit 1..10");
      }
      pages.incrementAndGet();
      limits.add(limit);
      var tail = afterUserId == null ? learners : learners.tailMap(afterUserId.toString(), false);
      List<LearnerPlannerBaseline> page = new ArrayList<>();
      for (LearnerPlannerBaseline l : tail.values()) {
        if (page.size() == limit) {
          break;
        }
        page.add(l);
      }
      boolean more = tail.size() > page.size();
      return new PlannerBaselinePage(afterUserId, page, more ? page.get(page.size() - 1).userId() : null);
    }
  }

  static final class FakeEligibility implements PlannerEligibilityPort {
    final Map<UUID, PlannerEligibility> answers = new HashMap<>();

    @Override
    public PlannerEligibility eligibilityOf(UUID userId) {
      return answers.getOrDefault(userId, PlannerEligibility.ELIGIBLE);
    }
  }

  static final class FakePreparations implements PlannerPreparationPort {
    final Map<UUID, PlannerPreparationScope> answers = new HashMap<>();

    @Override
    public PlannerPreparationScope scopeOf(UUID userId) {
      return answers.getOrDefault(userId, new PlannerPreparationScope.Attributed(preparationOf(userId), CURRICULUM_VERSION, EXAM_VERSION));
    }
  }

  /**
   * Answers by key prefix: {@code unknown-*} → UNKNOWN_KEY, {@code foreign-*} → NOT_IN_VERSION, {@code ambiguous-*} →
   * AMBIGUOUS, {@code boom-*} → throws (an unexpected port failure); anything else resolves to {@link #topicId}. Refuses a
   * call without the pin or a key, as the port contract requires.
   */
  static final class FakeTopics implements PlannerTopicResolutionPort {
    final AtomicInteger calls = new AtomicInteger();
    volatile boolean failOnBoom = true;

    @Override
    public PlannerTopicResolution resolve(UUID curriculumVersionId, String subjectKey, String topicKey) {
      if (curriculumVersionId == null || topicKey == null) {
        throw new IllegalArgumentException("the pin and a topic key are required");
      }
      calls.incrementAndGet();
      if (topicKey.startsWith("unknown-")) {
        return PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY);
      }
      if (topicKey.startsWith("foreign-")) {
        return PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.NOT_IN_VERSION);
      }
      if (topicKey.startsWith("ambiguous-")) {
        return PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.AMBIGUOUS);
      }
      if (topicKey.startsWith("boom-") && failOnBoom) {
        throw new IllegalStateException("synthetic topic resolution failure");
      }
      return PlannerTopicResolution.resolved(topicId(subjectKey, topicKey));
    }
  }
}
