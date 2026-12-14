package dev.kpssos.platform.assessment.backfill;

/**
 * Bounded counters of one {@link HistoricalBackfillService#run} invocation (never a row, an id or a credential).
 *
 * @param pages baseline pages read in this invocation
 * @param usersSeen users listed on those pages
 * @param imported users whose {@code MIGRATION_BASELINE} set was replaced (a changed watermark)
 * @param unchanged users already at the page's watermark (nothing written)
 * @param skippedIneligible users refused as {@code INELIGIBLE} (nothing written)
 * @param skippedNotEstablished users refused as {@code NOT_ESTABLISHED} (nothing written)
 * @param resultsWritten result rows inserted in this invocation
 * @param resultsDeleted {@code MIGRATION_BASELINE} result rows removed by the set-replace in this invocation
 */
public record BackfillSummary(
    int pages,
    int usersSeen,
    int imported,
    int unchanged,
    int skippedIneligible,
    int skippedNotEstablished,
    int resultsWritten,
    int resultsDeleted) {

  /** Every skipped user (the checkpoint's {@code skipped_ineligible} counter). */
  public int skipped() {
    return skippedIneligible + skippedNotEstablished;
  }

  /** True when this invocation wrote no result, section, topic or watermark row. */
  public boolean wroteNoData() {
    return imported == 0 && resultsWritten == 0 && resultsDeleted == 0;
  }
}
