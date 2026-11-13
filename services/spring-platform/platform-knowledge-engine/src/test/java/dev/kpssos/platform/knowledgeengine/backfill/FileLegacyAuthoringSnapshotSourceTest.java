package dev.kpssos.platform.knowledgeengine.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.FileLegacyAuthoringSnapshotSource.SnapshotFormatException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** W5-F — the operator file adapter serves an export directory page by page and fails with the typed snapshot codes. */
class FileLegacyAuthoringSnapshotSourceTest {

  @TempDir Path dir;

  private static List<SnapshotPage> drain(LegacyAuthoringSnapshotSource source, int limit) {
    List<SnapshotPage> pages = new ArrayList<>();
    SnapshotPage page = source.firstPage(limit);
    pages.add(page);
    while (!page.isLast()) {
      page = source.nextPage(page.watermark(), page.nextCursor(), limit);
      pages.add(page);
    }
    return pages;
  }

  @Test
  void servesEveryRowOfEveryTableInOrderAtAnyLimit() {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    int files = W5fFixtures.writePages(s, dir, 3);
    long expectedRows = s.tables.values().stream().mapToLong(List::size).sum();
    for (int limit : new int[] {1, 2, 1000}) {
      List<SnapshotPage> pages = drain(new FileLegacyAuthoringSnapshotSource(dir), limit);
      assertThat(pages.stream().mapToLong(p -> p.rows().size()).sum()).isEqualTo(expectedRows);
      assertThat(pages.stream().map(SnapshotPage::table).distinct().toList()).isEqualTo(AuthoringSnapshotTables.order());
      assertThat(pages).allMatch(p -> p.watermark() == s.watermark && p.rows().size() <= limit);
      assertThat(pages.get(pages.size() - 1).table()).isEqualTo(KeAuthoringTable.ProfileRoleAssignment);
      if (limit == 1000) {
        assertThat(pages).hasSize(files);
      }
    }
  }

  @Test
  void cursorFailuresAreTyped() {
    W5fFixtures.writePages(W5fFixtures.fixture(), dir, 5);
    FileLegacyAuthoringSnapshotSource source = new FileLegacyAuthoringSnapshotSource(dir);
    SnapshotPage first = source.firstPage(2);
    String cursor = first.nextCursor();
    assertThat(code(() -> source.nextPage(first.watermark(), "c:7:concept:2", 2))).isEqualTo(KeAuthoringSnapshotFailureCode.INVALIDCURSOR);
    assertThat(code(() -> source.nextPage(first.watermark(), "file:7:zz", 2))).isEqualTo(KeAuthoringSnapshotFailureCode.INVALIDCURSOR);
    assertThat(code(() -> source.nextPage(first.watermark() + 1, cursor, 2))).isEqualTo(KeAuthoringSnapshotFailureCode.INVALIDCURSOR);
    assertThat(code(() -> source.nextPage(first.watermark(), cursor.replaceAll(":\\d+:\\d+$", ":9999:0"), 2)))
        .isEqualTo(KeAuthoringSnapshotFailureCode.INVALIDCURSOR);
    assertThat(source.nextPage(first.watermark(), cursor, 2).tableRowOffset()).isEqualTo(2);
  }

  @Test
  void aReplacedExportIsStale() {
    W5fFixtures.Snapshot s = W5fFixtures.fixture();
    W5fFixtures.writePages(s, dir, 5);
    SnapshotPage first = new FileLegacyAuthoringSnapshotSource(dir).firstPage(2);
    // the operator replaces the export (same watermark, different content): an old cursor is now stale
    s.row(KeAuthoringTable.Concept, "id", "00000000-0000-4000-8000-0000000c0004").put("short_definition", "değişti");
    W5fFixtures.writePages(s, dir, 5);
    FileLegacyAuthoringSnapshotSource replaced = new FileLegacyAuthoringSnapshotSource(dir);
    assertThat(code(() -> replaced.nextPage(first.watermark(), first.nextCursor(), 2))).isEqualTo(KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE);
  }

  @Test
  void aDirectoryMixingWatermarksIsStale() throws Exception {
    W5fFixtures.writePages(W5fFixtures.fixture(), dir, 5);
    Path last;
    try (Stream<Path> files = Files.list(dir)) {
      last = files.sorted().reduce((a, b) -> b).orElseThrow();
    }
    Files.writeString(last, Files.readString(last).replace("\"watermark\":7", "\"watermark\":8"), StandardCharsets.UTF_8);
    assertThat(code(() -> new FileLegacyAuthoringSnapshotSource(dir).firstPage(10))).isEqualTo(KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE);
  }

  @Test
  void malformedPagesFailClosed() throws Exception {
    Path page = dir.resolve("page-000001.json");
    String[] bad = {
      "{\"watermark\":1,\"table\":\"concept\",\"tableRowOffset\":0,\"rows\":[],\"rows\":[],\"nextCursor\":null}", // duplicate key
      "{\"watermark\":1,\"table\":\"profiles\",\"tableRowOffset\":0,\"rows\":[],\"nextCursor\":null}", // unknown table
      "{\"watermark\":1.5,\"table\":\"concept\",\"tableRowOffset\":0,\"rows\":[],\"nextCursor\":null}", // fractional watermark
      "{\"watermark\":1,\"table\":\"concept\",\"tableRowOffset\":0,\"rows\":[1],\"nextCursor\":null}", // row not an object
      "{\"watermark\":1,\"table\":\"concept\",\"tableRowOffset\":0,\"rows\":[],\"nextCursor\":\"c:1\"}", // last page with a cursor
      "{\"watermark\":1,\"table\":\"concept\",\"tableRowOffset\":0,\"rows\":[]}", // no nextCursor
    };
    for (String text : bad) {
      Files.writeString(page, text, StandardCharsets.UTF_8);
      assertThatThrownBy(() -> new FileLegacyAuthoringSnapshotSource(dir).firstPage(10)).as(text).isInstanceOf(SnapshotFormatException.class);
    }
    Files.delete(page);
    assertThatThrownBy(() -> new FileLegacyAuthoringSnapshotSource(dir).firstPage(10)).isInstanceOf(SnapshotFormatException.class);
    assertThatThrownBy(() -> new FileLegacyAuthoringSnapshotSource(dir).firstPage(0)).isInstanceOf(IllegalArgumentException.class);
  }

  private static KeAuthoringSnapshotFailureCode code(Runnable call) {
    try {
      call.run();
    } catch (SnapshotSourceException e) {
      return e.code();
    }
    throw new AssertionError("expected a SnapshotSourceException");
  }
}
