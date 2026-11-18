package dev.kpssos.platform.learning.port;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * One topic's concept resolution (WAVE7_EXECUTION_BRIEF §2 T3).
 *
 * @param outcome the outcome; only {@link ResolutionOutcome#MAPPED} carries concepts
 * @param conceptIds the concepts, sorted by {@link #CONCEPT_ORDER} and distinct; non-empty iff {@code MAPPED}
 * @param mappingId the effective mapping the answer came from ({@code null} when there is none)
 * @param catalogLabel the concept catalog label behind readiness ({@code spring-ke-shadow}; a label containing {@code
 *     synthetic} only under the test profile), {@code null} when no catalog was consulted
 */
public record ConceptResolution(ResolutionOutcome outcome, List<UUID> conceptIds, UUID mappingId, String catalogLabel) {

  /** Concept ids are ordered by their canonical lowercase text (the JSON / TypeScript order). */
  public static final Comparator<UUID> CONCEPT_ORDER = Comparator.comparing(UUID::toString);

  public ConceptResolution {
    Objects.requireNonNull(outcome, "outcome");
    List<UUID> sorted = new ArrayList<>(List.copyOf(Objects.requireNonNull(conceptIds, "conceptIds")));
    sorted.sort(CONCEPT_ORDER);
    for (int i = 1; i < sorted.size(); i++) {
      if (sorted.get(i - 1).equals(sorted.get(i))) {
        throw new IllegalArgumentException("conceptIds must be distinct");
      }
    }
    if ((outcome == ResolutionOutcome.MAPPED) == sorted.isEmpty()) {
      throw new IllegalArgumentException("conceptIds are non-empty iff the outcome is MAPPED");
    }
    if (outcome == ResolutionOutcome.MAPPED && mappingId == null) {
      throw new IllegalArgumentException("a MAPPED resolution names its mapping");
    }
    conceptIds = List.copyOf(sorted);
  }

  /** A resolution without concepts. */
  public static ConceptResolution unmapped(ResolutionOutcome outcome, UUID mappingId, String catalogLabel) {
    return new ConceptResolution(outcome, List.of(), mappingId, catalogLabel);
  }
}
