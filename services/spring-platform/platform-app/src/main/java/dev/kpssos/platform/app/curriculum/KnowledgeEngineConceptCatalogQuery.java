package dev.kpssos.platform.app.curriculum;

import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog.CatalogNotReadyException;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityQueryService;
import dev.kpssos.platform.knowledgeengine.query.ConceptUsabilityUnavailableException;
import java.util.Objects;

/**
 * The composition-root binding of Curriculum Registry's consumer-owned {@link SpringKeShadowConceptCatalog.UsabilityQuery}
 * port onto the Knowledge Engine's in-process {@link ConceptUsabilityQueryService} (W5-J; WAVE5_EXECUTION_BRIEF §7 W5-8
 * (d)). It lives here because {@code platform-curriculum} may not depend on {@code platform-knowledge-engine} (§M28):
 * both sides speak only the GENERATED {@code knowledgeEngine.getConceptUsability} v1 types, so the request and the
 * response pass through unchanged.
 *
 * <p>Failure mapping (fail closed, as the port requires):
 *
 * <ul>
 *   <li>the Knowledge Engine {@link ConceptUsabilityUnavailableException} ({@code SHADOW_NOT_READY}) becomes the port's
 *       {@link CatalogNotReadyException} with the same contract failure code — no id may then be treated as unknown;
 *   <li>everything else (a refused request, a shadow integrity failure) propagates unchanged and fails the validation in
 *       progress; the catalog view also re-checks every answer against the contract itself.
 * </ul>
 */
public final class KnowledgeEngineConceptCatalogQuery implements SpringKeShadowConceptCatalog.UsabilityQuery {

  private final ConceptUsabilityQueryService query;

  public KnowledgeEngineConceptCatalogQuery(ConceptUsabilityQueryService query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public KeGetConceptUsabilityResponse query(KeGetConceptUsabilityRequest request) {
    try {
      return query.getConceptUsability(request);
    } catch (ConceptUsabilityUnavailableException notReady) {
      CatalogNotReadyException mapped = new CatalogNotReadyException(notReady.failureCode());
      mapped.initCause(notReady);
      throw mapped;
    }
  }
}
