package dev.kpssos.platform.curriculum;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Pure, stateless coverage computation — no I/O, no database. It works from the RAW entry list (not
 * from a {@link TopicConceptMapping}, whose constructor already refuses duplicate topics), so it can
 * detect duplicates, missing topics and foreign topics independently of any construction-time guard.
 */
public final class MappingCoverage {

  private MappingCoverage() {}

  public static MappingCoverageReport compute(Set<UUID> versionTopicIds, List<TopicMappingEntry> entries) {
    Set<UUID> seenTopics = new HashSet<>();
    Set<String> seenLinks = new HashSet<>();
    int mapped = 0;
    int needs = 0;
    int ambiguous = 0;
    int links = 0;
    int duplicateDispositions = 0;
    int duplicateLinks = 0;
    List<UUID> unrecognized = new ArrayList<>();

    for (TopicMappingEntry entry : entries) {
      if (!seenTopics.add(entry.curriculumTopicId())) {
        duplicateDispositions++;
      }
      if (!versionTopicIds.contains(entry.curriculumTopicId())) {
        unrecognized.add(entry.curriculumTopicId());
      }
      switch (entry.disposition()) {
        case MAPPED -> mapped++;
        case NEEDS_CONCEPT -> needs++;
        case AMBIGUOUS -> ambiguous++;
      }
      for (ConceptRef concept : entry.concepts()) {
        if (!seenLinks.add(entry.curriculumTopicId() + "->" + concept.id())) {
          duplicateLinks++;
        }
        if (entry.disposition() == MappingDisposition.MAPPED) {
          links++;
        }
      }
    }

    List<UUID> missing = new ArrayList<>();
    for (UUID topic : versionTopicIds) {
      if (!seenTopics.contains(topic)) {
        missing.add(topic);
      }
    }
    Comparator<UUID> canonical = Comparator.comparing(UUID::toString);
    missing.sort(canonical);
    unrecognized.sort(canonical);

    return new MappingCoverageReport(
        versionTopicIds.size(), mapped, needs, ambiguous, links, duplicateLinks, duplicateDispositions, missing.size(), unrecognized.size(), missing, unrecognized);
  }
}
