package dev.kpssos.platform.account.init;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Map;

/**
 * A concurrency / restart-consistency conflict in the existing-user initialization batch —
 * always fail-closed, never last-writer-wins. Reuses the foundation {@link ErrorCategory#CONFLICT}
 * taxonomy.
 */
public class AccountInitializationConflictException extends PlatformException {

  public enum Kind {
    /** A resume was attempted against a materially different enumeration population (§M32 / §M40). */
    SOURCE_VIEW_DRIFT,
    /** A stale / concurrent worker tried to advance or complete a checkpoint it no longer owns. */
    STALE_WORKER,
    /** The batch id was already finalized for a different enumeration view. */
    BATCH_ID_ALREADY_FINALIZED
  }

  private final transient Kind kind;

  public AccountInitializationConflictException(Kind kind, String message) {
    super(ErrorCategory.CONFLICT, "ACCOUNT_INITIALIZATION_" + kind.name(), message, Map.of("kind", kind.name()), null);
    this.kind = kind;
  }

  public Kind kind() {
    return kind;
  }
}
