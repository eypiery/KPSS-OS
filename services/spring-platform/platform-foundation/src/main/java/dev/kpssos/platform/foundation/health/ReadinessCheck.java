package dev.kpssos.platform.foundation.health;

/**
 * A single readiness dependency (§DP27). Readiness fails if a foundation prerequisite
 * needed to serve requests is not usable — DB connectivity, migration state, required auth
 * configuration. A check result NEVER leaks a DB URL, a credential, JWKS internals or a
 * stack trace.
 */
public interface ReadinessCheck {

  String name();

  Result check();

  record Result(boolean healthy, String detail) {
    public static Result up() {
      return new Result(true, "ok");
    }

    public static Result up(String detail) {
      return new Result(true, detail);
    }

    public static Result down(String detail) {
      return new Result(false, detail);
    }
  }
}
