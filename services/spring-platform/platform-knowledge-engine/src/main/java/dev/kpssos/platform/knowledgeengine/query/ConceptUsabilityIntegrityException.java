package dev.kpssos.platform.knowledgeengine.query;

/**
 * The shadow holds a state Core's invariants forbid (a redirect cycle, a malformed redirect target, an
 * unknown lifecycle status) or the service produced a response its own contract
 * predicate refuses. The query FAILS CLOSED instead of answering: a verdict over corrupt state would be
 * evidence of nothing. This is NOT a contract failure code — it is a parity incident for the operator.
 */
public final class ConceptUsabilityIntegrityException extends IllegalStateException {

  private static final long serialVersionUID = 1L;

  public ConceptUsabilityIntegrityException(String message) {
    super(message);
  }
}
