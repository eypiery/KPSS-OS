package dev.kpssos.platform.assessment.application;

import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The Exam Catalog scoring policy of an ExamVersion (D-W9-1, T6). The composition root implements it over W9-K's {@code
 * ExamScoringPolicyQuery.find(examVersionId)} (T12); this module never names an Exam Catalog class. An attempt pins the
 * policy id and hash at start, and grading uses the pinned rule.
 */
public interface ScoringPolicyPort {

  /** The policy of {@code examVersionId}, or empty when none is registered. */
  Optional<ScoringPolicyPin> find(UUID examVersionId);

  /**
   * The rule an attempt is graded with: {@code net = correct - wrong / wrongAnswersPerDeduction} at scale {@code
   * netScale}, plus the ExamVersion's total question count (the attempt size bound, D-W9-6).
   */
  record ScoringPolicyPin(UUID policyId, String policyHash, int wrongAnswersPerDeduction, int netScale, int totalQuestionCount) {

    private static final Pattern SHA256_HEX = Pattern.compile("^[0-9a-f]{64}$");

    /** The only scale a policy may carry (the legacy {@code NUMERIC(5,2)} net). */
    public static final int NET_SCALE = 2;

    public ScoringPolicyPin {
      Objects.requireNonNull(policyId, "policyId");
      Objects.requireNonNull(policyHash, "policyHash");
      if (!SHA256_HEX.matcher(policyHash).matches()) throw new IllegalArgumentException("policyHash must be 64 lowercase hex");
      if (wrongAnswersPerDeduction < 1) throw new IllegalArgumentException("wrongAnswersPerDeduction must be >= 1");
      if (netScale != NET_SCALE) throw new IllegalArgumentException("netScale must be " + NET_SCALE);
      if (totalQuestionCount < 1) throw new IllegalArgumentException("totalQuestionCount must be >= 1");
    }
  }
}
