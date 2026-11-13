package dev.kpssos.platform.questionbank.domain;

import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import java.util.List;
import java.util.Objects;

/**
 * The status machine of an AUTHORED question (W5-L) — the single Spring definition, pinned to the
 * golden {@code lifecycle.transitions} (the TypeScript {@code QUESTION_BANK_TRANSITIONS} is pinned to
 * the same golden):
 *
 * <ul>
 *   <li>create inserts {@link QuestionStatus#DRAFT};
 *   <li>revise: draft → draft (a further revision) and published → draft (a new draft cycle; the
 *       published versions stay immutable and live);
 *   <li>submit: draft → review (the KE lifecycle transition; there is no separate submit op, C6);
 *   <li>review: review → approved | draft | rejected (approve / rework / reject);
 *   <li>publish: approved → published.
 * </ul>
 *
 * {@code rejected}, {@code deprecated} and {@code archived} accept no authoring command.
 */
public final class QuestionLifecycle {

  /** One allowed edge. {@code outcome} is set only for the review edges. */
  public record Transition(AuthoringCommand command, QuestionStatus from, QuestionStatus to, ReviewOutcome outcome) {}

  /** Every allowed edge, in the golden order. */
  public static final List<Transition> TRANSITIONS =
      List.of(
          new Transition(AuthoringCommand.REVISE, QuestionStatus.DRAFT, QuestionStatus.DRAFT, null),
          new Transition(AuthoringCommand.REVISE, QuestionStatus.PUBLISHED, QuestionStatus.DRAFT, null),
          new Transition(AuthoringCommand.SUBMIT, QuestionStatus.DRAFT, QuestionStatus.REVIEW, null),
          new Transition(AuthoringCommand.REVIEW, QuestionStatus.REVIEW, QuestionStatus.APPROVED, ReviewOutcome.APPROVE),
          new Transition(AuthoringCommand.REVIEW, QuestionStatus.REVIEW, QuestionStatus.DRAFT, ReviewOutcome.REWORK),
          new Transition(AuthoringCommand.REVIEW, QuestionStatus.REVIEW, QuestionStatus.REJECTED, ReviewOutcome.REJECT),
          new Transition(AuthoringCommand.PUBLISH, QuestionStatus.APPROVED, QuestionStatus.PUBLISHED, null));

  /** The status a create inserts. */
  public static final QuestionStatus CREATE_STATUS = QuestionStatus.DRAFT;

  private QuestionLifecycle() {}

  /**
   * The target status of {@code command} from {@code from} ({@code outcome} only for a review).
   *
   * @throws QuestionBankCommandException ILLEGAL_TRANSITION when the status does not allow the command
   */
  public static QuestionStatus next(AuthoringCommand command, QuestionStatus from, ReviewOutcome outcome) {
    Objects.requireNonNull(command, "command");
    Objects.requireNonNull(from, "from");
    if (command == AuthoringCommand.CREATE) {
      throw new IllegalArgumentException("create has no source status");
    }
    if ((command == AuthoringCommand.REVIEW) != (outcome != null)) {
      throw new IllegalArgumentException("an outcome is required for (and only for) a review");
    }
    for (Transition t : TRANSITIONS) {
      if (t.command() == command && t.from() == from && t.outcome() == outcome) {
        return t.to();
      }
    }
    throw new QuestionBankCommandException(
        QuestionBankCommandFailureCode.ILLEGALTRANSITION, command.contractName() + " is not allowed from status " + from.wire());
  }
}
