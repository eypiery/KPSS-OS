package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.List;
import java.util.Objects;

/**
 * ONE page of the Core Knowledge Engine authoring snapshot ({@code KeGetAuthoringSnapshotResponse}, contract
 * {@code knowledge-engine.get-authoring-snapshot.v1}): the rows of exactly one table at watermark {@code W}.
 *
 * @param watermark the snapshot watermark W (identical on every page of one snapshot)
 * @param table the one table this page carries
 * @param tableRowOffset the 0-based index, in the table's full ordered row list, of this page's first row
 * @param rows the rows in the ROW ENCODING, in key order (empty only for a table with no row at W)
 * @param nextCursor the continuation token, or {@code null} on the last page of the snapshot
 */
public record SnapshotPage(long watermark, KeAuthoringTable table, long tableRowOffset, List<ObjectNode> rows, String nextCursor) {

  /** {@code KE_AUTHORING_SNAPSHOT_MAX_LIMIT}. */
  public static final int MAX_ROWS = 1000;

  /** {@code KE_AUTHORING_SNAPSHOT_CURSOR_MAX_LENGTH}. */
  public static final int MAX_CURSOR_LENGTH = 512;

  public SnapshotPage {
    Objects.requireNonNull(table, "table");
    rows = List.copyOf(Objects.requireNonNull(rows, "rows"));
    if (watermark < 0 || tableRowOffset < 0) {
      throw new IllegalArgumentException("watermark and tableRowOffset must be >= 0");
    }
    if (rows.size() > MAX_ROWS) {
      throw new IllegalArgumentException("a snapshot page carries at most " + MAX_ROWS + " rows");
    }
    if (nextCursor != null && (nextCursor.isEmpty() || nextCursor.length() > MAX_CURSOR_LENGTH)) {
      throw new IllegalArgumentException("nextCursor must be 1-" + MAX_CURSOR_LENGTH + " characters or null");
    }
  }

  /** True on the last page of the snapshot. */
  public boolean isLast() {
    return nextCursor == null;
  }
}
