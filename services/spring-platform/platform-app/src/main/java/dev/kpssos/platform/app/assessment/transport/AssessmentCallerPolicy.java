package dev.kpssos.platform.app.assessment.transport;

import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Objects;
import java.util.Set;

/**
 * T9 caller policy for the W9-P Assessment transport routes (WAVE9_EXECUTION_BRIEF §2 T9, §4 W9-P; mirrors {@code
 * SelectedPreparationCallerPolicy} / {@code SelectedPreparationController}).
 *
 * <p>Both conditions MUST hold, in this exact order:
 *
 * <ol>
 *   <li>The Stage-1 workload caller is the allowlisted Core / BFF workload ({@value #BFF_CALLER_ID}); anything else —
 *       including no credential, invalid credential, end-user bearer without workload, {@value #STAGE0_LEGACY_CALLER_ID},
 *       or any other registered workload ({@code read-api}, {@code content-api}, …) — is refused with an
 *       indistinguishable {@code 403 FORBIDDEN} before any JWT or input is examined.
 *   <li>The request carries the delegated end user's own Supabase JWT ({@code Authorization: Bearer <jwt>}), verified
 *       directly against the JWKS ({@link JwksUserVerifier}). Missing or invalid → {@code 401 UNAUTHORIZED}.
 * </ol>
 *
 * <p>The subject of every Assessment attempt/result call is ONLY the verified token's {@code sub}.
 */
public final class AssessmentCallerPolicy {

  /** The canonical Stage-1 caller identity of the Core / BFF workload (T9). */
  public static final String BFF_CALLER_ID = "core";

  /** The reserved caller id {@code WorkloadAuthenticator} assigns to the Stage-0 universal secret. */
  public static final String STAGE0_LEGACY_CALLER_ID = "stage0-legacy";

  private static final Set<String> ALLOWED_CALLERS = Set.of(BFF_CALLER_ID);

  private final Authorization authorization;
  private final JwksUserVerifier userVerifier;

  public AssessmentCallerPolicy(Authorization authorization, JwksUserVerifier userVerifier) {
    this.authorization = Objects.requireNonNull(authorization, "authorization");
    this.userVerifier = Objects.requireNonNull(userVerifier, "userVerifier");
  }

  /** Authorizes the {@code core} BFF workload (403) and then verifies the delegated user JWT (401). */
  public UserPrincipal requireBffWithDelegatedUser(HttpServletRequest request) {
    Objects.requireNonNull(request, "request");
    requireWorkload();
    return delegatedUser(request);
  }

  private ServicePrincipal requireWorkload() {
    ServicePrincipal caller = authorization.requireWorkload();
    if (STAGE0_LEGACY_CALLER_ID.equals(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    if (!ALLOWED_CALLERS.contains(caller.callerId())) {
      throw new ForbiddenException("Access denied");
    }
    return caller;
  }

  private UserPrincipal delegatedUser(HttpServletRequest request) {
    String authorizationHeader = request.getHeader("authorization");
    if (authorizationHeader == null || !authorizationHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
      throw new UnauthenticatedException("a delegated end-user token is required");
    }
    return userVerifier.verify(authorizationHeader.substring(7).trim());
  }
}
