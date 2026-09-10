package dev.kpssos.platform.account.init;

/**
 * The minimum baseline-eligibility classification an authorized identity enumeration must be
 * able to express (MIGRATION_ROADMAP §M12.2). It is NOT a second copy of the account-standing
 * state machine — it is exactly the distinction W2-C needs: identities that MAY become
 * baseline-active vs identities protected against resurrection.
 *
 * <ul>
 *   <li>{@link #BASELINE_ACTIVE} — a legitimate existing account where lifecycle policy
 *       permits a baseline; maps to canonical standing {@code active}.
 *   <li>{@link #PENDING_DELETION} — the source reports a deletion request is in flight;
 *       canonical standing {@code pending_deletion}. EXCLUDED from active bootstrap.
 *   <li>{@link #TERMINATED} — the source reports the account is tombstoned; canonical
 *       standing {@code terminated}. EXCLUDED from active bootstrap.
 * </ul>
 *
 * <p>No other provider state is invented. A wire value outside this set is a malformed source
 * record and fails closed ({@link EnumerationValidationException.Kind#CLASSIFICATION_INVALID}).
 */
public enum EnumeratedClassification {
  BASELINE_ACTIVE("active"),
  PENDING_DELETION("pending_deletion"),
  TERMINATED("terminated");

  private final String wireValue;

  EnumeratedClassification(String wireValue) {
    this.wireValue = wireValue;
  }

  public String wireValue() {
    return wireValue;
  }

  /** Only {@link #BASELINE_ACTIVE} identities are ever handed to {@code bootstrap_active_standing}. */
  public boolean eligibleForActiveBootstrap() {
    return this == BASELINE_ACTIVE;
  }

  /**
   * @throws EnumerationValidationException {@code CLASSIFICATION_INVALID} when {@code wire} is
   *     null / blank / not one of the three sanctioned literals (e.g. {@code "suspended"},
   *     {@code "banned"}, {@code "deleted"}).
   */
  public static EnumeratedClassification fromWire(String wire) {
    if (wire != null) {
      for (EnumeratedClassification value : values()) {
        if (value.wireValue.equals(wire)) {
          return value;
        }
      }
    }
    throw new EnumerationValidationException(
        EnumerationValidationException.Kind.CLASSIFICATION_INVALID,
        "the enumeration reported an unsupported identity classification");
  }
}
