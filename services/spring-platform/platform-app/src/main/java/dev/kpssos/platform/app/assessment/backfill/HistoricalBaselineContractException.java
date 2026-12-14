package dev.kpssos.platform.app.assessment.backfill;

/**
 * The exams-api historical baseline answered, but the answer breaks {@code assessment.get-historical-results-baseline}
 * v1 or a keyset page rule. The message names the rule, never a row value, an id or the credential.
 */
public final class HistoricalBaselineContractException extends RuntimeException {

  public HistoricalBaselineContractException(String message) {
    super(message);
  }
}
