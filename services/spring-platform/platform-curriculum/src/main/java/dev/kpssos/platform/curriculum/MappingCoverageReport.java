package dev.kpssos.platform.curriculum;

import java.util.List;
import java.util.UUID;

/**
 * A deterministic coverage report for one mapping artifact against the topics of its curriculum version
 * (MIGRATION_ROADMAP §M13.3 validation / §M33 "topic -> concept mapping coverage"). It counts DISPOSITIONS
 * — it never claims that every topic is MAPPED. Coverage of real learner-relevant topics is NOT_PROVEN by
 * anything computed from synthetic fixtures.
 *
 * @param totalTopics topics of the curriculum version
 * @param mappedTopics entries with disposition MAPPED
 * @param needsConceptTopics entries with disposition NEEDS_CONCEPT
 * @param ambiguousTopics entries with disposition AMBIGUOUS
 * @param effectiveLinkCount Topic -> Concept links carried by MAPPED entries
 * @param duplicateLinkViolations repeated (topic, concept) pairs — must be 0
 * @param duplicateDispositionViolations topics that appear in more than one entry — must be 0
 * @param topicsMissingDisposition version topics with NO entry — must be 0 for a complete mapping
 * @param unrecognizedTopics entries whose topic is not part of the version — must be 0
 * @param missingTopicIds the missing topics, ascending
 * @param unrecognizedTopicIds the unrecognized topics, ascending
 */
public record MappingCoverageReport(
    int totalTopics,
    int mappedTopics,
    int needsConceptTopics,
    int ambiguousTopics,
    int effectiveLinkCount,
    int duplicateLinkViolations,
    int duplicateDispositionViolations,
    int topicsMissingDisposition,
    int unrecognizedTopics,
    List<UUID> missingTopicIds,
    List<UUID> unrecognizedTopicIds) {

  public MappingCoverageReport {
    missingTopicIds = List.copyOf(missingTopicIds);
    unrecognizedTopicIds = List.copyOf(unrecognizedTopicIds);
  }

  /** Every topic has exactly ONE disposition, none is foreign, no link is duplicated. */
  public boolean hasExactlyOneDispositionPerTopic() {
    return topicsMissingDisposition == 0
        && unrecognizedTopics == 0
        && duplicateDispositionViolations == 0
        && duplicateLinkViolations == 0;
  }
}
