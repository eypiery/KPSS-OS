package dev.kpssos.platform.app.curriculum;

import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import java.util.Objects;

/**
 * Hands out Curriculum Registry's {@link SpringKeShadowConceptCatalog} views over the Knowledge Engine query (W5-W2;
 * WAVE5_EXECUTION_BRIEF §7 W5-8 (d)). A view is short-lived and per-validation (it caches verdicts and never refreshes
 * them), so this is a factory, not a singleton view: a caller of {@code TopicConceptMappingService.seal} asks for a
 * {@link #newCatalog() new catalog} per validation and passes it in. Nothing calls it on startup; creating a view opens no
 * connection — the runtime pool is touched only when a verdict is asked for.
 */
public final class KnowledgeEngineConceptCatalogs {

  private final SpringKeShadowConceptCatalog.UsabilityQuery query;

  public KnowledgeEngineConceptCatalogs(SpringKeShadowConceptCatalog.UsabilityQuery query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  /** A fresh, empty view (label {@value SpringKeShadowConceptCatalog#LABEL}) for ONE validation. */
  public SpringKeShadowConceptCatalog newCatalog() {
    return new SpringKeShadowConceptCatalog(query);
  }
}
