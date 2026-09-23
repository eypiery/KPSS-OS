package dev.kpssos.platform.account;

/**
 * The two canonical wire states for {@link StaffAllowlistEntry} (local, empty-mechanism staff
 * allow-list — {@code account_lifecycle.staff_allowlist_entry}). Logical revocation only: there
 * is no third state and no physical delete path.
 */
public enum StaffAllowlistStanding {
  ACTIVE("active"),
  REVOKED("revoked");

  private final String wire;

  StaffAllowlistStanding(String wire) {
    this.wire = wire;
  }

  public String wireValue() {
    return wire;
  }

  public static StaffAllowlistStanding fromWire(String wire) {
    for (StaffAllowlistStanding value : values()) {
      if (value.wire.equals(wire)) {
        return value;
      }
    }
    throw new IllegalArgumentException("unknown staff allowlist standing wire value: " + wire);
  }
}
