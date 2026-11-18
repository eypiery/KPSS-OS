package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.progress.PrepConceptProgressRow;
import dev.kpssos.platform.learning.domain.sr.SrMergeResult;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.LearningDataset;
import java.time.LocalDate;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.SortedSet;
import java.util.UUID;

/**
 * W7-K — what the Spring side must hold for one learner, derived ONLY from that learner's fresh legacy baseline page
 * and the {@code ConceptResolutionPort} (WAVE7_EXECUTION_BRIEF §4 W7-K). Built by {@link ExpectedLearningState}; never
 * from Spring state.
 *
 * @param userId the learner
 * @param learningFactStream the page's {@code learning_fact_stream} position (the cursor must have applied exactly it)
 * @param mirrorRows per dataset: legacy ref -> canonical row digest
 * @param reviewSequences per {@code sr_items} id with reviews: the per-item review-sequence hash
 * @param evidence per evidence dataset: legacy row id -> canonical payload digest
 * @param completion legacy topic key -> {@code is_completed}, for every topic progress row whose reference resolves to a
 *     curriculum topic (unresolved references are quarantined, never progress rows)
 * @param mastery legacy topic key -> mirrored mastery values (T20 exact check)
 * @param concept the concept-level expectation
 */
public record LegacyLearnerExpectation(
    UUID userId,
    long learningFactStream,
    Map<LearningDataset, SortedMap<String, String>> mirrorRows,
    SortedMap<String, String> reviewSequences,
    Map<EvidenceKind, SortedMap<String, String>> evidence,
    SortedMap<String, Boolean> completion,
    SortedMap<String, Mastery> mastery,
    Concept concept) {

  public LegacyLearnerExpectation {
    Objects.requireNonNull(userId, "userId");
    mirrorRows = Collections.unmodifiableMap(new EnumMap<>(mirrorRows));
    reviewSequences = Collections.unmodifiableSortedMap(reviewSequences);
    evidence = Collections.unmodifiableMap(new EnumMap<>(evidence));
    completion = Collections.unmodifiableSortedMap(completion);
    mastery = Collections.unmodifiableSortedMap(mastery);
    Objects.requireNonNull(concept, "concept");
  }

  /** One topic's exact mastery expectation; {@code componentsSha256} is null iff legacy {@code mastery_components} is NULL. */
  public record Mastery(int score, String componentsSha256, boolean calculated) {}

  /** The concept-level expectation. */
  public sealed interface Concept permits Blocked, NoMappedTopics, Ready {}

  /**
   * Readiness is not READY for the learner's mapping (or the mapping cannot be named): the section is {@code
   * BLOCKED_MAPPING}, and Spring must hold zero concept rows (T9).
   *
   * @param reason a bounded token ({@code NOT_READY}, {@code NO_EFFECTIVE_MAPPING}, {@code NEEDS_CONCEPT}, ...)
   */
  record Blocked(String reason) implements Concept {
    public Blocked {
      Objects.requireNonNull(reason, "reason");
    }
  }

  /** No legacy reference of the learner resolves MAPPED and none blocks: Spring must hold zero concept rows. */
  record NoMappedTopics() implements Concept {}

  /**
   * READY: the expected rows of {@code glk-baseline-v1}, {@code prep-concept-progress-v1} and {@code
   * sr-merge-v1-earliest-due-anchor} over the legacy page, and the legacy due-set projection per date.
   *
   * @param ruleRejection a D1 / D2 rule refused the legacy input (fail closed: a finding, never CLEAN), or null
   */
  record Ready(
      UUID mappingId,
      UUID curriculumVersionId,
      ConceptFanIn fanIn,
      List<GlkBaselineRow> glk,
      List<PrepConceptProgressRow> conceptProgress,
      SrMergeResult srMerge,
      SortedMap<LocalDate, SortedSet<UUID>> legacyDueSets,
      String ruleRejection)
      implements Concept {
    public Ready {
      Objects.requireNonNull(mappingId, "mappingId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(fanIn, "fanIn");
      glk = List.copyOf(glk);
      conceptProgress = List.copyOf(conceptProgress);
      Objects.requireNonNull(srMerge, "srMerge");
      legacyDueSets = Collections.unmodifiableSortedMap(legacyDueSets);
    }
  }
}
