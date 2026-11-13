package dev.kpssos.platform.knowledgeengine.backfill;

import java.util.Objects;

/**
 * One snapshot row (or artifact) the backfill could NOT import faithfully (brief §1 C8: Spring is stricter than Core;
 * the backfill fails closed and REPORTS — it never relaxes a trigger, a constraint or a grant, and never rewrites an
 * existing row).
 *
 * <p>The report carries the table, the canonical row key and a reason; never a row's content values. {@code detail} is
 * a bounded diagnostic (SQLSTATE, constraint name, the database's primary message).
 *
 * @param unit the snapshot table, or {@code publication:<kind>} for a baseline publication failure
 * @param rowKey the canonical row key ({@code effects[].key} form), or the artifact id; {@code null} for a page-level
 *     failure
 */
public record BackfillRejection(String unit, String rowKey, Reason reason, String detail) {

  /** Why a row or artifact was refused. */
  public enum Reason {
    /** The page does not continue the snapshot (wrong table, offset, watermark, or a table was skipped). */
    PAGE_SEQUENCE,
    /** The row is not an object or has no usable key column. */
    MALFORMED_ROW,
    /** The row is not strictly after the previous row in key order. */
    OUT_OF_ORDER,
    /** The row's column set is not exactly the Spring mirror table's column set. */
    COLUMN_MISMATCH,
    /** The database refused the row (a CHECK / NOT NULL / foreign key / type constraint — Spring is stricter). */
    CONSTRAINT_VIOLATION,
    /** A row with the same preserved key already exists with DIFFERENT content; append-only rows are never rewritten. */
    CONFLICTING_EXISTING_ROW,
    /** The insert hit ANOTHER unique key (a different row already holds it); nothing was written. */
    UNIQUE_CONFLICT,
    /** The row was stored but reads back with a different row hash (a lossy or coerced value). */
    ENCODING_MISMATCH,
    /** {@code block.supports_ref} rows reference each other in a cycle; no insert order exists. */
    SELF_REFERENCE_CYCLE,
    /** A published artifact has no buildable published body (e.g. no version pointer, or a missing version row). */
    UNPUBLISHABLE_ARTIFACT,
    /** A ContentVersion with the deterministic id exists with different identity or hash. */
    CONFLICTING_CONTENT_VERSION,
    /** A legacy map row with the same ref exists with different content. */
    CONFLICTING_MAP_ROW
  }

  private static final int MAX_DETAIL = 300;

  public BackfillRejection {
    Objects.requireNonNull(unit, "unit");
    Objects.requireNonNull(reason, "reason");
    detail = detail == null ? null : detail.length() <= MAX_DETAIL ? detail : detail.substring(0, MAX_DETAIL);
  }
}
