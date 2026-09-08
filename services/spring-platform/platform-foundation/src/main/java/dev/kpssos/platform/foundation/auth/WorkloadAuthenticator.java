package dev.kpssos.platform.foundation.auth;

import dev.kpssos.platform.foundation.error.ForbiddenException;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Optional;

/**
 * M9.5 Stage-1 workload authentication — an independent Spring/JVM equivalent of the Node
 * {@code service-auth.ts} seam, against the same contract:
 *
 * <ul>
 *   <li>authenticate an explicit {@code x-service-caller} with the pair credential in
 *       {@code x-service-auth};
 *   <li>constant-time credential comparison; an unknown caller is compared against a
 *       fixed dummy value then rejected — the error text never distinguishes "unknown
 *       caller" from "wrong credential" and never contains a credential;
 *   <li>strict Stage 1 NEVER falls back to {@code Authorization: Bearer} — that path
 *       exists only in Stage-0 compatibility;
 *   <li>strict registry configured =&gt; the legacy universal secret is disabled.
 * </ul>
 *
 * <p>No Stage 2 (mTLS / signed tokens), Stage 3 (delegated user) or Stage 4 (legacy path
 * removal) work is done here.
 */
public class WorkloadAuthenticator {

  static final String SERVICE_AUTH_HEADER = "x-service-auth";
  static final String SERVICE_CALLER_HEADER = "x-service-caller";
  private static final String UNKNOWN_CALLER_DUMMY = "kpss-stage1-unknown-caller-comparison";

  private final ServiceAuthPolicy policy;

  public WorkloadAuthenticator(ServiceAuthPolicy policy) {
    this.policy = policy;
  }

  public ServiceAuthPolicy policy() {
    return policy;
  }

  /** Attempt authentication. Empty when the credentials are absent / invalid — never throws. */
  public Optional<ServicePrincipal> authenticate(HttpServletRequest request) {
    return switch (policy) {
      case ServiceAuthPolicy.Stage1 stage1 -> authenticateStage1(request, stage1);
      case ServiceAuthPolicy.Stage0Legacy legacy -> authenticateStage0(request, legacy);
      case ServiceAuthPolicy.Unavailable ignored -> Optional.empty();
    };
  }

  /** Fail-closed guard for an internal endpoint. */
  public ServicePrincipal require(HttpServletRequest request) {
    if (policy instanceof ServiceAuthPolicy.Unavailable) {
      throw new ForbiddenException("Internal endpoint is not configured for service authentication.");
    }
    return authenticate(request)
        .orElseThrow(() -> new ForbiddenException("Invalid service authentication credential."));
  }

  private Optional<ServicePrincipal> authenticateStage1(
      HttpServletRequest request, ServiceAuthPolicy.Stage1 stage1) {
    String callerId = header(request, SERVICE_CALLER_HEADER);
    String providedCredential = header(request, SERVICE_AUTH_HEADER);
    if (callerId == null
        || !ServiceCredentialRegistry.isValidCallerId(callerId)
        || providedCredential == null) {
      return Optional.empty();
    }
    String expected = stage1.registry().expectedCredential(callerId);
    boolean matches = constantTimeEquals(providedCredential, expected != null ? expected : UNKNOWN_CALLER_DUMMY);
    if (expected == null || !matches) {
      return Optional.empty();
    }
    return Optional.of(new ServicePrincipal(callerId));
  }

  private Optional<ServicePrincipal> authenticateStage0(
      HttpServletRequest request, ServiceAuthPolicy.Stage0Legacy legacy) {
    String provided = header(request, SERVICE_AUTH_HEADER);
    if (provided == null) {
      String authorization = header(request, "authorization");
      if (authorization != null && authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
        provided = authorization.substring(7).trim();
      }
    }
    if (provided == null || provided.isBlank() || !constantTimeEquals(provided, legacy.legacySecret())) {
      return Optional.empty();
    }
    return Optional.of(new ServicePrincipal("stage0-legacy"));
  }

  private static String header(HttpServletRequest request, String name) {
    String value = request.getHeader(name);
    return value == null || value.isEmpty() ? null : value;
  }

  /** SHA-256 digest + {@link MessageDigest#isEqual} — constant-time for equal-length digests. */
  static boolean constantTimeEquals(String provided, String expected) {
    if (provided == null || expected == null) {
      return false;
    }
    try {
      MessageDigest sha = MessageDigest.getInstance("SHA-256");
      byte[] a = sha.digest(provided.getBytes(StandardCharsets.UTF_8));
      MessageDigest sha2 = MessageDigest.getInstance("SHA-256");
      byte[] b = sha2.digest(expected.getBytes(StandardCharsets.UTF_8));
      return MessageDigest.isEqual(a, b);
    } catch (NoSuchAlgorithmException impossible) {
      throw new IllegalStateException("SHA-256 unavailable", impossible);
    }
  }
}
