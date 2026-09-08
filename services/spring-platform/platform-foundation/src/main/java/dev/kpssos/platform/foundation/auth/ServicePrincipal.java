package dev.kpssos.platform.foundation.auth;

/**
 * An authenticated internal workload (M9.5 Stage 1). {@code callerId} is the verified,
 * registry-bound caller identity — NOT a credential. A service must never execute an
 * action claiming {@code userId == callerId} (§SEC10).
 */
public record ServicePrincipal(String callerId) implements Principal {

  public ServicePrincipal {
    if (callerId == null || callerId.isBlank()) {
      throw new IllegalArgumentException("ServicePrincipal requires a verified caller id");
    }
  }

  @Override
  public Kind kind() {
    return Kind.SERVICE;
  }

  @Override
  public String reference() {
    return "service:" + callerId;
  }
}
