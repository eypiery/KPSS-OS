package dev.kpssos.platform.knowledgeengine.parity;

import java.util.Comparator;
import java.util.Objects;

/**
 * One finding of a watermark reconciliation ({@link KeParityReconciler}): a DRIFT (counted, makes the report
 * {@code DRIFT}) or a KNOWN DIFFERENCE (listed and counted separately, never a parity failure — brief §7 W4-2 / W4-4).
 *
 * <p>Keys and stable identifiers only, never row values or bodies: {@code table} is the snapshot table (or a report
 * section such as {@code content_version}), {@code key} the canonical row key / artifact identity, {@code detail} a short
 * fixed explanation.
 *
 * @param category what was found
 * @param table the table or report section the finding is about
 * @param key the canonical key of the row / artifact / group (empty for a stream-level finding)
 * @param detail a short, value-free explanation
 */
public record KeParityFinding(Category category, String table, String key, String detail) {

  /** Deterministic order: category, table, key, detail. */
  public static final Comparator<KeParityFinding> ORDER =
      Comparator.comparing((KeParityFinding f) -> f.category().name())
          .thenComparing(KeParityFinding::table)
          .thenComparing(KeParityFinding::key)
          .thenComparing(KeParityFinding::detail);

  public KeParityFinding {
    Objects.requireNonNull(category, "category");
    table = table == null ? "" : table;
    key = key == null ? "" : key;
    detail = detail == null ? "" : detail;
  }

  /** The closed set of finding categories. */
  public enum Category {
    /** No backfill run has completed and no shadow cursor exists: the Spring side has no watermark. */
    NO_SPRING_STATE,
    /** The Spring watermark (shadow apply cursor, else the latest completed backfill) is not the snapshot's W. */
    WATERMARK_MISMATCH,
    /** The shadow stream is halted on a persisted parity incident. */
    SHADOW_HALTED,
    /** A backfill run is in progress: the mirror is being imported. */
    BACKFILL_IN_PROGRESS,
    /** A Core snapshot row has no Spring row with the same key. */
    ROW_MISSING_IN_SPRING,
    /** A Spring row has no Core snapshot row with the same key. */
    ROW_EXTRA_IN_SPRING,
    /** Both sides hold the key with different canonical row hashes. */
    ROW_HASH_MISMATCH,
    /** The Core snapshot holds the same canonical key twice in one table (a corrupted or tampered export). */
    DUPLICATE_SNAPSHOT_KEY,
    /** A ContentVersion's stored {@code content_hash} is not the hash of its stored body (or the body is invalid). */
    CONTENT_VERSION_HASH_MISMATCH,
    /** An artifact's ContentVersion publish sequences are not 1..n without a gap. */
    CONTENT_VERSION_SEQUENCE_GAP,
    /** A Core-published artifact has no Spring ContentVersion. */
    PUBLISHED_HEAD_MISSING,
    /** The body built from Core's state at W does not hash to the artifact's latest Spring ContentVersion. */
    PUBLISHED_HEAD_MISMATCH,
    /** Core's published state at W does not form a valid published body (the snapshot rows are inconsistent). */
    PUBLISHED_BODY_INVALID,
    /** A governance value (RFC stage, artifact owners) differs between the two sides. */
    GOVERNANCE_STATE_MISMATCH,
    /** An ordered transition history (review records, concept lifecycle events, governance events) differs. */
    TRANSITION_ORDER_MISMATCH
  }
}
