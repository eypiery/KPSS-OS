package dev.kpssos.platform.app.curriculum;

import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.PostgresConceptUsabilityReadModel;
import java.util.Objects;
import javax.sql.DataSource;

/**
 * Builds Curriculum Registry's Knowledge-Engine-backed catalog factory from a Knowledge Engine DataSource, without a
 * Spring context (WAVE7_EXECUTION_BRIEF §2 T12 (b), surface fixed by the brief). The Learning composition's plain-{@code
 * main} parity CLI (W7-K) reaches the Knowledge Engine ONLY through this factory, so {@code app.learning} names no KE
 * type; the two KE types used here are both in {@code knowledgeengine.query}, as {@code
 * curriculum_composition_reaches_the_knowledge_engine_only_through_its_query} allows for {@code app.curriculum}.
 *
 * <p>Read only and lazy: building the graph opens no connection; each {@link KnowledgeEngineConceptCatalogs#newCatalog()}
 * view queries the KE shadow read model only when a verdict is asked for.
 */
public final class KnowledgeEngineConceptCatalogsAssembly {

  private KnowledgeEngineConceptCatalogsAssembly() {}

  /** @param knowledgeEngine the Knowledge Engine context's own runtime pool ({@code knowledge_engine} schema) */
  public static KnowledgeEngineConceptCatalogs forDataSource(DataSource knowledgeEngine) {
    Objects.requireNonNull(knowledgeEngine, "the Knowledge Engine DataSource is required");
    return new KnowledgeEngineConceptCatalogs(
        new KnowledgeEngineConceptCatalogQuery(new ConceptUsabilityQueryService(new PostgresConceptUsabilityReadModel(knowledgeEngine))));
  }
}
