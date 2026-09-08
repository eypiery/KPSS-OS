package dev.kpssos.platform.foundation.auth;

/**
 * An internal deterministic mechanism (scheduler occurrence, platform maintenance). Not
 * reachable from an inbound HTTP request in the skeleton — the relay / worker conventions
 * use it for their own operations.
 */
public final class SystemPrincipal implements Principal {

  public static final SystemPrincipal INSTANCE = new SystemPrincipal();

  private SystemPrincipal() {}

  @Override
  public Kind kind() {
    return Kind.SYSTEM;
  }

  @Override
  public String reference() {
    return "system";
  }
}
