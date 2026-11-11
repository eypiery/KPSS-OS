package dev.kpssos.platform.account.shadow;

import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Map;

/**
 * A strict-contract-parsing failure for a backbone message claiming to be
 * {@code account.registered}. A rejected event triggers NO {@code AccountStanding} mutation,
 * NO consumer receipt, and NO false ack (§M9.3 consumer policy — "it never reaches the
 * handler silently"). Reuses {@link ErrorCategory#VALIDATION}; the message is a safe token
 * and never echoes the envelope payload, a raw id, or a credential.
 */
public class RegistrationEventRejection extends PlatformException {

  /** The precise reason — a bounded metric dimension, never a per-event label value. */
  public enum Reason {
    UNPARSEABLE_JSON,
    MALFORMED_ENVELOPE,
    MISSING_REQUIRED_FIELD,
    WRONG_TYPE,
    WRONG_VERSION,
    MISSING_EVENT_ID,
    MALFORMED_EVENT_ID,
    MISSING_USER_ID,
    INVALID_USER_UUID,
    PAYLOAD_MISMATCH,
    INVALID_LINEAGE,
    INVALID_CAUSATION_ID,
    INVALID_TIMESTAMP,
    INVALID_TRACEPARENT,
    INVALID_TRACESTATE,
    INVALID_AGGREGATE_VERSION,
    /**
     * A structurally valid message whose {@code event_id} was already receipted with a DIFFERENT
     * payload — refused by the database, counted here (Wave 2 gap S5), never a silent duplicate.
     */
    CONFLICTING_REPLAY
  }

  private final transient Reason reason;

  public RegistrationEventRejection(Reason reason, String message) {
    super(ErrorCategory.VALIDATION, "REGISTRATION_EVENT_" + reason.name(), message, Map.of("reason", reason.name()), null);
    this.reason = reason;
  }

  public Reason reason() {
    return reason;
  }

  public String label() {
    return reason.name().toLowerCase(java.util.Locale.ROOT);
  }
}
