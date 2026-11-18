package dev.kpssos.platform.learning.domain.glk;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.SortedMap;
import java.util.TreeSet;
import java.util.UUID;

/**
 * W7-D1 — the GLK baseline rule {@code glk-baseline-v1} (WAVE7_EXECUTION_BRIEF §2 T2 item 3, T11, §4 W7-D1, D-W7-10),
 * mirrored by {@code packages/contracts/src/learning-glk-baseline.ts}; both are held to {@code
 * contracts/conformance/learning.glk-baseline.v1.golden.json}.
 *
 * <p>A RECORDED DEFAULT, not a validated domain decision (C33): real-data execution waits for NEEDS_HUMAN {@code
 * W7-HUM-GLK-RULE-SIGNOFF}, whose fixture is the golden.
 *
 * <ul>
 *   <li>Contributors of a concept = the concept's WHOLE fan-in topics (from {@code ConceptResolutionPort.conceptFanIn},
 *       never the learner's own topics) for which the learner has a legacy row; exactly ONE per such fan-in topic (§4 W7-D1
 *       "one entry per fan-in topic with a legacy row"; W7-K checks each fan-in topic once), uncomputed ones included
 *       with {@code computed = false}, sorted by {@code legacyTopicKey} ({@link String#compareTo}, = the TS UTF-16
 *       order). Two MAPPED legacy rows resolving to one curriculum topic (a canonical key and a pre-normalisation Core
 *       UUID) fail closed with {@code DUPLICATE_CURRICULUM_TOPIC}: collapsing them would need a value rule the brief does
 *       not define.
 *   <li>{@code fanOut} = the number of concepts whose fan-in holds the contributor's topic.
 *   <li>A concept gets a row iff at least one contributor is computed. Score = mean of the computed contributors rounded
 *       as JS {@code Math.round} (floor(mean + 1/2), exact integer arithmetic): 1:1 carries, N:1 averages, 1:N
 *       replicates; uncomputed-only → no row; computed 0 → 0; the score stays within [min, max] of the computed scores.
 *   <li>A row whose outcome is not {@code MAPPED} → {@link GlkUnmappedTopic}.
 *   <li>Every row: {@code origin = MIGRATION_BASELINE}, {@code provenance = imported_aggregate}, {@code confidence =
 *       migration_estimate}, {@code ruleId = glk-baseline-v1}.
 * </ul>
 *
 * Inputs that contradict one effective mapping fail closed with {@link InputRejected} (validation order is the TS
 * mirror's: fan-in first, then each topic row in input order).
 */
public final class GlkBaselineRuleV1 implements GlkBaselineRule {

  /** The rule id (D-W7-10). */
  public static final String RULE_ID = "glk-baseline-v1";

  public static final String ORIGIN = "MIGRATION_BASELINE";
  public static final String PROVENANCE = "imported_aggregate";
  public static final String CONFIDENCE = "migration_estimate";

  private static final int SMALLINT_MIN = -32768;
  private static final int SMALLINT_MAX = 32767;

  /** Stable rejection codes (the TS {@code GLK_BASELINE_REJECTIONS}, same order). */
  public enum Rejection {
    INVALID_FAN_IN,
    DUPLICATE_TOPIC_KEY,
    MASTERY_SCORE_OUT_OF_RANGE,
    MAPPED_TOPIC_WITHOUT_CURRICULUM_TOPIC,
    MAPPED_TOPIC_NOT_IN_FAN_IN,
    CONCEPT_IDS_DISAGREE_WITH_FAN_IN,
    UNMAPPED_TOPIC_IN_FAN_IN,
    DUPLICATE_CURRICULUM_TOPIC
  }

  /** The input contradicts one effective mapping. */
  public static final class InputRejected extends IllegalArgumentException {
    private final Rejection rejection;

    InputRejected(Rejection rejection, String detail) {
      super(rejection + ": " + detail);
      this.rejection = rejection;
    }

    public Rejection rejection() {
      return rejection;
    }
  }

  @Override
  public String ruleId() {
    return RULE_ID;
  }

