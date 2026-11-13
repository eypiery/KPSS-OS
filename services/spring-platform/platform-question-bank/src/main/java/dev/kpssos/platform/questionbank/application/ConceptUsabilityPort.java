package dev.kpssos.platform.questionbank.application;

import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;

/**
 * Outbound port: the published {@code knowledgeEngine.getConceptUsability} v1 query (W5-C contract,
 * served by the Spring KE shadow from W5-J). The Question Bank validates concept ids through it only —
 * never through a Knowledge Engine class or table (§M28; contract types only).
 *
 * <p>Brief C15: W5-J builds the KE query in parallel, so this window ships {@link
 * StubConceptUsabilityPort}; the KE-backed adapter is wired once W5-J lands.
 */
public interface ConceptUsabilityPort {

  /**
   * One verdict per requested id.
   *
   * @throws ConceptUsabilityUnavailableException when the KE shadow is not ready ({@code
   *     SHADOW_NOT_READY}) — the caller must then treat NO id as usable (fail closed)
   */
  KeGetConceptUsabilityResponse getConceptUsability(KeGetConceptUsabilityRequest request);
}
