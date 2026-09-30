package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.topic;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Pure unit tests for {@link MappingCoverage} — the deterministic coverage / reconciliation core. It works
 * from a RAW entry list, so it is tested against inputs the artifact constructor itself would refuse
 * (duplicate topics), proving the detection does not depend on any construction-time guard.
 */
class MappingCoverageTest {

  private static Set<UUID> topics(int... ns) {
    Set<UUID> out = new LinkedHashSet<>();
    for (int n : ns) out.add(topic(n));
    return out;
  }

  @Test
  void counts_every_disposition_and_every_effective_link() {
    List<TopicMappingEntry> entries =
        List.of(
            TopicMappingEntry.mapped(topic(1), ref(1), ref(2)), // 1 topic -> 2 concepts
            TopicMappingEntry.mapped(topic(2), ref(1)), // the same concept serves a second topic
            TopicMappingEntry.needsConcept(topic(3)),
            TopicMappingEntry.ambiguous(topic(4)));

    MappingCoverageReport report = MappingCoverage.compute(topics(1, 2, 3, 4), entries);

    assertThat(report.totalTopics()).isEqualTo(4);
    assertThat(report.mappedTopics()).isEqualTo(2);
    assertThat(report.needsConceptTopics()).isEqualTo(1);
    assertThat(report.ambiguousTopics()).isEqualTo(1);
    assertThat(report.effectiveLinkCount()).as("links of MAPPED topics only").isEqualTo(3);
    assertThat(report.duplicateLinkViolations()).isZero();
    assertThat(report.duplicateDispositionViolations()).isZero();
    assertThat(report.topicsMissingDisposition()).isZero();
    assertThat(report.unrecognizedTopics()).isZero();
    assertThat(report.hasExactlyOneDispositionPerTopic()).isTrue();
  }

  @Test
  void every_topic_having_exactly_one_disposition_does_not_mean_every_topic_is_mapped() {
    List<TopicMappingEntry> allUnresolved = List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.needsConcept(topic(2)));

    MappingCoverageReport report = MappingCoverage.compute(topics(1, 2), allUnresolved);

    assertThat(report.hasExactlyOneDispositionPerTopic()).isTrue();
    assertThat(report.mappedTopics()).isZero();
    assertThat(report.effectiveLinkCount()).isZero();
  }

  @Test
  void a_topic_with_no_disposition_is_detected_and_listed() {
    MappingCoverageReport report = MappingCoverage.compute(topics(1, 2, 3), List.of(TopicMappingEntry.needsConcept(topic(1))));

    assertThat(report.topicsMissingDisposition()).isEqualTo(2);
    assertThat(report.missingTopicIds()).containsExactly(topic(2), topic(3));
    assertThat(report.hasExactlyOneDispositionPerTopic()).isFalse();
  }

  @Test
  void a_topic_that_is_not_part_of_the_version_is_detected_and_listed() {
    MappingCoverageReport report =
        MappingCoverage.compute(topics(1), List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.needsConcept(topic(77)), TopicMappingEntry.needsConcept(topic(66))));

    assertThat(report.unrecognizedTopics()).isEqualTo(2);
    assertThat(report.unrecognizedTopicIds()).containsExactly(topic(66), topic(77));
    assertThat(report.hasExactlyOneDispositionPerTopic()).isFalse();
  }

  @Test
  void a_topic_with_two_dispositions_is_detected_even_though_the_artifact_constructor_would_refuse_it() {
    List<TopicMappingEntry> duplicated = List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.mapped(topic(1), ref(1)));

    MappingCoverageReport report = MappingCoverage.compute(topics(1), duplicated);

    assertThat(report.duplicateDispositionViolations()).isEqualTo(1);
    assertThat(report.hasExactlyOneDispositionPerTopic()).isFalse();
  }

  @Test
  void a_repeated_topic_concept_link_is_counted_as_a_violation() {
    // the same (topic, concept) pair appearing in two raw entries
    List<TopicMappingEntry> repeated = List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.mapped(topic(1), ref(1)));

    MappingCoverageReport report = MappingCoverage.compute(topics(1), repeated);

    assertThat(report.duplicateLinkViolations()).isEqualTo(1);
  }

  @Test
  void the_report_is_deterministic_regardless_of_input_order() {
    List<TopicMappingEntry> entries = new ArrayList<>(List.of(TopicMappingEntry.mapped(topic(3), ref(9)), TopicMappingEntry.needsConcept(topic(1))));
    MappingCoverageReport reference = MappingCoverage.compute(topics(1, 2, 3, 4), entries);

    for (long seed = 0; seed < 6; seed++) {
      Collections.shuffle(entries, new java.util.Random(seed));
      assertThat(MappingCoverage.compute(topics(4, 3, 2, 1), entries)).isEqualTo(reference);
    }
    assertThat(reference.missingTopicIds()).containsExactly(topic(2), topic(4));
  }
}
