package dev.kpssos.platform.examcatalog.scoring;

import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.examcatalog.ExamVersion;
import dev.kpssos.platform.examcatalog.ExamVersionSection;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Exam Catalog's public, in-process scoring-policy query (W9-K; WAVE9_EXECUTION_BRIEF §4 W9-K, T12 seam {@code
 * examcatalog.scoring.{ExamScoringPolicyQuery, ExamScoringPolicy}}). Read-only.
 *
 * <p>{@link #find} answers the registered policy of one published exam version together with the version's total
 * question count ({@code Σ section.questionCount}; 120 for KPSS v1), which bounds an attempt's size (D-W9-6).
 *
 * <ul>
 *   <li>no policy registered for the version (or an unknown version) → empty;
 *   <li>a policy whose exam version cannot be read → {@link IllegalStateException} (an integrity violation: the V022
 *       foreign key makes it impossible, so it fails closed instead of answering a partial result).
 * </ul>
 */
public final class ExamScoringPolicyQuery {

  /** The answer: the immutable policy and the version's total question count. */
  public record Result(ExamScoringPolicy policy, int totalQuestionCount) {

    public Result {
      Objects.requireNonNull(policy, "policy");
      if (totalQuestionCount < 1) {
        throw new IllegalArgumentException("totalQuestionCount must be >= 1");
      }
    }
  }

  private final ExamScoringPolicyRepository policies;
  private final ExamCatalogRepository catalog;

  public ExamScoringPolicyQuery(ExamScoringPolicyRepository policies, ExamCatalogRepository catalog) {
    this.policies = Objects.requireNonNull(policies, "policies");
    this.catalog = Objects.requireNonNull(catalog, "catalog");
  }

  /** @return the policy of {@code examVersionId} and its total question count, or empty if no policy is registered. */
  public Optional<Result> find(UUID examVersionId) {
    Objects.requireNonNull(examVersionId, "examVersionId");
    Optional<ExamScoringPolicy> policy = policies.findByExamVersionId(examVersionId);
    if (policy.isEmpty()) {
      return Optional.empty();
    }
    ExamVersion version =
        catalog
            .findVersionById(examVersionId)
            .orElseThrow(() -> new IllegalStateException("a scoring policy exists for an exam version that cannot be read"));
    int total = 0;
    for (ExamVersionSection section : version.sections()) {
      total = Math.addExact(total, section.questionCount());
    }
    return Optional.of(new Result(policy.get(), total));
  }
}
