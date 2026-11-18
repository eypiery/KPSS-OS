package dev.kpssos.platform.curriculum.learningmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.CurriculumSubject;
import dev.kpssos.platform.curriculum.CurriculumTopic;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReference.Outcome;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-H — the curriculum learning-map seam (WAVE7_EXECUTION_BRIEF §1 C12, §4 W7-H "LearningMapSeamTest"): every bundled key
 * resolves to an id present in a published v1 built from the bundled JSON; a legacy UUID resolves through {@code
 * legacy_topic_id}; unknown, NULL, not-in-version and subject mismatch are each typed.
 */
class LearningMapSeamTest {

  private static final UUID LEGACY_TOPIC = LearningMapFixtures.synthetic('e', 1);

  /** v1 with one topic ({@code paragraf}) carrying a pre-normalisation Core topic UUID. */
  private static CurriculumVersion v1WithLegacyId() {
    CurriculumVersion v1 = LearningMapFixtures.bundledV1();
    List<CurriculumSubject> subjects = new ArrayList<>();
    for (CurriculumSubject s : v1.subjects()) {
      List<CurriculumTopic> topics = new ArrayList<>();
      for (CurriculumTopic t : s.topics()) {
        boolean legacy = t.id().equals(CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON).topicId("paragraf").orElseThrow());
        topics.add(new CurriculumTopic(t.id(), t.curriculumSubjectId(), t.legacySubjectId(), legacy ? LEGACY_TOPIC : t.legacyTopicId(), t.name(), t.order()));
      }
      subjects.add(new CurriculumSubject(s.id(), s.curriculumVersionId(), s.legacySubjectId(), s.name(), s.order(), topics));
    }
    return new CurriculumVersion(v1.id(), v1.publishedAt(), subjects);
  }

  /** Another version holding only the turkce subject (so every non-turkce canonical key is NOT in it). */
  private static CurriculumVersion turkceOnly(UUID id) {
    CurriculumSubject turkce = LearningMapFixtures.bundledV1().subjects().stream().filter(s -> s.id().equals(dev.kpssos.platform.curriculum.CurriculumIdentity.subjectId("1.0", "turkce"))).findFirst().orElseThrow();
    return new CurriculumVersion(id, LearningMapFixtures.T0, List.of(new CurriculumSubject(turkce.id(), id, null, turkce.name(), turkce.order(), turkce.topics())));
  }

  private static LegacyTopicReferenceResolver resolver(CurriculumVersion... versions) {
    LearningMapFixtures.InMemoryRegistry registry = new LearningMapFixtures.InMemoryRegistry();
    for (CurriculumVersion v : versions) registry.with(v);
    return new LegacyTopicReferenceResolver(CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON), new ReadOnlyCurriculumRegistry(registry));
  }

  @Test
  void all_104_bundled_keys_resolve_to_ids_present_in_the_published_v1() {
    CurriculumVersion v1 = LearningMapFixtures.bundledV1();
    Set<UUID> published = new HashSet<>();
    v1.subjects().forEach(s -> s.topics().forEach(t -> published.add(t.id())));
    assertThat(published).hasSize(104);

    LegacyTopicReferenceResolver resolver = resolver(v1);
    Set<UUID> resolved = new HashSet<>();
    for (String key : CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON).topicKeys()) {
      LegacyTopicReference ref = resolver.resolve(v1.id(), key);
      assertThat(ref.outcome()).as(key).isEqualTo(Outcome.RESOLVED_CANONICAL_KEY);
      resolved.add(ref.curriculumTopicId());
    }
    assertThat(resolved).isEqualTo(published);
  }

  @Test
  void a_legacy_core_topic_uuid_resolves_through_legacy_topic_id_in_either_case() {
    CurriculumVersion v1 = v1WithLegacyId();
    UUID paragraf = CanonicalTopicKeyIndex.fromBundledJson(LearningMapFixtures.JSON).topicId("paragraf").orElseThrow();
    LegacyTopicReferenceResolver resolver = resolver(v1);
    assertThat(resolver.resolve(v1.id(), LEGACY_TOPIC.toString())).isEqualTo(new LegacyTopicReference(Outcome.RESOLVED_LEGACY_UUID, paragraf));
    assertThat(resolver.resolve(v1.id(), LEGACY_TOPIC.toString().toUpperCase(java.util.Locale.ROOT)).outcome()).isEqualTo(Outcome.RESOLVED_LEGACY_UUID);
  }

  @Test
  void unknown_null_not_in_version_and_subject_mismatch_are_each_typed() {
    CurriculumVersion v1 = v1WithLegacyId();
    UUID other = LearningMapFixtures.synthetic('a', 9);
    LegacyTopicReferenceResolver resolver = resolver(v1, turkceOnly(other));

    assertThat(resolver.resolve(v1.id(), "no-such-topic").outcome()).isEqualTo(Outcome.UNKNOWN_REFERENCE);
    assertThat(resolver.resolve(v1.id(), "").outcome()).isEqualTo(Outcome.UNKNOWN_REFERENCE);
    assertThat(resolver.resolve(v1.id(), LearningMapFixtures.synthetic('e', 2).toString()).outcome()).as("an unknown UUID").isEqualTo(Outcome.UNKNOWN_REFERENCE);
    assertThat(resolver.resolve(v1.id(), null)).isEqualTo(new LegacyTopicReference(Outcome.NULL_REFERENCE, null));
    assertThat(resolver.resolve(other, "islam-tarihi").outcome()).as("a tarih key in a turkce-only version").isEqualTo(Outcome.NOT_IN_VERSION);
    assertThat(resolver.resolve(other, "paragraf").outcome()).isEqualTo(Outcome.RESOLVED_CANONICAL_KEY);

    assertThat(resolver.resolve(v1.id(), "turkce", "paragraf").outcome()).isEqualTo(Outcome.RESOLVED_CANONICAL_KEY);
    assertThat(resolver.resolve(v1.id(), "tarih", "paragraf").outcome()).isEqualTo(Outcome.SUBJECT_MISMATCH);
    assertThat(resolver.resolve(v1.id(), "tarih", LEGACY_TOPIC.toString()).outcome()).isEqualTo(Outcome.SUBJECT_MISMATCH);
    assertThat(resolver.resolve(v1.id(), null, "paragraf").outcome()).isEqualTo(Outcome.SUBJECT_MISMATCH);
    assertThat(resolver.resolve(v1.id(), "tarih", "no-such-topic").outcome()).isEqualTo(Outcome.UNKNOWN_REFERENCE);
  }

  @Test
  void an_unpublished_version_fails_closed_and_there_is_no_implicit_version() {
    LegacyTopicReferenceResolver resolver = resolver(LearningMapFixtures.bundledV1());
    assertThatThrownBy(() -> resolver.resolve(LearningMapFixtures.synthetic('a', 1), "paragraf")).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> resolver.resolve(null, "paragraf")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void the_read_only_registry_delegates_reads_and_refuses_publish() {
    CurriculumVersion v1 = LearningMapFixtures.bundledV1();
    ReadOnlyCurriculumRegistry registry = new ReadOnlyCurriculumRegistry(new LearningMapFixtures.InMemoryRegistry().with(v1));
    assertThat(registry.findById(v1.id())).contains(v1);
    assertThatThrownBy(() -> registry.publish(v1, null)).isInstanceOf(UnsupportedOperationException.class);
  }
}
