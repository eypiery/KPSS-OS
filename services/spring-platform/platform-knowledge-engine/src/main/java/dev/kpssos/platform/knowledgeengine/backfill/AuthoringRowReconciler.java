package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Row-hash RECONCILIATION of the Spring mirror against a Core authoring snapshot (W5-F exit evidence; the per-table
 * layer of the W5-I watermark reconciliation): for every one of the 32 snapshot tables, the canonical row hash of every
 * snapshot row must equal the hash of the Spring row with the same key, and no Spring row may lack a snapshot row. The
 * role mirror is compared through the role snapshot recorded for the snapshot's watermark ({@link RoleGrantMirror}).
 *
 * <p>Read-only; reports keys only, never row values. Meant to run right after a backfill at the same W (rows a later
 * shadow apply wrote would show as differences, by design).
 */
public final class AuthoringRowReconciler {

  private final AuthoringMirrorStore mirror;
  private final RoleGrantMirror roles;

  public AuthoringRowReconciler(JdbcClient jdbc) {
    this.mirror = new AuthoringMirrorStore(jdbc);
    this.roles = new RoleGrantMirror(jdbc);
  }

  /** The outcome for one table. */
  public record TableReport(
      KeAuthoringTable table, int snapshotRows, int springRows, List<String> missing, List<String> extra, List<String> mismatched) {
    public boolean clean() {
      return snapshotRows == springRows && missing.isEmpty() && extra.isEmpty() && mismatched.isEmpty();
    }
  }

  /** The outcome for the whole snapshot. */
  public record Report(long watermark, List<TableReport> tables) {
    public boolean clean() {
      return tables.stream().allMatch(TableReport::clean);
    }

    public TableReport table(KeAuthoringTable table) {
      return tables.stream().filter(t -> t.table() == table).findFirst().orElseThrow();
    }
  }

  /** Reads the whole snapshot from {@code source} and compares it with the Spring tables. */
  public Report reconcile(LegacyAuthoringSnapshotSource source) {
    Objects.requireNonNull(source, "source");
    Map<KeAuthoringTable, Map<String, String>> snapshot = new EnumMap<>(KeAuthoringTable.class);
    SnapshotPage page = source.firstPage(SnapshotPage.MAX_ROWS);
    long watermark = page.watermark();
    while (true) {
      Map<String, String> rows = snapshot.computeIfAbsent(page.table(), t -> new HashMap<>());
      for (ObjectNode row : page.rows()) {
        rows.put(AuthoringSnapshotTables.rowKey(page.table(), row), AuthoringSnapshotTables.rowHash(row));
      }
      if (page.isLast()) {
        break;
      }
      page = source.nextPage(watermark, page.nextCursor(), SnapshotPage.MAX_ROWS);
    }
    List<TableReport> reports = new ArrayList<>();
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      List<ObjectNode> springRows =
          AuthoringSnapshotTables.isMirrorTable(table)
              ? mirror.readAll(table)
              : roles.snapshotRows(RoleGrantMirror.sourceFor(watermark));
      Map<String, String> spring = new HashMap<>();
      for (ObjectNode row : springRows) {
        spring.put(AuthoringSnapshotTables.rowKey(table, row), AuthoringSnapshotTables.rowHash(row));
      }
      Map<String, String> expected = snapshot.getOrDefault(table, Map.of());
      TreeSet<String> missing = new TreeSet<>();
      TreeSet<String> mismatched = new TreeSet<>();
      for (Map.Entry<String, String> e : expected.entrySet()) {
        String actual = spring.get(e.getKey());
        if (actual == null) {
          missing.add(e.getKey());
        } else if (!actual.equals(e.getValue())) {
          mismatched.add(e.getKey());
        }
      }
      TreeSet<String> extra = new TreeSet<>(spring.keySet());
      extra.removeAll(expected.keySet());
      reports.add(
          new TableReport(table, expected.size(), spring.size(), List.copyOf(missing), List.copyOf(extra), List.copyOf(mismatched)));
    }
    return new Report(watermark, List.copyOf(reports));
  }
}
