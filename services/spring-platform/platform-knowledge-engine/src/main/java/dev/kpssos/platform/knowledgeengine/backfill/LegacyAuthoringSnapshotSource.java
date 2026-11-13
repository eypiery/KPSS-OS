package dev.kpssos.platform.knowledgeengine.backfill;

/**
 * The provider-neutral port the Spring backfill reads the Core Knowledge Engine authoring snapshot through (W5-F;
 * contract {@code knowledge-engine.get-authoring-snapshot.v1}; WAVE5_KE_QB_PLAN §2.3 "Snapshot / backfill";
 * precedent {@code LegacyCurriculumSource} / {@code LegacyLearnerSource}).
 *
 * <p>TRANSPORT NOT BOUND in Wave 5: there is no Spring connection to the Core database and no HTTP route. The
 * {@code src/main} adapter is {@link FileLegacyAuthoringSnapshotSource} over an operator-supplied export directory;
 * tests use synthetic fixtures.
 *
 * <p>Paging: the first page fixes the watermark W; every following page is requested with W AND the previous page's
 * {@code nextCursor}. Typed failures are {@link SnapshotSourceException} with {@code SNAPSHOT_STALE} (the source can no
 * longer serve W consistently — restart from the first page) or {@code INVALID_CURSOR}.
 */
public interface LegacyAuthoringSnapshotSource {

  /**
   * The first page of a snapshot (fixes W).
   *
   * @param limit maximum rows, 1-1000
   */
  SnapshotPage firstPage(int limit);

  /**
   * The page after {@code cursor} of the snapshot at {@code watermark}.
   *
   * @throws SnapshotSourceException {@code INVALID_CURSOR} for a malformed or foreign cursor, {@code SNAPSHOT_STALE}
   *     when W can no longer be served
   */
  SnapshotPage nextPage(long watermark, String cursor, int limit);
}
