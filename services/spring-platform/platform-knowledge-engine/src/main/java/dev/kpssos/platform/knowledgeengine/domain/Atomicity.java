package dev.kpssos.platform.knowledgeengine.domain;

import java.util.List;

/**
 * Port of the Content Spec §4.2 atomicity test from {@code
 * src/domain/knowledge-engine/atomicity.ts}. A3 (one learning objective) and A4 (one canonical
 * source) are structural counts and evaluated deterministically; A1, A2 and A5 are semantic and
 * always reported as {@code human_judgment} — never a fabricated pass or fail.
 */
public final class Atomicity {

  private Atomicity() {}

  /** The five §4.2 criteria, in order. */
  public enum Criterion {
    A1,
    A2,
    A3,
    A4,
    A5
  }

  /** A criterion's outcome. */
  public enum Kind {
    PASS("pass"),
    FAIL("fail"),
    HUMAN_JUDGMENT("human_judgment");

    private final String wire;

    Kind(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }
  }

  /** One row of the checklist. */
  public record CriterionOutcome(Criterion criterion, Kind kind) {}

  /** The full A1..A5 checklist for the given structural counts. */
  public static List<CriterionOutcome> evaluate(int learningObjectiveCount, int canonicalSourceCount) {
    return List.of(
        new CriterionOutcome(Criterion.A1, Kind.HUMAN_JUDGMENT),
        new CriterionOutcome(Criterion.A2, Kind.HUMAN_JUDGMENT),
        new CriterionOutcome(Criterion.A3, learningObjectiveCount == 1 ? Kind.PASS : Kind.FAIL),
        new CriterionOutcome(Criterion.A4, canonicalSourceCount == 1 ? Kind.PASS : Kind.FAIL),
        new CriterionOutcome(Criterion.A5, Kind.HUMAN_JUDGMENT));
  }

  /** The machine-checkable subset A3 ∧ A4 — necessary, not sufficient, for atomicity. */
  public static boolean isStructurallyAtomic(int learningObjectiveCount, int canonicalSourceCount) {
    return learningObjectiveCount == 1 && canonicalSourceCount == 1;
  }

  /** The criteria still waiting for a human reviewer, in order. */
  public static List<Criterion> pendingHumanJudgment(int learningObjectiveCount, int canonicalSourceCount) {
    return evaluate(learningObjectiveCount, canonicalSourceCount).stream()
        .filter(o -> o.kind() == Kind.HUMAN_JUDGMENT)
        .map(CriterionOutcome::criterion)
        .toList();
  }
}
