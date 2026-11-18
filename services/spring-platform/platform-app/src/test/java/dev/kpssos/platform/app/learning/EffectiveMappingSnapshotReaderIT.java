package dev.kpssos.platform.app.learning;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogs;
import dev.kpssos.platform.app.curriculum.KnowledgeEngineConceptCatalogsAssembly;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.MappingDisposition;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.learningmap.EffectiveMappingSnapshot;
import dev.kpssos.platform.curriculum.learningmap.EffectiveMappingSnapshotReader;
import dev.kpssos.platform.curriculum.learningmap.LearningMapAssembly;
import dev.kpssos.platform.curriculum.learningmap.LearningMappingReadiness;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-H — {@code EffectiveMappingSnapshotReaderIT} (WAVE7_EXECUTION_BRIEF §4 W7-H): on real PostgreSQL 17 with W7-D2's
 * committed fixtures seeded by {@link SyntheticMappingFixtureLoader} through the real curriculum workflow and the real KE
 * shadow read model, every object built ONLY through the T12 factories ({@code LearningMapAssembly}, {@code
 * KnowledgeEngineConceptCatalogsAssembly}):
 *
 * <ul>
 *   <li>fixture (b) {@code not-ready/} (1:1, 1:N, N:1 and needs_concept topics) -> fan-out / fan-in exact and readiness
 *       {@code NEEDS_CONCEPT_TOPICS(n)};
 *   <li>fixture (a) {@code ready/} -> all 104 topics mapped incl. the 6 {@code guncel} topics, readiness READY under the
 *       test profile through a fresh real KE catalog over the seeded concepts ({@code SYNTHETIC_CATALOG_LABEL} outside it);
 *   <li>fixture (a) with one seeded concept switched to redirected -> {@code CONCEPT_NOT_USABLE(1)}, never followed;
 *   <li>fixture (b) stored as a draft of v1 before fixture (a) seals it -> {@code readEffective} empty and the adapter's
 *       fan-in {@code Unavailable} for that existing, non-effective id.
 * </ul>
 *
 * Each fixture gets its own disposable database: a curriculum version has at most ONE effective mapping, and KE redirects
 * are append-only.
 */
class EffectiveMappingSnapshotReaderIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID V1 = CurriculumIdentity.versionId("1.0");

  private static UUID seal(W7hDatabase db, ContextBoundDataSource curriculum, SyntheticMappingFixtureLoader.Fixture fixture) {
    UUID mappingId =
        SyntheticMappingFixtureLoader.sealInCurriculum(
            fixture,
            new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)),
            new PostgresTopicConceptMappingRepository(curriculum.dataSource()),
            JSON);
    SyntheticMappingFixtureLoader.seedKnowledgeEngine(fixture, db.admin());
    return mappingId;
  }

  private static void assertExact(EffectiveMappingSnapshot snapshot, SyntheticMappingFixtureLoader.Fixture fixture) {
    assertThat(snapshot.curriculumVersionId()).isEqualTo(V1);
    assertThat(snapshot.catalogLabel()).isEqualTo("w7-synthetic-fixture");
    assertThat(snapshot.topics()).hasSize(104);
    for (SyntheticMappingFixtureLoader.Topic t : fixture.topics()) {
      EffectiveMappingSnapshot.TopicFanOut fanOut = snapshot.topics().get(t.curriculumTopicId());
      assertThat(fanOut).as(t.topicKey()).isNotNull();
      assertThat(fanOut.disposition()).isEqualTo(t.mapped() ? MappingDisposition.MAPPED : MappingDisposition.NEEDS_CONCEPT);
      assertThat(fanOut.conceptIds()).isEqualTo(t.conceptIds());
    }
    assertThat(snapshot.fanIn()).isEqualTo(fixture.inverseFanIn());
  }

  @Test
  void the_not_ready_fixture_reads_exactly_and_is_blocked_by_its_needs_concept_topics() {
    SyntheticMappingFixtureLoader.Fixture fixture = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.NOT_READY);
    try (W7hDatabase db = new W7hDatabase("notready")) {
      ContextBoundDataSource curriculum = db.curriculum();
      UUID mappingId = seal(db, curriculum, fixture);

      EffectiveMappingSnapshotReader reader = LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource());
      EffectiveMappingSnapshot snapshot = reader.read(V1).orElseThrow();
      assertThat(snapshot.mappingId()).isEqualTo(mappingId);
      assertExact(snapshot, fixture);
      assertThat(fixture.needsConceptCount()).isGreaterThanOrEqualTo(3);
      assertThat(snapshot.notMappedTopicCount()).isEqualTo(fixture.needsConceptCount());
      assertThat(snapshot.topics().values().stream().anyMatch(t -> t.conceptIds().size() > 1)).as("a 1:N topic").isTrue();
      assertThat(snapshot.fanIn().values().stream().anyMatch(ids -> ids.size() > 1)).as("an N:1 concept").isTrue();
      assertThat(snapshot.fanIn().values().stream().anyMatch(ids -> ids.size() == 1)).as("a 1:1 concept").isTrue();

      KnowledgeEngineConceptCatalogs catalogs = KnowledgeEngineConceptCatalogsAssembly.forDataSource(db.knowledgeEngine().dataSource());
      LearningMappingReadiness.Verdict verdict = LearningMapAssembly.mappingReadiness(curriculum.dataSource(), catalogs::newCatalog, true).evaluate(V1);
      assertThat(verdict.kind()).isEqualTo(LearningMappingReadiness.Kind.NEEDS_CONCEPT_TOPICS);
      assertThat(verdict.count()).isEqualTo(fixture.needsConceptCount());

      CurriculumConceptResolutionAdapter adapter = adapter(curriculum, catalogs, true);
      assertThat(adapter.conceptFanIn(mappingId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY));
      assertThat(adapter.resolve(V1, "paragraf").outcome()).isEqualTo(ResolutionOutcome.NOT_READY);
    }
  }

  @Test
  void the_ready_fixture_is_ready_under_the_test_profile_only_and_a_redirect_makes_it_not_usable() {
    SyntheticMappingFixtureLoader.Fixture fixture = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.READY);
    try (W7hDatabase db = new W7hDatabase("ready")) {
      ContextBoundDataSource curriculum = db.curriculum();
      // fixture (b) stored as a real draft of v1 BEFORE fixture (a) seals v1: an existing artifact that is not effective
      UUID draftId =
          SyntheticMappingFixtureLoader.submitDraftInCurriculum(
              SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.NOT_READY),
              new PostgresCurriculumRegistryRepository(curriculum.dataSource(), new OutboxStore(curriculum.jdbc(), JSON)),
              new PostgresTopicConceptMappingRepository(curriculum.dataSource()),
              JSON);
      UUID mappingId = seal(db, curriculum, fixture);
      assertThat(draftId).isNotEqualTo(mappingId);
      assertThat(new PostgresTopicConceptMappingRepository(curriculum.dataSource()).findMapping(draftId)).as("the draft is stored on v1").hasValueSatisfying(m -> assertThat(m.curriculumVersionId()).isEqualTo(V1));
      assertThat(LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource()).readEffective(draftId)).as("a draft of the sealed v1").isEmpty();
      assertThat(LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource()).readEffective(mappingId)).isPresent();

      EffectiveMappingSnapshot snapshot = LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource()).read(V1).orElseThrow();
      assertExact(snapshot, fixture);
      assertThat(snapshot.notMappedTopicCount()).isZero();
      List<SyntheticMappingFixtureLoader.Topic> guncel = fixture.topics().stream().filter(t -> t.subjectKey().equals("guncel")).toList();
      assertThat(guncel).hasSize(6).allSatisfy(t -> assertThat(snapshot.topics().get(t.curriculumTopicId()).disposition()).isEqualTo(MappingDisposition.MAPPED));

      KnowledgeEngineConceptCatalogs catalogs = KnowledgeEngineConceptCatalogsAssembly.forDataSource(db.knowledgeEngine().dataSource());
      assertThat(LearningMapAssembly.mappingReadiness(curriculum.dataSource(), catalogs::newCatalog, true).evaluate(V1).kind())
          .isEqualTo(LearningMappingReadiness.Kind.READY);
      assertThat(LearningMapAssembly.mappingReadiness(curriculum.dataSource(), catalogs::newCatalog, false).evaluate(V1).kind())
          .isEqualTo(LearningMappingReadiness.Kind.SYNTHETIC_CATALOG_LABEL);

      CurriculumConceptResolutionAdapter adapter = adapter(curriculum, catalogs, true);
      ConceptFanInResult fanIn = adapter.conceptFanIn(mappingId);
      assertThat(fanIn).isInstanceOf(ConceptFanInResult.Available.class);
      assertThat(((ConceptFanInResult.Available) fanIn).fanIn().fanIn()).isEqualTo(fixture.inverseFanIn());
      assertThat(adapter.conceptFanIn(draftId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
      SyntheticMappingFixtureLoader.Topic paragraf = fixture.topic("paragraf").orElseThrow();
      assertThat(adapter.resolve(V1, "paragraf").conceptIds()).isEqualTo(paragraf.conceptIds());
      assertThat(adapter(curriculum, catalogs, false).resolve(V1, "paragraf").outcome()).isEqualTo(ResolutionOutcome.NOT_READY);

      UUID from = paragraf.conceptIds().get(0);
      UUID to = fixture.concepts().stream().map(SyntheticMappingFixtureLoader.Concept::conceptId).filter(c -> !c.equals(from)).findFirst().orElseThrow();
      SyntheticMappingFixtureLoader.redirect(db.admin(), from, to);
      LearningMappingReadiness.Verdict redirected = LearningMapAssembly.mappingReadiness(curriculum.dataSource(), catalogs::newCatalog, true).evaluate(V1);
      assertThat(redirected).hasToString("CONCEPT_NOT_USABLE(1)");
      assertThat(adapter(curriculum, catalogs, true).conceptFanIn(mappingId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY));
    }
  }

  private static CurriculumConceptResolutionAdapter adapter(ContextBoundDataSource curriculum, KnowledgeEngineConceptCatalogs catalogs, boolean testProfile) {
    return new CurriculumConceptResolutionAdapter(
        LearningMapAssembly.legacyTopicReferenceResolver(curriculum.dataSource(), JSON),
        LearningMapAssembly.topicConceptMappingLookup(curriculum.dataSource()),
        LearningMapAssembly.mappingReadiness(curriculum.dataSource(), catalogs::newCatalog, testProfile),
        LearningMapAssembly.effectiveMappingSnapshotReader(curriculum.dataSource()));
  }
}
