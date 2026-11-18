package dev.kpssos.platform.app.learning.bite;

import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;

/**
 * W7-A test-only bite fixture: names a Knowledge Engine type ({@code ConceptUsabilityQueryService}), which predicate
 * (3) forbids (KE is reached only through the {@code app.curriculum} assembly factory).
 */
final class KnowledgeEngineBiteFixture {

  private ConceptUsabilityQueryService forbidden;

  private KnowledgeEngineBiteFixture() {}
}
