package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * Thrown when {@link StaffAllowlistRepository#revoke} is called with an {@code expectedVersion}
 * that no longer matches the durable {@code status_version} — the newer standing is never
 * overwritten. Mirrors {@link StaleAccountStandingVersionException} exactly: reuses the
 * foundation {@link ErrorCategory#CONFLICT} taxonomy, no context-specific error format.
 */
public class StaleStaffAllowlistVersionException extends PlatformException {

  public StaleStaffAllowlistVersionException(String message) {
    super(ErrorCategory.CONFLICT, "STAFF_ALLOWLIST_VERSION_CONFLICT", message);
  }
}
