package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.UUID;

/**
 * The one authorization rule for staff / admin Account Lifecycle commands: the actor must be a verified
 * {@link UserPrincipal} whose {@code sub} the {@link AccountStaffAuthority} resolves {@link StaffAuthorityDecision#AUTHORIZED},
 * and it must not target its own account (no self-service escalation through a staff command). Workloads, the system
 * principal, non-staff users and an indeterminate lookup are all refused BEFORE the target is read. With
 * {@link AllowlistAccountStaffAuthority}, a staff member whose OWN account is not {@code active} (or has no standing row) or
 * is under {@code global_lock} is not authorized either (W2-OWN-2); the database re-checks the same rule ({@code AS009}).
 */
public final class StaffPrincipals {

  private StaffPrincipals() {}

  /** @return the acting staff member's {@code sub} */
  public static UUID requireStaffActingOnAnother(AccountStaffAuthority authority, Principal actor, UUID target) {
    if (!(actor instanceof UserPrincipal user) || target == null || target.equals(user.userId())) {
      throw new ForbiddenException("Access denied");
    }
    StaffAuthorityDecision decision;
    try {
      decision = authority.resolve(user.userId());
    } catch (RuntimeException lookupFailure) {
      decision = StaffAuthorityDecision.INDETERMINATE;
    }
    if (decision != StaffAuthorityDecision.AUTHORIZED) {
      throw new ForbiddenException("Access denied");
    }
    return user.userId();
  }
}
