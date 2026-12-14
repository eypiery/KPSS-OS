package dev.kpssos.platform.app.planner;

/**
 * A {@code planner.get-planner-baseline} v1 answer broke its contract (WAVE8_EXECUTION_BRIEF §2 T6 / T22, §4 W8-C): a
 * schema rule, the page-order rule ({@code hasPlannerBaselinePageOrder}) or the row-integrity rule ({@code
 * hasPlannerBaselineRowIntegrity}). Fail closed: nothing from the page is used. The message names the violated rule only
 * — never a row value, an id or a credential.
 */
public final class PlannerBaselineContractException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public PlannerBaselineContractException(String message) {
    super(message);
  }
}
