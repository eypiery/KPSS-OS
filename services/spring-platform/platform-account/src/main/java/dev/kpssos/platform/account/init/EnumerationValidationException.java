package dev.kpssos.platform.account.init;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Map;

/**
 * A structural problem in an authorized identity enumeration, detected BEFORE any irreversible
 * baseline effect. Reuses the foundation {@link ErrorCategory#VALIDATION} taxonomy; the
 * message is a safe token and never echoes a hostile cursor value, a raw identity payload or a
 * source credential (§O12).
 *
 * <p>The {@link Kind} lets a test assert the precise failure without parsing prose.
 */
public class EnumerationValidationException extends PlatformException {

  /** The precise structural failure. Every value fails closed with zero mutation. */
  public enum Kind {
    PAGE_SIZE_INVALID,
    PAGE_OVERSIZED,
    CURSOR_MALFORMED,
    CURSOR_NOT_PROGRESSING,
    CURSOR_CYCLE,
    TRAVERSAL_BOUND_EXCEEDED,
    POPULATION_BOUND_EXCEEDED,
    IDENTITY_MALFORMED,
    CLASSIFICATION_INVALID,
    CONTRADICTORY_CLASSIFICATION
  }

  private final transient Kind kind;

  public EnumerationValidationException(Kind kind, String message) {
    super(ErrorCategory.VALIDATION, "ENUMERATION_" + kind.name(), message, Map.of("kind", kind.name()), null);
    this.kind = kind;
  }

  public Kind kind() {
    return kind;
  }
}
