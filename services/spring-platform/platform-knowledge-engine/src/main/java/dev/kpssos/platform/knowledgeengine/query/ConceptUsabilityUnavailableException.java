package dev.kpssos.platform.knowledgeengine.query;

import dev.kpssos.contracts.generated.KeConceptUsabilityFailureCode;
import java.util.Objects;

/**
 * The contract's typed failure ({@code KeConceptUsabilityFailureCode}). {@code SHADOW_NOT_READY}: the KE
 * shadow has not completed its baseline backfill, so an UNKNOWN verdict would be misleading — the caller
 * must not treat any id as unknown.
 */
public final class ConceptUsabilityUnavailableException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  private final KeConceptUsabilityFailureCode failureCode;

  public ConceptUsabilityUnavailableException(KeConceptUsabilityFailureCode failureCode) {
    super("knowledgeEngine.getConceptUsability unavailable: " + Objects.requireNonNull(failureCode, "failureCode").wireValue());
    this.failureCode = failureCode;
  }

  public KeConceptUsabilityFailureCode failureCode() {
    return failureCode;
  }
}
