package dev.kpssos.platform.account.stage6;

import java.util.Set;
import java.util.UUID;

/**
 * Local/in-memory deterministic test double for {@link StaffCohortPort} (Stage-6 planning
 * report §6). NO persistent cohort table — membership is a fixed in-memory set supplied by the
 * test. Never a Spring bean, never reachable outside {@code src/test}.
 */
public final class InMemoryStaffCohortPort implements StaffCohortPort {

  private final Set<UUID> staff;
  private final Set<UUID> indeterminate;
  private volatile boolean simulateFailure;

  public InMemoryStaffCohortPort(Set<UUID> staff) {
    this(staff, Set.of());
  }

  public InMemoryStaffCohortPort(Set<UUID> staff, Set<UUID> indeterminate) {
    this.staff = Set.copyOf(staff);
    this.indeterminate = Set.copyOf(indeterminate);
  }

  public static InMemoryStaffCohortPort empty() {
    return new InMemoryStaffCohortPort(Set.of());
  }

  @Override
  public StaffMembershipDecision resolve(UUID userId) {
    if (simulateFailure) {
      throw new IllegalStateException("simulated staff cohort resolver failure");
    }
    if (userId == null) {
      return StaffMembershipDecision.INDETERMINATE;
    }
    if (indeterminate.contains(userId)) {
      return StaffMembershipDecision.INDETERMINATE;
    }
    return staff.contains(userId) ? StaffMembershipDecision.STAFF : StaffMembershipDecision.NON_STAFF;
  }

  /** Simulate an unavailable/broken cohort store — every subsequent {@link #resolve} throws. */
  public void simulateResolverFailure() {
    this.simulateFailure = true;
  }

  public void restore() {
    this.simulateFailure = false;
  }
}
