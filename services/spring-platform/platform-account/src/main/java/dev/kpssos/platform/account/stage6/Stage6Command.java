package dev.kpssos.platform.account.stage6;

/**
 * The closed vocabulary of Account Lifecycle commands the Stage-6 planning report's Command
 * Authorization Matrix (§8) considered. Deliberately lists ALL FOUR known commands — including
 * the two Stage-6 refuses — rather than omitting the refused ones, so the refusal is something
 * an audit can assert against at runtime ({@link Stage6AccountCommandService#execute}), not
 * merely an absence of a method.
 *
 * <p>MIGRATION_ROADMAP.md §M12.4 Stage 6's Validation column names exactly two commands —
 * {@code "admin suspend/reactivate flows"}. {@link #REQUEST_ACCOUNT_DELETION} is DEFERRED
 * (§M12.1: "the deletion *workflow* is M40" — a separate, later capability); {@link
 * #TERMINATE_ACCOUNT} is FORBIDDEN (it appears only as a target *state*, {@code terminated},
 * never as a canonical command anywhere in §M12). Only {@link Stage6AccountCommandService}'s
 * public {@code suspendAccount}/{@code reactivateAccount} methods are reachable from outside
 * this package; the other two constants exist so a test can prove their refusal directly.
 */
public enum Stage6Command {
  SUSPEND("suspend"),
  REACTIVATE("reactivate"),
  REQUEST_ACCOUNT_DELETION("request_account_deletion"),
  TERMINATE_ACCOUNT("terminate_account");

  private final String wire;

  Stage6Command(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }
}
