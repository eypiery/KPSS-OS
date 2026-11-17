package dev.kpssos.platform.app.knowledgeengine;

import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.util.Set;

/**
 * Endpoint-level caller authorization for {@code knowledgeEngine.getContentVersionDelivery} v1 (WAVE6_EXECUTION_BRIEF §2
 * T3, §4 W6-S) — a copy of the W4-C {@code MigratedBaselineCallerPolicy} pattern for a different caller. It is applied ON
 * TOP of the existing M9.5 Stage-1 workload authentication; it adds no auth protocol, no secret and no credential value.
 *
 * <p>Only the explicitly allowlisted content-api workload ({@value #CONTENT_API_CALLER_ID}, the materializer, T10) may
 * call it. Denied, with one indistinguishable {@code 403}:
 *
 * <ul>
 *   <li>no credential, an invalid credential and an ordinary end-user bearer (the workload guard refuses all three);
 *   <li>the Stage-0 legacy universal-secret principal ({@value #STAGE0_LEGACY_CALLER_ID}) — a universal secret may never
 *       reach this query (§SEC11), even if it were ever registered by name;
 *   <li>every other registered workload ({@code read-api}, {@code core}, …).
 * </ul>
 *
 * <p>The caller id is a NON-SECRET identity. The credential that proves it lives only in the deployment's Stage-1 registry
 * ({@code KPSS_PLATFORM_SERVICE_AUTH_CALLERS_JSON}; deployed registration is {@code W6-EXT-SERVICE-IDENTITY}); nothing
 * here, and nothing committed, holds one.
 */
final class ContentDeliveryCallerPolicy {

  /** The canonical Stage-1 caller identity of the content-api workload (T10). */
  static final String CONTENT_API_CALLER_ID = "content-api";

  /** The reserved caller id {@code WorkloadAuthenticator} assigns to the Stage-0 universal secret. */
  static final String STAGE0_LEGACY_CALLER_ID = "stage0-legacy";

  private static final Set<String> ALLOWED_CALLERS = Set.of(CONTENT_API_CALLER_ID);

  private final Authorization authorization;

  ContentDeliveryCallerPolicy(Authorization authorization) {
    this.authorization = authorization;
  }

  /** @throws ForbiddenException unless the verified caller is the allowlisted content-api workload */
  ServicePrincipal require() {
    ServicePrincipal caller = authorization.requireWorkload();
    if (STAGE0_LEGACY_CALLER_ID.equals(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    if (!ALLOWED_CALLERS.contains(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    return caller;
  }
}
