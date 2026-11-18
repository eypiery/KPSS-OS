package dev.kpssos.platform.app.learning.bite;

import dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository;

/**
 * W7-A test-only bite fixture: names a curriculum-root repository ({@code PostgresTopicConceptMappingRepository}), which
 * predicate (2) forbids (only {@code LearningMapAssembly} in {@code curriculum.learningmap} may construct it).
 */
final class CurriculumRepositoryBiteFixture {

  private PostgresTopicConceptMappingRepository forbidden;

  private CurriculumRepositoryBiteFixture() {}
}
