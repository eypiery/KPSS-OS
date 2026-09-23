package dev.kpssos.platform.account.stage6;

import dev.kpssos.platform.account.StaffAllowlistEntry;
import dev.kpssos.platform.account.StaffAllowlistRepository;
import dev.kpssos.platform.account.StaffAllowlistStanding;
import java.util.Optional;
import java.util.UUID;

/**
 * The real, database-backed implementation of {@link StaffCohortPort} (local, empty-mechanism —
 * remediated {@code STAGE6_STAFF_IDENTITY_MECHANISM_LOCAL_IMPLEMENTATION_PREPARATION.md}),
 * reading through {@link StaffAllowlistRepository} — the Account-Lifecycle-owned reusable
 * capability. Placed in this package (not the root {@code account} package) because it
 * implements this package's own provider-neutral port, exactly as {@link
 * Stage6AccountCommandService} is this package's own consumer of the reusable {@code
 * AccountStandingRepository}.
 *
 * <p>Composition-absent: never a Spring bean, never wired into {@code platform-app} or into
 * {@link Stage6AccountCommandService}'s production composition this round (see {@code
 * StaffAllowlistNoProductionActivationTest} / {@code Stage6NoProductionActivationTest}).
 *
 * <p>Reads only the canonical {@code user_id} column — the same canonical {@code sub} UUID
 * {@link dev.kpssos.platform.foundation.auth.JwksUserVerifier} already verifies. No provider-specific
 * identity authority, no email, no role claim, no {@code app_metadata}.
 */
public final class PostgresStaffCohortPort implements StaffCohortPort {

  private final StaffAllowlistRepository repository;

  public PostgresStaffCohortPort(StaffAllowlistRepository repository) {
    this.repository = repository;
  }

  /**
   * {@inheritDoc}
   *
   * <p>{@code null} — the port-level stand-in for "no valid server-verified identity reached
   * this port" — resolves {@link StaffMembershipDecision#INDETERMINATE} without touching the
   * database, matching {@link InMemoryStaffCohortPort}'s own contract. Any repository failure
   * (connection outage, timeout) propagates as a {@link RuntimeException}, which {@link
   * Stage6AccountCommandService}'s existing catch-all already treats as {@code INDETERMINATE} —
   * this adapter does not need its own duplicate catch, matching the port's own documented
   * "an implementation MAY throw on failure instead of resolving INDETERMINATE itself."
   */
  @Override
  public StaffMembershipDecision resolve(UUID userId) {
    if (userId == null) {
      return StaffMembershipDecision.INDETERMINATE;
    }

    Optional<StaffAllowlistEntry> entry = repository.findByUserId(userId);
    if (entry.isEmpty()) {
      return StaffMembershipDecision.NON_STAFF;
    }

    StaffAllowlistStanding standing = entry.get().standing();
    return switch (standing) {
      case ACTIVE -> StaffMembershipDecision.STAFF;
      case REVOKED -> StaffMembershipDecision.NON_STAFF;
    };
  }
}
