package dev.kpssos.platform.curriculum.learningmap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.platform.curriculum.ConceptRef;
import dev.kpssos.platform.curriculum.MappingDisposition;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.curriculum.learningmap.LearningMappingReadiness.Kind;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-H — Learning mapping readiness (WAVE7_EXECUTION_BRIEF §2 T9, D-W7-13 / D-W7-15, §4 W7-H "LearningMappingReadinessTest"):
 * each verdict, incl. a synthetic label outside the test profile and a redirected concept -> CONCEPT_NOT_USABLE; plus the
 * snapshot reader's fan-out / fan-in over 1:1, 1:N and N:1 topics.
 */
class LearningMappingReadinessTest {

  private static final UUID VERSION = LearningMapFixtures.synthetic('a', 1);
  private static final UUID T1 = LearningMapFixtures.synthetic('b', 1);
  private static final UUID T2 = LearningMapFixtures.synthetic('b', 2);
  private static final UUID T3 = LearningMapFixtures.synthetic('b', 3);
  private static final UUID T4 = LearningMapFixtures.synthetic('b', 4);
  private static final UUID C1 = LearningMapFixtures.synthetic('c', 1);
  private static final UUID C2 = LearningMapFixtures.synthetic('c', 2);
  private static final UUID C3 = LearningMapFixtures.synthetic('c', 3);

  /** T1 -> C1 (1:1); T2 -> C2, C3 (1:N); T3 -> C3 (N:1 with T2 on C3); optionally T4 needs_concept. */
  private static List<TopicMappingEntry> entries(boolean withNeedsConcept) {
    List<TopicMappingEntry> e = new ArrayList<>();
    e.add(TopicMappingEntry.mapped(T1, new ConceptRef(C1)));
    e.add(TopicMappingEntry.mapped(T2, new ConceptRef(C3), new ConceptRef(C2)));
    e.add(TopicMappingEntry.mapped(T3, new ConceptRef(C3)));
    e.add(withNeedsConcept ? TopicMappingEntry.needsConcept(T4) : TopicMappingEntry.mapped(T4, new ConceptRef(C1)));
    return e;
  }

  private static LearningMappingReadiness readiness(LearningMapFixtures.InMemoryMappings mappings, LearningMapFixtures.ShadowUsabilityFixture shadow, boolean test) {
    return new LearningMappingReadiness(
        new EffectiveMappingSnapshotReader(mappings), shadow == null ? () -> null : () -> new SpringKeShadowConceptCatalog(shadow), test);
  }

  private static LearningMapFixtures.ShadowUsabilityFixture allPublished() {
    return new LearningMapFixtures.ShadowUsabilityFixture().published(C1, C2, C3);
  }

