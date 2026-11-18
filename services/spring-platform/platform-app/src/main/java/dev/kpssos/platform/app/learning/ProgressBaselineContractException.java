package dev.kpssos.platform.app.learning;

/**
 * A {@code progress.get-learning-baseline} v1 answer broke its contract (WAVE7_EXECUTION_BRIEF §2 T6 / T22, §4 W7-C), or
 * holds a value the Learning port cannot carry losslessly. Fail closed: nothing from the page is used. The message names
 * the violated rule only — never a row value.
 */
public final class ProgressBaselineContractException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public ProgressBaselineContractException(String message) {
    super(message);
  }
}
