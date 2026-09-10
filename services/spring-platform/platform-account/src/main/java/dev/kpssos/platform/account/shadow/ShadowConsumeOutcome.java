package dev.kpssos.platform.account.shadow;

/**
 * The outcome of one {@code account_lifecycle.consume_account_registration(...)} call.
 *
 * <ul>
 *   <li>{@link #BOOTSTRAP_CREATED} — no standing existed; {@code active@0} + its one immutable
 *       initial transition were created (via the accepted W2-B primitive) and the receipt written.
 *   <li>{@link #BOOTSTRAP_EXISTING} — a standing already existed (any of active / suspended /
 *       pending_deletion / terminated); it was PRESERVED unchanged and the receipt written.
 *   <li>{@link #DUPLICATE} — this consumer already receipted this {@code event_id} (transport
 *       idempotency), or a concurrent consumption of the same {@code event_id} won; no effect.
 * </ul>
 */
public enum ShadowConsumeOutcome {
  BOOTSTRAP_CREATED("bootstrap_created"),
  BOOTSTRAP_EXISTING("bootstrap_existing"),
  DUPLICATE("duplicate");

  private final String wire;

  ShadowConsumeOutcome(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public boolean isDuplicate() {
    return this == DUPLICATE;
  }

  public static ShadowConsumeOutcome fromWire(String value) {
    for (ShadowConsumeOutcome outcome : values()) {
      if (outcome.wire.equals(value)) {
        return outcome;
      }
    }
    throw new IllegalArgumentException("unknown consume outcome");
  }
}
