package dev.kpssos.platform.knowledgeengine.query;

import java.util.List;

/** A malformed {@code knowledgeEngine.getConceptUsability} request — the contract's VALIDATION failure. */
public final class ConceptUsabilityRequestRejectedException extends IllegalArgumentException {

  private static final long serialVersionUID = 1L;

  private final transient List<String> violations;

  public ConceptUsabilityRequestRejectedException(List<String> violations) {
    super("knowledgeEngine.getConceptUsability request rejected: " + String.join("; ", violations));
    this.violations = List.copyOf(violations);
  }

  /** What is wrong with the request, in a stable order. */
  public List<String> violations() {
    return violations;
  }
}
