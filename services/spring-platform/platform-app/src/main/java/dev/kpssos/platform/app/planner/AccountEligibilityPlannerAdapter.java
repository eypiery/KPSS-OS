package dev.kpssos.platform.app.planner;

import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerEligibilityPort;
import java.util.Objects;
import java.util.UUID;

/**
 * The composition-root {@link PlannerEligibilityPort} (WAVE8_EXECUTION_BRIEF §2 T3, D-W8-11) over the Account Lifecycle
 * {@link MaterializationEligibilityQuery}, which deliberately gives ONE code for every refusal:
 *
 * <ul>
 *   <li>a response affirming this learner -> {@link PlannerEligibility#ELIGIBLE};
 *   <li>{@code MATERIALIZATION_NOT_ELIGIBLE} -> {@link PlannerEligibility#INELIGIBLE} (pending deletion and terminated
 *       alike; never imported);
 *   <li>{@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} -> {@link PlannerEligibility#NOT_ESTABLISHED} (parked);
 *   <li>any other exception propagates (fail closed); an answer that does not affirm this learner is an {@link
 *       IllegalStateException}.
 * </ul>
 *
 * Spring-free: W8-K's parity CLI may build it by constructor.
 */
public final class AccountEligibilityPlannerAdapter implements PlannerEligibilityPort {

  private final MaterializationEligibilityQuery query;

  public AccountEligibilityPlannerAdapter(MaterializationEligibilityQuery query) {
    this.query = Objects.requireNonNull(query, "query");
  }

  @Override
  public PlannerEligibility eligibilityOf(UUID userId) {
    Objects.requireNonNull(userId, "userId");
    GetMaterializationEligibilityResponse response;
    try {
      response = query.execute(userId);
    } catch (PlatformException failure) {
      if (MaterializationEligibilityQuery.MATERIALIZATION_NOT_ELIGIBLE.equals(failure.code())) {
        return PlannerEligibility.INELIGIBLE;
      }
      if (MaterializationEligibilityQuery.MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED.equals(failure.code())) {
        return PlannerEligibility.NOT_ESTABLISHED;
      }
      throw failure;
    }
    if (response == null || !userId.toString().equals(response.getUserId()) || !response.getEligible()) {
      throw new IllegalStateException("the materialization eligibility answer does not affirm this learner");
    }
    return PlannerEligibility.ELIGIBLE;
  }
}
