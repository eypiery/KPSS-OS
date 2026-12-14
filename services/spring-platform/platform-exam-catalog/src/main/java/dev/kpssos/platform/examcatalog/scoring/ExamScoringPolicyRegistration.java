package dev.kpssos.platform.examcatalog.scoring;

import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import java.util.Objects;
import java.util.Optional;

/**
 * The idempotent registration of an {@link ExamScoringPolicy} (W9-K; D-W9-1). An operator step, off by default (the
 * app runner exists only behind {@code kpss.platform.examcatalog.scoring-policy-registration.enabled=true}).
 *
 * <ul>
 *   <li>the policy's exam version is not published → {@link ExamScoringPolicyRegistrationException} {@code
 *       EXAM_VERSION_ABSENT}; nothing is written;
 *   <li>no policy for the version yet → one row is inserted ({@link Outcome#REGISTERED});
 *   <li>the identical policy is already registered → nothing is written ({@link Outcome#ALREADY_REGISTERED});
 *   <li>a different policy is registered for the version → {@code CONFLICTING_POLICY}; the immutable row is never
 *       replaced.
 * </ul>
 *
 * <p>Concurrent registrations are safe: the insert is {@code ON CONFLICT (exam_version_id) DO NOTHING} and the loser
 * re-reads and compares.
 */
public final class ExamScoringPolicyRegistration {

  /** What a successful registration did. */
  public enum Outcome {
    REGISTERED,
    ALREADY_REGISTERED
  }

  private final ExamCatalogRepository catalog;
  private final ExamScoringPolicyRepository policies;

  public ExamScoringPolicyRegistration(ExamCatalogRepository catalog, ExamScoringPolicyRepository policies) {
    this.catalog = Objects.requireNonNull(catalog, "catalog");
    this.policies = Objects.requireNonNull(policies, "policies");
  }

  public Outcome register(ExamScoringPolicy policy) {
    Objects.requireNonNull(policy, "policy");
    if (catalog.findVersionById(policy.examVersionId()).isEmpty()) {
      throw new ExamScoringPolicyRegistrationException(
          ExamScoringPolicyRegistrationException.Reason.EXAM_VERSION_ABSENT,
          "the exam version of the scoring policy is not published; publish it before registering its policy");
    }
    if (policies.insertIfAbsent(policy)) {
      return Outcome.REGISTERED;
    }
    Optional<ExamScoringPolicy> existing = policies.findByExamVersionId(policy.examVersionId());
    if (existing.isPresent() && existing.get().equals(policy)) {
      return Outcome.ALREADY_REGISTERED;
    }
    throw new ExamScoringPolicyRegistrationException(
        ExamScoringPolicyRegistrationException.Reason.CONFLICTING_POLICY,
        "a different scoring policy is already registered for this exam version (policies are immutable)");
  }
}
