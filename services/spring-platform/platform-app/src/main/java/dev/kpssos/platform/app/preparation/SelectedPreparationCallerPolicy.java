package dev.kpssos.platform.app.preparation;

import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;

/**
 * Endpoint-level caller authorization for {@code preparation.getSelectedPreparation} (Wave 3 gap S3), applied ON TOP of
 * the existing M9.5 Stage-1 workload authentication, exactly like {@link MigratedBaselineCallerPolicy}.
 *
 * <p>Only the BFF workload ({@value #BFF_CALLER_ID} — the Next.js Core / BFF deployable's canonical Stage-1 caller id)
 * may call it, and only on behalf of a delegated, independently verified end user (see
 * {@link SelectedPreparationController}). Denied with one indistinguishable {@code 403}: no / invalid workload
 * credential, an end-user bearer without a workload, the Stage-0 universal secret, and every other registered workload
 * — in particular {@code read-api}, whose migrated-baseline route answers for an explicitly named learner and must
 * never be able to read a user's selection.
 */
final class SelectedPreparationCallerPolicy {

  /** The canonical Stage-1 caller identity of the Core / BFF workload. */
  static final String BFF_CALLER_ID = "core";

  private static final Set<String> ALLOWED_CALLERS = Set.of(BFF_CALLER_ID);

  private final Authorization authorization;

  SelectedPreparationCallerPolicy(Authorization authorization) {
    this.authorization = authorization;
  }

  ServicePrincipal require() {
    ServicePrincipal caller = authorization.requireWorkload();
    if (MigratedBaselineCallerPolicy.STAGE0_LEGACY_CALLER_ID.equals(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    if (!ALLOWED_CALLERS.contains(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    return caller;
  }
}
