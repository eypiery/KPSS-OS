package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Account Lifecycle context is active but its datastore is not
 * reachable (§DP27). Liveness is unaffected — the process loop is still alive. The result
 * detail is a safe token; it never carries a URL, credential or schema-owner hint.
 */
public class AccountLifecycleReadinessCheck implements ReadinessCheck {

  private final AccountLifecyclePersistenceProbe probe;

  public AccountLifecycleReadinessCheck(AccountLifecyclePersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "account_lifecycle";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
