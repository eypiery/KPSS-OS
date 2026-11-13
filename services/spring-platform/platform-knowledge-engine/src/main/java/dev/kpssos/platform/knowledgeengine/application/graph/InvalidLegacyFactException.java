package dev.kpssos.platform.knowledgeengine.application.graph;

/**
 * A legacy mutation fact that cannot be applied as recorded: its envelope or payload does not have the shape the W5-C
 * contract and the Core producer ({@code src/application/ke-authoring-facts.ts}) pin, or an op-specific {@code input} /
 * {@code generated} value the apply needs is missing or malformed. The apply surfaces it as a
 * {@link ParityIncidentKind#INVALID_FACT} incident — never a silent skip.
 */
public final class InvalidLegacyFactException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public InvalidLegacyFactException(String message) {
    super(message);
  }

  public InvalidLegacyFactException(String message, Throwable cause) {
    super(message, cause);
  }
}
