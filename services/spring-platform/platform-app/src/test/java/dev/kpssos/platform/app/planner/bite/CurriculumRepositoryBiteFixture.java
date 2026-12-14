package dev.kpssos.platform.app.planner.bite;

import dev.kpssos.platform.curriculum.PostgresTopicConceptMappingRepository;

/**
 * W8-A test-only bite fixture: names a curriculum-root repository ({@code PostgresTopicConceptMappingRepository}), which
 * predicate (2) forbids (the Planner composition reaches curriculum only through {@code curriculum.learningmap} and {@code
 * CurriculumIdentity}).
 */
final class CurriculumRepositoryBiteFixture {

  private PostgresTopicConceptMappingRepository forbidden;

  private CurriculumRepositoryBiteFixture() {}
}
