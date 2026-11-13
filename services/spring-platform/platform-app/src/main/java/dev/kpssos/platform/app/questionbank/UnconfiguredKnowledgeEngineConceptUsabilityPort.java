package dev.kpssos.platform.app.questionbank;

import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityPort;
import dev.kpssos.platform.questionbank.application.ConceptUsabilityUnavailableException;

/**
 * The FAIL-CLOSED {@link ConceptUsabilityPort} used when the Knowledge Engine context is not wired in this process
 * (W5-W decision): every call fails with the port's not-ready failure, which the authoring service reports as {@code
 * CONCEPT_USABILITY_UNAVAILABLE}.
 *
 * <p>Why the W5-L {@code StubConceptUsabilityPort} is NOT kept as a fallback: the stub answers from a FIXED id set, so
 * in a deployment it would either approve concepts nobody checked (a non-empty set) or claim every concept is {@code
 * UNKNOWN} (an empty set, reported as {@code CONCEPT_NOT_USABLE}). Both are statements about concepts this process
 * cannot make; "not ready" is the only truthful answer. Since every authored question needs at least one concept
 * (decision T9), submit and publish are refused while the Knowledge Engine is off; create and revise (which validate no
 * reference) still work. The stub stays a test double.
 */
public final class UnconfiguredKnowledgeEngineConceptUsabilityPort implements ConceptUsabilityPort {

  /** The message of every refusal (no Knowledge Engine shadow is wired here). */
  public static final String NOT_CONFIGURED = "KNOWLEDGE_ENGINE_NOT_CONFIGURED";

  @Override
  public KeGetConceptUsabilityResponse getConceptUsability(KeGetConceptUsabilityRequest request) {
    throw new ConceptUsabilityUnavailableException(NOT_CONFIGURED);
  }
}
