package dev.kpssos.platform.knowledgeengine.query;

import java.util.Map;
import java.util.Objects;

/**
 * One consistent read of the KE shadow for a usability question, taken at ONE watermark.
 *
 * @param appliedSequence the last legacy mutation fact {@code aggregateVersion} the shadow had applied
 *     (the backfill snapshot watermark until the shadow consumer advances it) — {@code ≥ 0}
 * @param lifecycleStatusById {@code concept.lifecycle_status} (Core wire value) per lowercase concept id,
 *     for every requested id the shadow knows; an absent key means UNKNOWN
 * @param redirects {@code concept_redirect} edges {@code from_concept_id → to_concept_id} (lowercase
 *     text) covering every requested id AND the whole chain reachable from it, so a redirect cycle is
 *     detected without another read
 */
public record ConceptUsabilitySnapshot(long appliedSequence, Map<String, String> lifecycleStatusById, Map<String, String> redirects) {

  public ConceptUsabilitySnapshot {
    if (appliedSequence < 0) throw new IllegalArgumentException("appliedSequence must be >= 0");
    lifecycleStatusById = Map.copyOf(Objects.requireNonNull(lifecycleStatusById, "lifecycleStatusById"));
    redirects = Map.copyOf(Objects.requireNonNull(redirects, "redirects"));
  }
}