  @Test
  void a_sealed_spring_ke_shadow_mapping_with_every_concept_usable_is_ready() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    UUID mappingId = m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(false));
    LearningMappingReadiness.Verdict v = readiness(m, allPublished(), false).evaluate(VERSION);
    assertThat(v.kind()).isEqualTo(Kind.READY);
    assertThat(v.ready()).isTrue();
    assertThat(v.mappingId()).isEqualTo(mappingId);
    assertThat(v.catalogLabel()).isEqualTo("spring-ke-shadow");
  }

  @Test
  void no_effective_mapping_when_the_version_is_unsealed() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.draft(VERSION, entries(false));
    LearningMappingReadiness.Verdict v = readiness(m, allPublished(), true).evaluate(VERSION);
    assertThat(v.kind()).isEqualTo(Kind.NO_EFFECTIVE_MAPPING);
    assertThat(v.snapshot()).isEmpty();
    assertThat(v.mappingId()).isNull();
  }

  @Test
  void a_synthetic_label_is_ready_only_under_the_test_profile_and_any_other_label_is_refused() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.seal(VERSION, "w7-synthetic-fixture", entries(false));
    assertThat(readiness(m, allPublished(), true).evaluate(VERSION).kind()).isEqualTo(Kind.READY);
    assertThat(readiness(m, allPublished(), false).evaluate(VERSION).kind()).isEqualTo(Kind.SYNTHETIC_CATALOG_LABEL);

    LearningMapFixtures.InMemoryMappings other = new LearningMapFixtures.InMemoryMappings();
    other.seal(VERSION, "some-other-catalog", entries(false));
    assertThat(readiness(other, allPublished(), true).evaluate(VERSION).kind()).isEqualTo(Kind.UNACCEPTED_CATALOG_LABEL);
  }

  @Test
  void any_needs_concept_topic_blocks_readiness_with_its_count() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(true));
    LearningMappingReadiness.Verdict v = readiness(m, allPublished(), false).evaluate(VERSION);
    assertThat(v.kind()).isEqualTo(Kind.NEEDS_CONCEPT_TOPICS);
    assertThat(v.count()).isEqualTo(1);
    assertThat(v).hasToString("NEEDS_CONCEPT_TOPICS(1)");
  }

  @Test
  void a_redirected_deprecated_or_unknown_concept_is_not_usable_and_never_followed() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(false));

    LearningMapFixtures.ShadowUsabilityFixture redirected = allPublished().redirect(C2, C1);
    LearningMappingReadiness.Verdict v = readiness(m, redirected, false).evaluate(VERSION);
    assertThat(v.kind()).isEqualTo(Kind.CONCEPT_NOT_USABLE);
    assertThat(v.count()).isEqualTo(1);

    LearningMapFixtures.ShadowUsabilityFixture mixed = new LearningMapFixtures.ShadowUsabilityFixture().published(C1).status(C2, KeStatus.Deprecated);
    assertThat(readiness(m, mixed, false).evaluate(VERSION)).hasToString("CONCEPT_NOT_USABLE(2)"); // C2 deprecated, C3 unknown
  }

  @Test
  void a_catalog_that_cannot_answer_or_no_catalog_at_all_is_catalog_not_ready() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(false));
    LearningMapFixtures.ShadowUsabilityFixture notReady = allPublished();
    notReady.ready = false;
    assertThat(readiness(m, notReady, false).evaluate(VERSION).kind()).isEqualTo(Kind.CATALOG_NOT_READY);
    assertThat(readiness(m, null, false).evaluate(VERSION).kind()).isEqualTo(Kind.CATALOG_NOT_READY);
  }

  @Test
  void every_evaluation_asks_a_fresh_catalog() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(false));
    LearningMapFixtures.ShadowUsabilityFixture shadow = allPublished();
    LearningMappingReadiness readiness = readiness(m, shadow, false);
    readiness.evaluate(VERSION);
    readiness.evaluate(VERSION);
    assertThat(shadow.queries).as("no verdict cached across evaluations").isEqualTo(2);
    shadow.redirect(C1, C2);
    assertThat(readiness.evaluate(VERSION).kind()).isEqualTo(Kind.CONCEPT_NOT_USABLE);
  }

  @Test
  void the_snapshot_reader_exposes_exact_fan_out_and_whole_fan_in_and_only_for_the_effective_mapping() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    UUID mappingId = m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(true));
    EffectiveMappingSnapshotReader reader = new EffectiveMappingSnapshotReader(m);

    EffectiveMappingSnapshot s = reader.read(VERSION).orElseThrow();
    assertThat(s.mappingId()).isEqualTo(mappingId);
    assertThat(s.topics().get(T2).conceptIds()).containsExactly(C2, C3);
    assertThat(s.topics().get(T4).disposition()).isEqualTo(MappingDisposition.NEEDS_CONCEPT);
    assertThat(s.fanIn()).containsOnlyKeys(C1, C2, C3);
    assertThat(s.fanIn().get(C1)).containsExactly(T1);
    assertThat(s.fanIn().get(C2)).containsExactly(T2);
    assertThat(s.fanIn().get(C3)).containsExactly(T2, T3);
    assertThat(s.notMappedTopicCount()).isEqualTo(1);

    assertThat(reader.readEffective(mappingId)).contains(s);
    UUID draft = m.draft(LearningMapFixtures.synthetic('a', 2), entries(false));
    assertThat(reader.readEffective(draft)).as("an unsealed artifact").isEmpty();
    assertThat(reader.readEffective(LearningMapFixtures.synthetic('f', 1))).as("an unknown id").isEmpty();
    assertThat(reader.read(LearningMapFixtures.synthetic('a', 3))).isEmpty();
    assertThatThrownBy(() -> reader.read(null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void read_effective_answers_empty_for_a_draft_or_a_superseded_artifact_of_a_sealed_version() {
    LearningMapFixtures.InMemoryMappings m = new LearningMapFixtures.InMemoryMappings();
    UUID first = m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(false));
    UUID draft = m.draft(VERSION, entries(true)); // a stored artifact of the SAME, sealed version
    EffectiveMappingSnapshotReader reader = new EffectiveMappingSnapshotReader(m);

    assertThat(draft).isNotEqualTo(first);
    assertThat(m.findMapping(draft)).as("the draft really exists").isPresent();
    assertThat(m.findEffective(VERSION)).as("its version is sealed").isPresent();
    assertThat(reader.readEffective(draft)).as("a draft of a sealed version is not the effective mapping").isEmpty();
    assertThat(reader.readEffective(first)).isPresent();

    UUID second = m.seal(VERSION, SpringKeShadowConceptCatalog.LABEL, entries(true)); // the in-memory seal is replaced
    assertThat(second).isNotEqualTo(first);
    assertThat(reader.readEffective(first)).as("a superseded artifact").isEmpty();
    assertThat(reader.readEffective(second).orElseThrow().mappingId()).isEqualTo(second);
  }
}
