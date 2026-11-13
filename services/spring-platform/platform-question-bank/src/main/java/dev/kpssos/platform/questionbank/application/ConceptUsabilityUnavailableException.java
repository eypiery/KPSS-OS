package dev.kpssos.platform.questionbank.application;

/**
 * The concept usability query answered {@code SHADOW_NOT_READY} (W5-C {@code
 * KeConceptUsabilityFailureCode}): its verdicts must not be trusted, so nothing is treated as usable.
 * The authoring service maps it to {@code CONCEPT_USABILITY_UNAVAILABLE}.
 */
public final class ConceptUsabilityUnavailableException extends RuntimeException {

  public ConceptUsabilityUnavailableException(String message) {
    super(message);
  }
}
