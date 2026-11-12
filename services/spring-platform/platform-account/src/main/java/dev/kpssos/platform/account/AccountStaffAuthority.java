package dev.kpssos.platform.account;

import java.util.UUID;

/**
 * Resolves whether the verified {@code sub} of an acting end user holds the Account Lifecycle staff / admin capability
 * (capability-scoped privileged access; no god PlatformAdmin). Implementations MAY throw on a store failure; callers treat
 * any failure as {@link StaffAuthorityDecision#INDETERMINATE}, which denies.
 *
 * <p>The database re-checks the same fact inside every staff primitive (V014 {@code active_staff_principal}), so this port
 * only lets a service refuse BEFORE anything about the target account is read.
 */
public interface AccountStaffAuthority {

  StaffAuthorityDecision resolve(UUID actorUserId);
}
