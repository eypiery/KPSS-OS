package dev.kpssos.platform.knowledgeengine.shadow;

import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import java.util.Objects;

/**
 * The per-fact apply the consumer calls inside its transaction. Production is {@link KnowledgeEngineApplyService} (all
 * 28 ops, typed incidents incl. {@code UNEXPECTED_FAILURE}; brief §7 W5-1); the seam exists so a test can inject a
 * failure at the consumer boundary. An exception escaping it is still caught by the consumer and recorded as an
 * {@code UNEXPECTED_FAILURE} incident (brief §7 W4-3) — never a dropped fact.
 */
@FunctionalInterface
public interface KeShadowApplyPort {

  GraphApplyOutcome apply(LegacyMutationFact fact);

  static KeShadowApplyPort of(KnowledgeEngineApplyService service) {
    Objects.requireNonNull(service, "service");
    return service::apply;
  }
}
