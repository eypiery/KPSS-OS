package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A standing mutation was attempted with an expected {@code status_version} that no longer
 * matches the durable row (a stale writer, or no such account). The write is refused —
 * the newer standing is NEVER overwritten (§C10 stale-event rejection). Reuses the
 * foundation {@link ErrorCategory#CONFLICT} taxonomy; no context-specific error format.
 */
public class StaleAccountStandingVersionException extends PlatformException {

  public StaleAccountStandingVersionException(String message) {
    super(ErrorCategory.CONFLICT, "ACCOUNT_STANDING_VERSION_CONFLICT", message);
  }
}
