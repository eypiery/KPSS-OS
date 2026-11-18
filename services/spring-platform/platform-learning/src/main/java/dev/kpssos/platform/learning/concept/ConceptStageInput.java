package dev.kpssos.platform.learning.concept;

import dev.kpssos.platform.learning.domain.sr.LegacySrItem;
import dev.kpssos.platform.learning.domain.sr.LegacyWrongAnswerTopic;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * W7-E — the input of {@link ConceptStage} for ONE learner (WAVE7_EXECUTION_BRIEF §2 T21): the learner's mirror state,
 * the port answers for every raw legacy topic reference it holds, the mapping's whole per-concept fan-in, and the
 * affected concepts.
 *
 * @param userId the learner
 * @param preparationId the attributed migrated baseline Preparation (concept-level progress is keyed by it, T8)
 * @param curriculumVersionId the learner's pinned curriculum version (the attribution's pin)
 * @param topics the learner's legacy {@code user_topic_progress} mirror rows
 * @param srItems the learner's legacy {@code sr_items} mirror rows
 * @param wrongAnswers the learner's legacy {@code wrong_answers} topics (a {@code yanlis} item resolves through them)
 * @param resolutions raw legacy topic ref -> {@code ConceptResolutionPort.resolve} answer (every ref the learner holds)
 * @param topicIds raw legacy topic ref -> {@code ConceptResolutionPort.curriculumTopicId} answer
 * @param fanIn {@code ConceptResolutionPort.conceptFanIn} for the effective mapping (T3)
 * @param affectedConcepts the concepts to derive; empty = every concept of the fan-in (the backfill)
 */
public record ConceptStageInput(
    UUID userId,
    UUID preparationId,
    UUID curriculumVersionId,
    List<TopicState> topics,
    List<LegacySrItem> srItems,
    List<LegacyWrongAnswerTopic> wrongAnswers,
    Map<String, ConceptResolution> resolutions,
    Map<String, TopicRefResolution> topicIds,
    ConceptFanInResult fanIn,
    Optional<Set<UUID>> affectedConcepts) {

  /**
   * One legacy topic row as the concept stage needs it.
   *
   * @param masteryCalculated {@code mastery_calculated_at IS NOT NULL} (C7: uncalculated with score 0 = never computed)
   */
  public record TopicState(String topicKey, boolean isCompleted, int masteryScore, boolean masteryCalculated) {
    public TopicState {
      Objects.requireNonNull(topicKey, "topicKey");
    }
  }

  public ConceptStageInput {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(preparationId, "preparationId");
    Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
    topics = List.copyOf(Objects.requireNonNull(topics, "topics"));
    srItems = List.copyOf(Objects.requireNonNull(srItems, "srItems"));
    wrongAnswers = List.copyOf(Objects.requireNonNull(wrongAnswers, "wrongAnswers"));
    resolutions = Map.copyOf(Objects.requireNonNull(resolutions, "resolutions"));
    topicIds = Map.copyOf(Objects.requireNonNull(topicIds, "topicIds"));
    Objects.requireNonNull(fanIn, "fanIn");
    Objects.requireNonNull(affectedConcepts, "affectedConcepts");
    affectedConcepts = affectedConcepts.map(Set::copyOf);
  }
}
