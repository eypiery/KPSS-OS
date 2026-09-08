package dev.kpssos.platform.foundation.authz;

import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.PrincipalHolder;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import java.util.UUID;
import org.springframework.stereotype.Component;

/**
 * Deny-by-default authorization primitives (§SEC14). Every method starts from Deny and
 * only an explicit, matching condition returns. This is NOT business RBAC — no KE roles,
 * no account-standing checks, no capability sets. A future bounded context builds its own
 * policy on top of these primitives; it owns its resource decisions (§SEC13).
 */
@Component
public class Authorization {

  /** Require any authenticated principal. */
  public Principal requireAuthenticated() {
    return PrincipalHolder.current()
        .orElseThrow(() -> new UnauthenticatedException("Authentication required for this operation"));
  }

  /** Require an authenticated end user, returning the verified {@link UserPrincipal}. */
  public UserPrincipal requireUser() {
    Principal principal = requireAuthenticated();
    if (principal instanceof UserPrincipal user) {
      return user;
    }
    throw new ForbiddenException("This operation requires an end-user principal");
  }

  /** Require an authenticated internal workload caller (M9.5 Stage 1). */
  public ServicePrincipal requireWorkload() {
    Principal principal =
        PrincipalHolder.current()
            .orElseThrow(() -> new ForbiddenException("This operation requires an authenticated workload caller"));
    if (principal instanceof ServicePrincipal service) {
      return service;
    }
    throw new ForbiddenException("This operation requires an authenticated workload caller");
  }

  /**
   * Require that the verified user owns the resource. {@code claimedOwnerUserId} is the
   * owner id assembled from the request (path / body) — it is compared to the verified
   * principal and never trusted on its own (§SEC16). Denial does not distinguish "unknown
   * resource" from "not yours".
   */
  public UserPrincipal requireResourceOwner(UUID claimedOwnerUserId) {
    UserPrincipal user = requireUser();
    if (claimedOwnerUserId == null || !claimedOwnerUserId.equals(user.userId())) {
      throw new ForbiddenException("Access denied");
    }
    return user;
  }

  /** Evaluate a {@link ResourceOwnerPolicy} against the current principal, deny otherwise. */
  public UserPrincipal requireResourceOwner(ResourceOwnerPolicy policy) {
    Principal principal = requireAuthenticated();
    if (policy.isSatisfiedBy(principal)) {
      return (UserPrincipal) principal;
    }
    throw new ForbiddenException("Access denied");
  }

  /** The generic terminal deny. */
  public void deny() {
    throw new ForbiddenException("Access denied");
  }
}
