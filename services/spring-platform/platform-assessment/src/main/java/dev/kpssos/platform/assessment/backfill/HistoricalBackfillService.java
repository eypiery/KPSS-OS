package dev.kpssos.platform.assessment.backfill;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W9-H — the historical denemeler backfill into {@code MIGRATION_BASELINE} results (WAVE9_EXECUTION_BRIEF §2 T7 / T8,
 * §4 W9-H; §M32 / §M33 / §M40).
 *
 * <p><b>Run.</b> Pages {@link HistoricalBaselineSource} in ascending {@code userId} keyset order (no OFFSET), starting
 * after the run key's checkpoint (a fresh or completed run key starts at the first user). Per user:
 *
 * <ol>
 *   <li>{@link BackfillEligibility} first: {@code INELIGIBLE} / {@code NOT_ESTABLISHED} → skipped and counted, nothing
 *       written for the user (their earlier rows, if any, are left as they are: §6 open owner item);
 *   <li>an eligible user's whole {@code MIGRATION_BASELINE} set is replaced in ONE transaction at the page's watermark
 *       ({@link HistoricalBackfillStore#replaceUserIfChanged}); a user listed with {@code exams: []} ends with zero
 *       baseline rows; a user already at that watermark is left untouched (the re-run no-op).
 * </ol>
 *
 * Every user's transaction also advances the checkpoint to that user, so a killed run resumes after the last committed
 * user with no duplicate. A pass that reaches the end of the source marks the key completed ({@link
 * HistoricalBackfillStore#markPassCompleted}): the next run of the SAME key restarts from the first user, so a legacy
 * deletion / update (higher watermark) or a user whose standing became established since is picked up without changing
 * the run key, while unchanged users stay a watermark no-op (0 data writes). Results attach to {@link BaselineAttribution} ({@code KPSS_V1}); sections keep the legacy
 * {@code subject_id} as their key ({@code MAPPED} / {@code UNMAPPED} through {@link LegacyCurriculumMapping}); legacy nets
 * are stored as recorded and timestamps at microsecond precision.
 *
 * <p>Fail closed: any source, eligibility, mapping or store failure propagates; the current user's transaction rolls back
 * and nothing is defaulted. Deterministic only (no LLM, §AI17).
 */
public final class HistoricalBackfillService {

  /** Upper bound of a run key ({@code backfill_checkpoint.run_key}). */
  public static final int MAX_RUN_KEY_LENGTH = 200;

  private final HistoricalBaselineSource source;
  private final BackfillEligibility eligibility;
  private final LegacyCurriculumMapping mapping;
  private final BaselineAttribution attribution;
  private final HistoricalBackfillStore store;
  private final Clock clock;
  private final int pageSize;

  public HistoricalBackfillService(
      HistoricalBaselineSource source,
      BackfillEligibility eligibility,
      LegacyCurriculumMapping mapping,
      BaselineAttribution attribution,
      HistoricalBackfillStore store,
      Clock clock,
      int pageSize) {
    this.source = Objects.requireNonNull(source, "source");
    this.eligibility = Objects.requireNonNull(eligibility, "eligibility");
    this.mapping = Objects.requireNonNull(mapping, "mapping");
    this.attribution = Objects.requireNonNull(attribution, "attribution");
    this.store = Objects.requireNonNull(store, "store");
    this.clock = Objects.requireNonNull(clock, "clock");
    if (pageSize < 1 || pageSize > HistoricalBaselinePage.MAX_USERS) {
      throw new IllegalArgumentException("pageSize must be 1.." + HistoricalBaselinePage.MAX_USERS);
    }
    this.pageSize = pageSize;
  }

  /** Runs (or resumes) the backfill under {@code runKey} over the baseline user set. */
  public BackfillSummary run(String runKey) {
    requireRunKey(runKey);
    Instant migratedAt = clock.instant().truncatedTo(ChronoUnit.MICROS);
    Tally tally = new Tally();
    UUID after = store.checkpoint(runKey).map(HistoricalBackfillStore.Checkpoint::afterUserId).orElse(null);
    while (true) {
      HistoricalBaselinePage page = source.fetchPage(after, pageSize);
      List<HistoricalBaselinePage.User> users = page.users();
      if (users.isEmpty()) {
        if (page.nextAfterUserId() != null) throw new IllegalStateException("an empty baseline page carries a cursor");
        break;
      }
      if (users.size() > pageSize) throw new IllegalStateException("the baseline page is larger than the requested limit");
      if (after != null && users.get(0).userId().toString().compareTo(after.toString()) <= 0) {
        throw new IllegalStateException("the baseline page does not start after the keyset cursor");
      }
      tally.pages++;
      for (int i = 0; i < users.size(); i++) {
        processUser(runKey, users.get(i), i == users.size() - 1, migratedAt, tally);
      }
      after = page.nextAfterUserId();
      if (after == null) break;
    }
    store.markPassCompleted(runKey, migratedAt);
    return tally.summary();
  }

  private void processUser(String runKey, HistoricalBaselinePage.User user, boolean lastOfPage, Instant migratedAt, Tally tally) {
    tally.usersSeen++;
    BackfillEligibility.Answer answer = Objects.requireNonNull(eligibility.eligibilityOf(user.userId()), "eligibility answer");
    switch (answer) {
      case INELIGIBLE -> {
        tally.skippedIneligible++;
        store.advancePast(runKey, user.userId(), lastOfPage, true, migratedAt);
      }
      case NOT_ESTABLISHED -> {
        tally.skippedNotEstablished++;
        store.advancePast(runKey, user.userId(), lastOfPage, true, migratedAt);
      }
      case ELIGIBLE -> {
        HistoricalBackfillStore.UserOutcome outcome =
            store.replaceUserIfChanged(runKey, user, lastOfPage, attribution, mapping, migratedAt);
        if (outcome.replaced()) {
          tally.imported++;
          tally.resultsWritten += outcome.inserted();
          tally.resultsDeleted += outcome.deleted();
        } else {
          tally.unchanged++;
        }
      }
    }
  }

  private static void requireRunKey(String runKey) {
    if (runKey == null || runKey.isBlank() || runKey.length() > MAX_RUN_KEY_LENGTH) {
      throw new IllegalArgumentException("a run key of 1.." + MAX_RUN_KEY_LENGTH + " characters is required");
    }
  }

  private static final class Tally {
    int pages;
    int usersSeen;
    int imported;
    int unchanged;
    int skippedIneligible;
    int skippedNotEstablished;
    int resultsWritten;
    int resultsDeleted;

    BackfillSummary summary() {
      return new BackfillSummary(pages, usersSeen, imported, unchanged, skippedIneligible, skippedNotEstablished, resultsWritten, resultsDeleted);
    }
  }
}
