package dev.kpssos.platform.foundation.authz;

import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import java.util.UUID;

/**
 * The narrow resource-owner primitive (§SEC16 IDOR/BOLA): a resource owned by
 * {@code ownerUserId} is accessible to a {@link UserPrincipal} iff its verified {@code sub}
 * equals {@code ownerUserId}. Everything else — including a {@code ServicePrincipal} — is
 * denied by this policy (a workload that legitimately acts for a user does so through a
 * separately authenticated internal path, not by matching this policy).
 *
 * <p>Deterministic and side-effect-free (§SEC14): the owner id is assembled before
 * evaluation, never trusted from a path/query/body value on its own.
 */
public record ResourceOwnerPolicy(UUID ownerUserId) {

  public ResourceOwnerPolicy {
    if (ownerUserId == null) {
      throw new IllegalArgumentException("ResourceOwnerPolicy requires a non-null owner id");
    }
  }

  public static ResourceOwnerPolicy ownedBy(UUID ownerUserId) {
    return new ResourceOwnerPolicy(ownerUserId);
  }

  public boolean isSatisfiedBy(Principal principal) {
    return principal instanceof UserPrincipal user && ownerUserId.equals(user.userId());
  }
}
