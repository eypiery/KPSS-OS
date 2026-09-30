package dev.kpssos.platform.curriculum;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Local validation of a mapping artifact — what must hold before it may be sealed (made effective).
 * Pure and stateless: it is handed everything it checks (the version topics, the recorded reviews and
 * a {@link ConceptCatalogView}) and reads nothing itself.
 *
 * <p>Checks, each reported as its own violation, in deterministic (sorted) order:
 *
 * <ol>
 *   <li>the artifact id is the identity DERIVED from its version and content (not tampered/foreign);
 *   <li>every topic of the curriculum version has exactly one disposition; none is foreign;
 *   <li>no topic is still AMBIGUOUS — an ambiguity is never effective until a human resolves it;
 *   <li>every concept link is KNOWN to the supplied catalog and USABLE there (ID-only validation);
 *   <li>a human APPROVED the artifact and nobody REJECTED it;
 *   <li>every topic flagged human-resolved has a recorded topic-level RESOLVED decision.
 * </ol>
 *
 * There is deliberately NO "reviewer must differ from producer" check: no such rule is canonical.
 * NEEDS_CONCEPT topics are VALID in a sealed mapping — they simply resolve to nothing.
 */
public final class MappingValidator {

  private MappingValidator() {}

  public static List<String> validate(
      TopicConceptMapping mapping, Set<UUID> versionTopicIds, List<MappingReview> reviews, ConceptCatalogView catalog) {
    List<String> violations = new ArrayList<>();

    if (!mapping.hasDerivedIdentity()) {
      violations.add("the artifact id is not the identity derived from its curriculum version and content");
    }

    MappingCoverageReport coverage = MappingCoverage.compute(versionTopicIds, mapping.entries());
    coverage.missingTopicIds().forEach(t -> violations.add("topic " + t + " has no disposition"));
    coverage.unrecognizedTopicIds().forEach(t -> violations.add("topic " + t + " is not part of the curriculum version"));

    for (TopicMappingEntry entry : mapping.entries()) {
      if (entry.disposition() == MappingDisposition.AMBIGUOUS) {
        violations.add("topic " + entry.curriculumTopicId() + " is still ambiguous and unresolved");
      }
      for (ConceptRef concept : entry.concepts()) {
        Optional<ConceptUsability> usability = catalog.usability(concept.id());
        if (usability.isEmpty()) {
          violations.add("concept " + concept.id() + " (topic " + entry.curriculumTopicId() + ") is unknown to catalog '" + catalog.catalogLabel() + "'");
        } else if (usability.get() != ConceptUsability.USABLE) {
          violations.add("concept " + concept.id() + " (topic " + entry.curriculumTopicId() + ") is not usable in catalog '" + catalog.catalogLabel() + "'");
        }
      }
    }

    boolean approved = reviews.stream().anyMatch(r -> r.curriculumTopicId() == null && r.decision() == ReviewDecision.APPROVED);
    boolean rejected = reviews.stream().anyMatch(r -> r.curriculumTopicId() == null && r.decision() == ReviewDecision.REJECTED);
    if (!approved) {
      violations.add("no recorded human approval");
    }
    if (rejected) {
      violations.add("the artifact was rejected by review");
    }

    Set<UUID> resolvedByReview = new HashSet<>();
    for (MappingReview review : reviews) {
      if (review.curriculumTopicId() != null && review.decision() == ReviewDecision.RESOLVED) {
        resolvedByReview.add(review.curriculumTopicId());
      }
    }
    for (TopicMappingEntry entry : mapping.entries()) {
      if (entry.humanResolved() && !resolvedByReview.contains(entry.curriculumTopicId())) {
        violations.add("topic " + entry.curriculumTopicId() + " is marked human-resolved but has no recorded review decision");
      }
    }

    return violations.stream().sorted().toList();
  }
}
