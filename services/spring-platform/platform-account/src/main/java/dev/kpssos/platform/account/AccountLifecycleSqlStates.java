package dev.kpssos.platform.account;

import java.sql.SQLException;

/**
 * The SQLSTATEs the Account Lifecycle {@code SECURITY DEFINER} primitives raise (V004 / V013 / V014 / V015). Adapters classify
 * failures by these codes only — never by an English message. Every refusal is fail-closed: nothing was written.
 */
public final class AccountLifecycleSqlStates {

  /** Stale expected version, or no such account. */
  public static final String STALE_VERSION = "AS001";
  /** Invalid input. */
  public static final String INVALID_INPUT = "AS002";
  /** The transition is not permitted by the W2-OWN-1 matrix (or the account is terminated). */
  public static final String NOT_PERMITTED = "AS003";
  /** The deletion grace window state does not permit the operation. */
  public static final String GRACE_WINDOW = "AS005";
  /** The account is under {@code global_lock}. */
  public static final String GLOBALLY_LOCKED = "AS006";
  /** The supplied deletion grace window is missing or outside 1..365 days (V015; under V014: no policy configured). */
  public static final String GRACE_POLICY_UNDEFINED = "AS007";
  /** The restriction is already in the requested state. */
  public static final String RESTRICTION_UNCHANGED = "AS008";
  /** The acting principal is not an authorized staff principal for the target. */
  public static final String NOT_STAFF = "AS009";

  private AccountLifecycleSqlStates() {}

  /** The first SQLSTATE in the failure chain, or {@code null}. */
  public static String of(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }
}
