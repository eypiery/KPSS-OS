package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.GetMaterializationEligibilityFailureCode;
import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * The owner-side {@code account.getMaterializationEligibility} query (W4-G;
 * {@code contracts/schema/queries/account.get-materialization-eligibility.v1.json}): "may this learner currently be
 * materialized into a derived / read-model store?" — the no-resurrection prerequisite (MIGRATION_ROADMAP §M40.1, §M32,
 * Risk R14, invariant 15) that a future backfill / snapshot attach / rebuild must pass before it writes anything.
 *
 * <p><b>Authority.</b> Account Lifecycle is the only authority. The answer is the learner's own persisted
 * {@link AccountStanding}, read through {@link AccountStandingRepository#findByUserId}, classified by the ONE explicit
 * {@link MaterializationEligibilityPolicy}. It is NEVER derived from another domain, a Read API / Progress / Preparation
 * fact, an event (none is produced yet), a local fence, Supabase Auth state, the absence of data, or a string heuristic.
 *
 * <p><b>Three outcomes, no fourth.</b>
 *
 * <ul>
 *   <li><b>eligible</b> — a standing exists and the policy classifies it {@code ELIGIBLE}: the minimal
 *       {@code {userId, eligible:true}} answer;
 *   <li><b>not eligible</b> — a standing exists and the policy refuses it (today {@code pending_deletion} / {@code
 *       terminated}): {@code MATERIALIZATION_NOT_ELIGIBLE}, CONFLICT. One code for every refusal, so the caller cannot
 *       learn WHICH deletion state the account is in;
 *   <li><b>not established</b> — the owner holds NO standing for this learner: {@code
 *       MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED}, NOT_FOUND. Absence is never "active": this query does not create a
 *       standing, does not consult any other source and does not repair.
 * </ul>
 *
 * <p><b>Stage reality.</b> Account Lifecycle is pre-cutover (§M12.4 Stage 7) and its existing-user initialization may not
 * have covered every learner, so "not established" is an expected, honest answer for a learner the owner has not yet
 * initialized. This query provides the correct seam; it does not claim complete coverage.
 *
 * <p>Pure domain logic over the repository port: no controller, route, caller identity or authentication lives here (the
 * platform-app transport adapter owns those and authorizes BEFORE this query is ever invoked). The response carries no
 * standing, no status version, no timestamp, no metadata, and no error message ever carries an id or database detail.
 */
public final class MaterializationEligibilityQuery {

  /** The contract's typed failure codes, as the stable {@code code} of the canonical error taxonomy. */
  public static final String MATERIALIZATION_NOT_ELIGIBLE =
      GetMaterializationEligibilityFailureCode.MATERIALIZATIONNOTELIGIBLE.wireValue();

  public static final String MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED =
      GetMaterializationEligibilityFailureCode.MATERIALIZATIONELIGIBILITYNOTESTABLISHED.wireValue();

  private final AccountStandingRepository repository;
  private final MaterializationEligibilityPolicy policy;

  public MaterializationEligibilityQuery(AccountStandingRepository repository, MaterializationEligibilityPolicy policy) {
    if (repository == null) throw new IllegalArgumentException("an AccountStandingRepository is required");
    if (policy == null) throw new IllegalArgumentException("a MaterializationEligibilityPolicy is required");
    this.repository = repository;
    this.policy = policy;
  }

  /**
   * @param userId the learner — accepted by the transport ONLY from an authenticated, allowlisted internal workload
   * @throws ValidationException if {@code userId} is absent
   * @throws PlatformException {@code CONFLICT / MATERIALIZATION_NOT_ELIGIBLE} when the policy refuses the persisted
   *     standing, or {@code NOT_FOUND / MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} when the owner holds none
   */
  public GetMaterializationEligibilityResponse execute(UUID userId) {
    if (userId == null) throw new ValidationException("userId is required");

    // ONE single-row read of the owner's own table; nothing is written, created or repaired.
    Optional<AccountStanding> standing = repository.findByUserId(userId);

    // No standing, or a row that is not this learner's (a port that answered for someone else): never believed.
    if (standing.isEmpty() || !userId.equals(standing.get().userId())) {
      throw new PlatformException(
          ErrorCategory.NOT_FOUND,
          MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED,
          "materialization eligibility is not established",
          Map.of(),
          null);
    }

    if (policy.classify(standing.get().standing()) != MaterializationEligibilityPolicy.Verdict.ELIGIBLE) {
      throw new PlatformException(
          ErrorCategory.CONFLICT, MATERIALIZATION_NOT_ELIGIBLE, "the account may not be materialized", Map.of(), null);
    }
    return toResponse(userId);
  }

  /**
   * The learner → the neutral contract's minimal wire shape: the learner echo and the single positive fact — nothing
   * else. A pure mapping (no transport, no authority).
   */
  public static GetMaterializationEligibilityResponse toResponse(UUID userId) {
    GetMaterializationEligibilityResponse response = new GetMaterializationEligibilityResponse();
    response.setUserId(userId.toString());
    response.setEligible(true);
    return response;
  }
}
