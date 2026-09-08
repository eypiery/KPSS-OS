package dev.kpssos.platform.foundation.auth;

import java.util.Optional;

/**
 * Thread-bound access to the current {@link Principal}, populated by
 * {@link AuthenticationFilter}. Absent means the request presented no (valid) credential —
 * the deny-by-default authorization primitives turn that into a 401/403.
 */
public final class PrincipalHolder {

  private static final ThreadLocal<Principal> CURRENT = new ThreadLocal<>();

  private PrincipalHolder() {}

  static void set(Principal principal) {
    CURRENT.set(principal);
  }

  static void clear() {
    CURRENT.remove();
  }

  public static Optional<Principal> current() {
    return Optional.ofNullable(CURRENT.get());
  }
}
