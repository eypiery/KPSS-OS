package dev.kpssos.platform.app.account;

import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;

/**
 * Endpoint-level caller authorization for {@code account.getMaterializationEligibility} (W4-G). It is applied ON TOP of the
 * existing M9.5 Stage-1 workload authentication — it adds no auth protocol, no secret and no credential value.
 *
 * <p>"Any authenticated workload" is not enough: this query names a learner explicitly and answers whether that learner's
 * account is in a deletion state, so only the explicitly allowlisted Read API &amp; Operational Projections workload may
 * ask it. Denied, with one indistinguishable {@code 403}:
 *
 * <ul>
 *   <li>no credential, an invalid credential, and an ordinary end-user bearer (the workload guard refuses all three);
 *   <li>the Stage-0 legacy universal-secret principal ({@value #STAGE0_LEGACY_CALLER_ID}) — a universal secret may never
 *       reach this query (§SEC11), even if it were ever registered by name;
 *   <li>every other registered workload ({@code core}, {@code planner-api}, {@code ai-api}, {@code analytics-api}, …).
 * </ul>
 *
 * <p>The decision is taken on the AUTHENTICATED principal's caller id — the value the workload guard verified against the
 * pair credential — never on a raw {@code x-service-caller} header, which in Stage 0 is not verified at all.
 *
 * <p>The caller id is a NON-SECRET identity. The credential that proves it lives only in the deployment's Stage-1 registry
 * ({@code KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON}); nothing here, and nothing committed, holds one.
 *
 * <p>Deliberately a sibling of the Preparation adapter's policy rather than a shared type: the two endpoints answer
 * different questions about a learner, and a future change to one caller list must never silently change the other.
 */
final class MaterializationEligibilityCallerPolicy {

  /** The canonical Stage-1 caller identity of the Read API &amp; Operational Projections workload. */
  static final String READ_API_CALLER_ID = "read-api";

  /** The reserved caller id {@code WorkloadAuthenticator} assigns to the Stage-0 universal secret. */
  static final String STAGE0_LEGACY_CALLER_ID = "stage0-legacy";

  private static final Set<String> ALLOWED_CALLERS = Set.of(READ_API_CALLER_ID);

  /** The ONE denial message: it names no caller, no allowlist and no reason, and is the same for every refused caller. */
  private static final String DENIED = "Access denied";

  private final Authorization authorization;

  MaterializationEligibilityCallerPolicy(Authorization authorization) {
    this.authorization = authorization;
  }

  /**
   * @throws ForbiddenException — always with the same message — unless the verified caller is the allowlisted Read API
   *     workload. "No credential", "invalid credential", "end-user bearer" and "valid credential of the wrong workload"
   *     are therefore indistinguishable to the caller: a refused caller cannot tell whether its credential was accepted.
   */
  ServicePrincipal require() {
    ServicePrincipal caller;
    try {
      caller = authorization.requireWorkload();
    } catch (ForbiddenException notAWorkload) {
      throw new ForbiddenException(DENIED);
    }
    if (STAGE0_LEGACY_CALLER_ID.equals(caller.callerId())) {
      throw new ForbiddenException(DENIED);
    }
    if (!ALLOWED_CALLERS.contains(caller.callerId())) {
      throw new ForbiddenException(DENIED);
    }
    return caller;
  }
}
