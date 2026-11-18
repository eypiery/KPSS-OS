package dev.kpssos.platform.curriculum.learningmap;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.curriculum.PostgresCurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.TopicConceptMappingLookup;
import dev.kpssos.platform.curriculum.TopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.util.Objects;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The ONLY place the Learning composition's curriculum object graph is built (WAVE7_EXECUTION_BRIEF §2 T12 (a), surface
 * fixed by the brief): every curriculum-root constructor the Learning composition needs is called here, inside the
 * curriculum lane, so {@code app.learning} (W7-H's configuration and W7-K's parity CLI) names no curriculum-root
 * repository. Static, Spring-free, and it opens no connection: the DataSource is touched only when a method of a built
 * object is called.
 *
 * <p>The DataSource is the Curriculum Registry context's own pool ({@code curriculum_registry}, runtime role).
 */
public final class LearningMapAssembly {

  private LearningMapAssembly() {}

  /**
   * A null-checking {@link TopicConceptMappingLookup} over {@code PostgresTopicConceptMappingRepository::resolve} —
   * behaviour-identical to {@code TopicConceptMappingService.resolve} (which only null-checks and delegates to the same
   * repository method) without the service's registry + clock dependencies.
   */
  public static TopicConceptMappingLookup topicConceptMappingLookup(DataSource curriculum) {
    return topicConceptMappingLookup(new PostgresTopicConceptMappingRepository(requireDataSource(curriculum)));
  }

  /** The same adapter over any mapping repository (package-private: the equivalence test drives it in memory). */
  static TopicConceptMappingLookup topicConceptMappingLookup(TopicConceptMappingRepository repository) {
    Objects.requireNonNull(repository, "repository");
    return (curriculumVersionId, curriculumTopicId) -> {
      if (curriculumVersionId == null || curriculumTopicId == null) {
        throw new IllegalArgumentException(
            "an explicit curriculumVersionId AND curriculumTopicId are required — there is no implicit current mapping");
      }
      return repository.resolve(curriculumVersionId, curriculumTopicId);
    };
  }

  /**
   * The legacy topic reference resolver over the bundled canonical key index and a READ-ONLY view of the published
   * curriculum registry (the outbox store is constructed for the repository but never written: {@code publish} throws).
   */
  public static LegacyTopicReferenceResolver legacyTopicReferenceResolver(DataSource curriculum, ObjectMapper objectMapper) {
    DataSource ds = requireDataSource(curriculum);
    Objects.requireNonNull(objectMapper, "objectMapper");
    return new LegacyTopicReferenceResolver(
        CanonicalTopicKeyIndex.fromBundledJson(objectMapper),
        new ReadOnlyCurriculumRegistry(new PostgresCurriculumRegistryRepository(ds, new OutboxStore(JdbcClient.create(ds), objectMapper))));
  }

  /** The effective mapping snapshot reader over the curriculum's mapping repository. */
  public static EffectiveMappingSnapshotReader effectiveMappingSnapshotReader(DataSource curriculum) {
    return new EffectiveMappingSnapshotReader(new PostgresTopicConceptMappingRepository(requireDataSource(curriculum)));
  }

  /**
   * Learning mapping readiness over the effective mapping reader and a fresh Knowledge Engine shadow catalog per
   * evaluation (the app passes {@code catalogs::newCatalog}).
   */
  public static LearningMappingReadiness mappingReadiness(
      DataSource curriculum, Supplier<SpringKeShadowConceptCatalog> freshCatalog, boolean testProfile) {
    return new LearningMappingReadiness(effectiveMappingSnapshotReader(curriculum), freshCatalog, testProfile);
  }

  private static DataSource requireDataSource(DataSource curriculum) {
    return Objects.requireNonNull(curriculum, "the Curriculum Registry DataSource is required");
  }
}
