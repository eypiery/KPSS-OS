package dev.kpssos.platform.account.shadow;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;

/**
 * A replay of an already receipted registration {@code event_id} that carries a DIFFERENT payload
 * (a different canonical-envelope digest, or a different user id). The database refused it and
 * wrote nothing; the consumer counts it as a rejection instead of masking it as a duplicate
 * (Wave 2 gap S5 — {@code W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING}). The message never echoes an
 * id or a digest.
 */
public final class RegistrationReceiptConflictException extends PlatformException {

  public RegistrationReceiptConflictException() {
    super(ErrorCategory.CONFLICT, "REGISTRATION_RECEIPT_CONFLICTING_REPLAY", "conflicting replay of a consumed registration event");
  }
}
