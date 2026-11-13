package dev.kpssos.platform.questionbank.domain;

import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The four-eyes rules of Question Bank authoring (Content Spec §17.3, as the KE review service).
 *
 * <ul>
 *   <li>at REVIEW: the reviewer is not the reviewed revision's author ({@code created_by}). V017 also
 *       refuses it in the database ({@code chk_question_review_four_eyes} through the composite FK);
 *   <li>at PUBLISH (window decision W2-9 — an APPLICATION invariant, not a database constraint): the
 *       published revision carries an {@code approve} review by someone other than its author.
 * </ul>
 */
public final class FourEyes {

  /** One recorded review of a revision. */
  public record RecordedReview(UUID reviewerId, UUID revisionAuthorId, ReviewOutcome outcome) {}

  private FourEyes() {}

  /** @throws QuestionBankCommandException FOUR_EYES_VIOLATION when the reviewer authored the revision */
  public static void requireReviewerIsNotAuthor(UUID reviewerId, UUID revisionAuthorId) {
    Objects.requireNonNull(reviewerId, "reviewerId");
    Objects.requireNonNull(revisionAuthorId, "revisionAuthorId");
    if (reviewerId.equals(revisionAuthorId)) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.FOUREYESVIOLATION, "the reviewer authored the reviewed revision (four-eyes)");
    }
  }

  /**
   * Four-eyes-before-publish. Combined with the publish preconditions the application checks under
   * the question row lock — status {@code approved} and the published revision is the LATEST one —
   * an approve of THIS revision is sufficient: {@code approved} is reached only by an approve of the
   * then-latest revision, and no revision can be appended while approved (revise is allowed only from
   * draft / published), so no earlier cycle can lend its approval to a later revision.
   *
   * @param reviewsOfRevision every recorded review of the revision to publish (any order)
   * @throws QuestionBankCommandException REVIEW_APPROVAL_MISSING unless one of them is an approve by
   *     someone other than the revision's author
   */
  public static void requireApprovedBySomeoneElse(List<RecordedReview> reviewsOfRevision, UUID revisionAuthorId) {
    Objects.requireNonNull(revisionAuthorId, "revisionAuthorId");
    boolean approved =
        reviewsOfRevision != null
            && reviewsOfRevision.stream()
                .anyMatch(
                    r -> r.outcome() == ReviewOutcome.APPROVE
                        && r.revisionAuthorId().equals(revisionAuthorId)
                        && !r.reviewerId().equals(revisionAuthorId));
    if (!approved) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.REVIEWAPPROVALMISSING,
          "the revision has no approve review by someone other than its author: four-eyes-before-publish (W2-9)");
    }
  }
}
