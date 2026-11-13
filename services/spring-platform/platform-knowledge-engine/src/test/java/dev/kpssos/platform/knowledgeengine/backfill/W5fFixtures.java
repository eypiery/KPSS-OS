package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Consumer;

/**
 * W5-F test support: the committed synthetic Core snapshot ({@code src/test/resources/w5f/fixture-snapshot.json}),
 * repository-root lookup for the shared goldens, and an exporter-shaped PAGE WRITER that lays a snapshot out the way
 * the W5-E exporter does (one page file per {@code rowsPerPage} rows, every table emitted at least once, the exporter's
 * own opaque cursors, {@code nextCursor = null} on the last page).
 */
public final class W5fFixtures {

  private W5fFixtures() {}

  /** A mutable copy of the fixture snapshot: watermark + rows per table (in page order). */
  public static final class Snapshot {
    public long watermark;
    public final Map<KeAuthoringTable, List<ObjectNode>> tables = new LinkedHashMap<>();
    public final Map<String, String> expectedContentHashes = new LinkedHashMap<>();

    public List<ObjectNode> rows(KeAuthoringTable table) {
      return tables.get(table);
    }

    public ObjectNode row(KeAuthoringTable table, String column, String value) {
      return rows(table).stream()
          .filter(r -> r.get(column) != null && value.equals(r.get(column).asText()))
          .findFirst()
          .orElseThrow();
    }

    public Snapshot with(Consumer<Snapshot> change) {
      change.accept(this);
      return this;
    }
  }

  /** Loads a fresh mutable copy of the committed fixture snapshot. */
  public static Snapshot fixture() {
    String text;
    try (InputStream in = W5fFixtures.class.getResourceAsStream("/w5f/fixture-snapshot.json")) {
      if (in == null) {
        throw new IllegalStateException("w5f/fixture-snapshot.json is missing");
      }
      text = new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    JsonNode root = KeCanonicalJson.parseStrict(text);
    Snapshot s = new Snapshot();
    s.watermark = root.get("watermark").asLong();
    root.get("expectedContentHashes").fields().forEachRemaining(e -> s.expectedContentHashes.put(e.getKey(), e.getValue().asText()));
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      List<ObjectNode> rows = new ArrayList<>();
      root.get("tables").get(table.wireValue()).forEach(r -> rows.add((ObjectNode) r.deepCopy()));
      s.tables.put(table, rows);
    }
    return s;
  }

  /** Writes {@code snapshot} as exporter-shaped page files into {@code dir}; returns the number of pages. */
  public static int writePages(Snapshot snapshot, Path dir, int rowsPerPage) {
    try {
      Files.createDirectories(dir);
      List<ObjectNode> pages = new ArrayList<>();
      for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
        List<ObjectNode> rows = snapshot.rows(table);
        int offset = 0;
        do {
          int end = Math.min(rows.size(), offset + rowsPerPage);
          ObjectNode page = JsonNodeFactory.instance.objectNode();
          page.put("watermark", snapshot.watermark);
          page.put("table", table.wireValue());
          page.put("tableRowOffset", offset);
          ArrayNode array = page.putArray("rows");
          rows.subList(offset, end).forEach(array::add);
          pages.add(page);
          offset = end;
        } while (offset < rows.size());
      }
      for (int i = 0; i < pages.size(); i++) {
        ObjectNode page = pages.get(i);
        if (i + 1 < pages.size()) {
          ObjectNode next = pages.get(i + 1);
          page.put("nextCursor", "c:" + snapshot.watermark + ":" + next.get("table").asText() + ":" + next.get("tableRowOffset").asLong());
        } else {
          page.putNull("nextCursor");
        }
        Files.writeString(
            dir.resolve(String.format(Locale.ROOT, "page-%06d.json", i + 1)), KeCanonicalJson.canonicalize(page), StandardCharsets.UTF_8);
      }
      return pages.size();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The repository root (the directory holding {@code contracts/conformance}). */
  public static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/knowledge-engine.content-hash.v1.golden.json"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root (contracts/conformance)");
  }

  /** A shared golden file, parsed strictly. */
  public static JsonNode golden(String name) {
    try {
      return KeCanonicalJson.parseStrict(Files.readString(repoRoot().resolve("contracts/conformance").resolve(name), StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
