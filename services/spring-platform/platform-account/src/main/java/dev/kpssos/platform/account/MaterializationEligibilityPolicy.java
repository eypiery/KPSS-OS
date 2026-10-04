package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.EnumMap;
import java.util.Map;

/**
 * The ONE owner decision behind {@code account.getMaterializationEligibility} (W4-G): given a learner's authoritative
 * {@link AccountStandingState}, may that learner be materialized into a derived / read-model store?
 *
 * <p>The decision is the explicit table in {@link #STANDARD}, read top to bottom — nothing else decides it:
 *
 * <table>
 *   <caption>materialization classification</caption>
 *   <tr><th>standing</th><th>verdict</th><th>why</th></tr>
 *   <tr><td>{@code active}</td><td>ELIGIBLE</td><td>a normal account</td></tr>
 *   <tr><td>{@code suspended}</td><td>ELIGIBLE</td><td>a suspension restricts what the account may DO (access); the data
 *       is not deleted and the account can be reactivated, so its derived data must stay buildable (§M40.1 excludes only
 *       {@code pending_deletion} / {@code terminated})</td></tr>
 *   <tr><td>{@code pending_deletion}</td><td>NOT_ELIGIBLE</td><td>the deletion tombstone is set (§M40.1, invariant 15)</td></tr>
 *   <tr><td>{@code terminated}</td><td>NOT_ELIGIBLE</td><td>the deletion workflow is finalized (§M40.1)</td></tr>
 * </table>
 *
 * <p><b>Fail closed.</b> A standing the table does not name — a value added to the generated enum later, or a {@code null} —
 * is NOT eligible. There is no default-eligible branch, no ordinal comparison and no string heuristic (a name containing
 * "deletion" or starting with "pending" decides nothing): a new state must be classified here, explicitly, by the owner,
 * or it can never be materialized. {@code MaterializationEligibilityPolicyTest} asserts the table names every constant of
 * the generated enum, so adding a state without classifying it fails the build rather than silently falling through.
 *
 * <p>Pure: no I/O, no Spring, no clock. It carries no knowledge of callers, transports or Read API.
 */
public final class MaterializationEligibilityPolicy {

  /** The owner's verdict. Two values only — there is deliberately no "unknown" that a caller could treat as a yes. */
  public enum Verdict {
    ELIGIBLE,
    NOT_ELIGIBLE
  }

  /** The production classification: every {@link AccountStandingState} named, one verdict each. */
  private static final Map<AccountStandingState, Verdict> STANDARD =
      Map.of(
          AccountStandingState.Active, Verdict.ELIGIBLE,
          AccountStandingState.Suspended, Verdict.ELIGIBLE,
          AccountStandingState.PendingDeletion, Verdict.NOT_ELIGIBLE,
          AccountStandingState.Terminated, Verdict.NOT_ELIGIBLE);

  private final Map<AccountStandingState, Verdict> classification;

  /** The owner policy. */
  public static MaterializationEligibilityPolicy standard() {
    return new MaterializationEligibilityPolicy(STANDARD);
  }

  /**
   * A policy over a caller-supplied table. Package-private: it exists so a test can prove the fail-closed handling of a
   * standing the table does not classify (an enum constant cannot be added at test time). Production wiring uses
   * {@link #standard()} only.
   */
  MaterializationEligibilityPolicy(Map<AccountStandingState, Verdict> classification) {
    if (classification == null) throw new IllegalArgumentException("a classification table is required");
    this.classification = new EnumMap<>(AccountStandingState.class);
    this.classification.putAll(classification);
  }

  /** The verdict for {@code standing}; {@link Verdict#NOT_ELIGIBLE} for anything the table does not explicitly classify. */
  public Verdict classify(AccountStandingState standing) {
    if (standing == null) return Verdict.NOT_ELIGIBLE;
    Verdict verdict = classification.get(standing);
    return verdict == null ? Verdict.NOT_ELIGIBLE : verdict;
  }

  /** The standing values this policy explicitly classifies — what the "every state is classified" test compares to the enum. */
  public java.util.Set<AccountStandingState> classifiedStandings() {
    return java.util.Collections.unmodifiableSet(classification.keySet());
  }
}
