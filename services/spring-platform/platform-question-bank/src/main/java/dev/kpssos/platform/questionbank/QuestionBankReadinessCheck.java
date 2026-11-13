package dev.kpssos.platform.questionbank;

import dev.kpssos.platform.foundation.health.ReadinessCheck;

/**
 * Readiness fails when the Question Bank context is active but its runtime datastore is not
 * reachable (§DP27). Liveness is unaffected, and the optional secure reader is never part of
 * readiness. The result detail is a safe token; it never carries a URL, credential or schema-owner
 * hint.
 */
public class QuestionBankReadinessCheck implements ReadinessCheck {

  private final QuestionBankPersistenceProbe probe;

  public QuestionBankReadinessCheck(QuestionBankPersistenceProbe probe) {
    this.probe = probe;
  }

  @Override
  public String name() {
    return "question_bank";
  }

  @Override
  public Result check() {
    return probe.probe() ? Result.up() : Result.down("unreachable");
  }
}
