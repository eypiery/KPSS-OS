package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.backfill.LegacyAuthoringSnapshotSource;
import dev.kpssos.platform.knowledgeengine.backfill.SnapshotPage;
import java.util.ArrayList;
import java.util.List;
import java.util.function.UnaryOperator;

/**
 * Test-only: a Core snapshot with ONE injected drift — the row of {@code table} with canonical key {@code key} is
 * replaced by {@code edit(row)} (a {@code null} result drops the row), or {@code extraRow} is appended to the table's
 * last page. Everything else is served unchanged from the wrapped snapshot.
 */
final class DriftedSnapshot implements LegacyAuthoringSnapshotSource {

  private final LegacyAuthoringSnapshotSource delegate;
  private final KeAuthoringTable table;
  private final String key;
  private final UnaryOperator<ObjectNode> edit;
  private final ObjectNode extraRow;

  private DriftedSnapshot(LegacyAuthoringSnapshotSource delegate, KeAuthoringTable table, String key, UnaryOperator<ObjectNode> edit, ObjectNode extraRow) {
    this.delegate = delegate;
    this.table = table;
    this.key = key;
    this.edit = edit;
    this.extraRow = extraRow;
  }

  /** The row of {@code table} at {@code key} edited (or dropped, when {@code edit} returns null). */
  static DriftedSnapshot editing(LegacyAuthoringSnapshotSource delegate, KeAuthoringTable table, String key, UnaryOperator<ObjectNode> edit) {
    return new DriftedSnapshot(delegate, table, key, edit, null);
  }

  /** One extra row appended to {@code table}. */
  static DriftedSnapshot adding(LegacyAuthoringSnapshotSource delegate, KeAuthoringTable table, ObjectNode row) {
    return new DriftedSnapshot(delegate, table, null, null, row);
  }

  @Override
  public SnapshotPage firstPage(int limit) {
    return drift(delegate.firstPage(limit));
  }

  @Override
  public SnapshotPage nextPage(long watermark, String cursor, int limit) {
    return drift(delegate.nextPage(watermark, cursor, limit));
  }

  private SnapshotPage drift(SnapshotPage page) {
    if (page.table() != table) {
      return page;
    }
    List<ObjectNode> rows = new ArrayList<>();
    for (ObjectNode row : page.rows()) {
      if (key != null && key.equals(AuthoringSnapshotTables.rowKey(table, row))) {
        ObjectNode edited = edit.apply(row.deepCopy());
        if (edited != null) {
          rows.add(edited);
        }
      } else {
        rows.add(row);
      }
    }
    if (extraRow != null && (page.isLast() || isTableEnd(page))) {
      rows.add(extraRow);
    }
    return new SnapshotPage(page.watermark(), page.table(), page.tableRowOffset(), rows, page.nextCursor());
  }

  /** True when the page is the last one of its table (the next page belongs to another table or there is none). */
  private boolean isTableEnd(SnapshotPage page) {
    // the in-memory and file snapshots used here page by table and never split a table below 1000 rows
    return page.rows().size() < SnapshotPage.MAX_ROWS;
  }
}
