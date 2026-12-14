package dev.kpssos.platform.app.assessment.backfill;

import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.assessment.backfill.BackfillEligibility;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link BackfillEligibility} over Account Lifecycle's {@link MaterializationEligibilityQuery}
 * (WAVE9_EXECUTION_BRIEF §2 T8 / T12, §M40; the W7-H {@code AccountEligibilityAdapter} form):
 *
 * <ul>
 *   <li>a response affirming this user → {@link Answer#ELIGIBLE};
 *   <li>{@code MATERIALIZATION_NOT_ELIGIBLE} → {@link Answer#INELIGIBLE};
 *   <li>{@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} → {@link Answer#NOT_ESTABLISHED};
 *   <li>any other exception, or a response that does not affirm this user, fails closed.
 * </ul>
 */
public final class AssessmentEligibilityAdapter implements BackfillEligibility {

  private final MaterializationEligibilityQuery query;

  public AssessmentEligibilityAdapter(MaterializationEligibilityQuery query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public Answer eligibilityOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    GetMaterializationEligibilityResponse response;
    try {
      response = query.execute(userId);
    } catch (PlatformException failure) {
      if (MaterializationEligibilityQuery.MATERIALIZATION_NOT_ELIGIBLE.equals(failure.code())) {
        return Answer.INELIGIBLE;
      }
      if (MaterializationEligibilityQuery.MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED.equals(failure.code())) {
        return Answer.NOT_ESTABLISHED;
      }
      throw failure;
    }
    if (response == null || !userId.toString().equals(response.getUserId()) || !response.getEligible()) {
      throw new IllegalStateException("the materialization eligibility answer does not affirm this user");
    }
    return Answer.ELIGIBLE;
  }
}
