package dev.kpssos.platform.knowledgeengine.query;

import java.util.Optional;
import java.util.Set;

/**
 * The read seam behind {@link ConceptUsabilityQueryService}: the IO stays here, the verdict logic stays
 * pure. The production adapter is {@link PostgresConceptUsabilityReadModel} (the context's own schema,
 * runtime role, read-only); tests use an in-memory fixture shadow.
 */
public interface ConceptUsabilityReadModel {

  /**
   * Reads, in ONE consistent snapshot, the lifecycle status and redirect chain of {@code conceptIds}.
   *
   * @param conceptIds 1–500 distinct lowercase concept ids (already validated by the caller)
   * @return empty iff the shadow is NOT READY (no completed baseline backfill, or a backfill run is in
   *     progress) — the caller then answers {@code SHADOW_NOT_READY}, never UNKNOWN
   */
  Optional<ConceptUsabilitySnapshot> read(Set<String> conceptIds);
}