  @Override
  public GlkBaselineResult apply(
      UUID mappingId, UUID curriculumVersionId, Map<UUID, ? extends Collection<UUID>> fanInInput, List<GlkTopicInput> topics) {
    Objects.requireNonNull(mappingId, "mappingId");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    Objects.requireNonNull(topics, "topics");
    SortedMap<UUID, List<UUID>> fanIn;
    try {
      fanIn = ConceptFanInMap.normalise(fanInInput);
    } catch (ConceptFanInMap.InvalidFanIn e) {
      throw new InputRejected(Rejection.INVALID_FAN_IN, e.getMessage());
    }

    Map<UUID, List<UUID>> conceptsOfTopic = new HashMap<>();
    for (Map.Entry<UUID, List<UUID>> e : fanIn.entrySet()) {
      for (UUID topicId : e.getValue()) conceptsOfTopic.computeIfAbsent(topicId, k -> new ArrayList<>()).add(e.getKey());
    }

    Set<String> seenKeys = new HashSet<>();
    List<GlkUnmappedTopic> unmapped = new ArrayList<>();
    Map<UUID, GlkTopicInput> mappedByTopic = new HashMap<>();
    for (GlkTopicInput topic : topics) {
      Objects.requireNonNull(topic, "topic");
      String key = topic.legacyTopicKey();
      if (!seenKeys.add(key)) throw new InputRejected(Rejection.DUPLICATE_TOPIC_KEY, "legacy topic key " + key + " appears twice");
      if (topic.masteryScore() < SMALLINT_MIN || topic.masteryScore() > SMALLINT_MAX) {
        throw new InputRejected(Rejection.MASTERY_SCORE_OUT_OF_RANGE, "legacy topic key " + key);
      }
      if (topic.outcome() != GlkTopicOutcome.MAPPED) {
        if (topic.curriculumTopicId() != null && conceptsOfTopic.containsKey(topic.curriculumTopicId())) {
          throw new InputRejected(
              Rejection.UNMAPPED_TOPIC_IN_FAN_IN, "legacy topic key " + key + " is " + topic.outcome() + " but its topic is in the fan-in");
        }
        unmapped.add(new GlkUnmappedTopic(key, topic.outcome()));
        continue;
      }
      if (topic.curriculumTopicId() == null) {
        throw new InputRejected(Rejection.MAPPED_TOPIC_WITHOUT_CURRICULUM_TOPIC, "legacy topic key " + key);
      }
      List<UUID> concepts = conceptsOfTopic.get(topic.curriculumTopicId());
      if (concepts == null) throw new InputRejected(Rejection.MAPPED_TOPIC_NOT_IN_FAN_IN, "legacy topic key " + key);
      TreeSet<UUID> declared = new TreeSet<>(ConceptFanInMap.ID_ORDER);
      declared.addAll(topic.conceptIds());
      if (declared.size() != topic.conceptIds().size() || !new ArrayList<>(declared).equals(concepts)) {
        throw new InputRejected(Rejection.CONCEPT_IDS_DISAGREE_WITH_FAN_IN, "legacy topic key " + key);
      }
      GlkTopicInput other = mappedByTopic.putIfAbsent(topic.curriculumTopicId(), topic);
      if (other != null) {
        throw new InputRejected(
            Rejection.DUPLICATE_CURRICULUM_TOPIC,
            "legacy topic keys " + other.legacyTopicKey() + " and " + key + " resolve to one curriculum topic");
      }
    }

    List<GlkBaselineRow> rows = new ArrayList<>();
    for (Map.Entry<UUID, List<UUID>> e : fanIn.entrySet()) {
      List<GlkContributor> contributors = new ArrayList<>();
      long sum = 0;
      long computed = 0;
      for (UUID topicId : e.getValue()) {
        GlkTopicInput row = mappedByTopic.get(topicId);
        if (row == null) continue; // a fan-in topic the learner has no legacy row for
        int fanOut = conceptsOfTopic.get(topicId).size();
        contributors.add(
            new GlkContributor(
                row.legacyTopicKey(), topicId, row.masteryComputed(), row.masteryComputed() ? row.masteryScore() : null, fanOut));
        if (row.masteryComputed()) {
          sum += row.masteryScore();
          computed++;
        }
      }
      if (computed == 0) continue;
      contributors.sort(Comparator.comparing(GlkContributor::legacyTopicKey));
      rows.add(
          new GlkBaselineRow(
              e.getKey(),
              (int) Math.floorDiv(2 * sum + computed, 2 * computed),
              ORIGIN,
              PROVENANCE,
              CONFIDENCE,
              RULE_ID,
              mappingId,
              curriculumVersionId,
              contributors));
    }

    unmapped.sort(Comparator.comparing(GlkUnmappedTopic::legacyTopicKey));
    return new GlkBaselineResult(rows, unmapped);
  }
}
