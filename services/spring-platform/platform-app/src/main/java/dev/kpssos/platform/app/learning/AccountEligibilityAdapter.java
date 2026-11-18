package dev.kpssos.platform.app.learning;

import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.LearnerEligibilityPort;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link LearnerEligibilityPort} (WAVE7_EXECUTION_BRIEF §1 C23, §2 T3) over the Account Lifecycle
 * {@link MaterializationEligibilityQuery}, which deliberately gives ONE code for every refusal:
 *
 * <ul>
 *   <li>a response for this learner -> {@link LearnerEligibility#ELIGIBLE};
 *   <li>{@code MATERIALIZATION_NOT_ELIGIBLE} -> {@link LearnerEligibility#INELIGIBLE} (pending deletion and terminated
 *       alike; no finer split is attempted);
 *   <li>{@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} -> {@link LearnerEligibility#NOT_ESTABLISHED} (parked);
 *   <li>any other exception propagates (fail closed).
 * </ul>
 *
 * Spring-free: W7-K's parity CLI may build it by constructor.
 */
public final class AccountEligibilityAdapter implements LearnerEligibilityPort {

  private final MaterializationEligibilityQuery query;

  public AccountEligibilityAdapter(MaterializationEligibilityQuery query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public LearnerEligibility eligibilityOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    GetMaterializationEligibilityResponse response;
    try {
      response = query.execute(userId);
    } catch (PlatformException failure) {
      if (MaterializationEligibilityQuery.MATERIALIZATION_NOT_ELIGIBLE.equals(failure.code())) {
        return LearnerEligibility.INELIGIBLE;
      }
      if (MaterializationEligibilityQuery.MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED.equals(failure.code())) {
        return LearnerEligibility.NOT_ESTABLISHED;
      }
      throw failure;
    }
    if (response == null || !userId.toString().equals(response.getUserId()) || !response.getEligible()) {
      throw new IllegalStateException("the materialization eligibility answer does not affirm this learner");
    }
    return LearnerEligibility.ELIGIBLE;
  }
}
