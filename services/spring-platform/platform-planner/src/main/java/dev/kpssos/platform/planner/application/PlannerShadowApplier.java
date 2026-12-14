package dev.kpssos.platform.planner.application;

/**
 * W8-F — applies ONE validated {@code learner_planner_facts} fact to the Spring {@code planner} schema (WAVE8_EXECUTION_BRIEF
 * §4 W8-F). Runs inside the shadow consumer's per-fact transaction, in a savepoint: a {@link PlannerApplyOutcome.Rejected}
 * (or any exception) rolls the apply's writes back and halts the learner's stream. The production implementation is
 * {@link PlannerFactApplier}; tests may substitute a failing one.
 */
@FunctionalInterface
public interface PlannerShadowApplier {

  PlannerApplyOutcome apply(PlannerFact fact, PlannerApplyPass pass);
}
