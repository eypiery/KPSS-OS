package dev.kpssos.platform.app.it;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * W5-W test support: lays the committed W5-F synthetic Core snapshot ({@code
 * platform-knowledge-engine/src/test/resources/w5f/fixture-snapshot.json}, synthetic identifiers only) out as
 * exporter-shaped page files (one page per table here, every table emitted, {@code nextCursor = null} on the last page),
 * exactly the layout the operator backfill reads (window decision W3-6).
 *
 * <p>Fixture facts the AppITs rely on: watermark 7; concept {@code ...c0001} published (usable), {@code ...c0002}
 * published but redirected to c0001, {@code ...c0003} deprecated, {@code ...c0004} draft.
 */
final class KnowledgeEngineSnapshotPages {

  static final long WATERMARK = 7;
  static final String USABLE = "00000000-0000-4000-8000-0000000c0001";
  static final String REDIRECTED = "00000000-0000-4000-8000-0000000c0002";
  static final String DEPRECATED = "00000000-0000-4000-8000-0000000c0003";
  static final String DRAFT = "00000000-0000-4000-8000-0000000c0004";

  private KnowledgeEngineSnapshotPages() {}

  /** Writes the fixture snapshot as page files into a new temporary directory and returns it. */
  static Path writeFixture() {
    try {
      Path dir = Files.createTempDirectory("w5w-ke-snapshot-");
      JsonNode root = KeCanonicalJson.parseStrict(Files.readString(fixtureFile(), StandardCharsets.UTF_8));
      long watermark = root.get("watermark").asLong();
      if (watermark != WATERMARK) {
        throw new IllegalStateException("the W5-F fixture watermark changed; update the W5-W AppITs");
      }
      List<ObjectNode> pages = new ArrayList<>();
      for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
        ObjectNode page = JsonNodeFactory.instance.objectNode();
        page.put("watermark", watermark);
        page.put("table", table.wireValue());
        page.put("tableRowOffset", 0);
        ArrayNode rows = page.putArray("rows");
        root.get("tables").get(table.wireValue()).forEach(rows::add);
        pages.add(page);
      }
      for (int i = 0; i < pages.size(); i++) {
        ObjectNode page = pages.get(i);
        if (i + 1 < pages.size()) {
          page.put("nextCursor", "c:" + watermark + ":" + pages.get(i + 1).get("table").asText() + ":0");
        } else {
          page.putNull("nextCursor");
        }
        Files.writeString(dir.resolve(String.format(Locale.ROOT, "page-%06d.json", i + 1)), KeCanonicalJson.canonicalize(page), StandardCharsets.UTF_8);
      }
      return dir;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static Path fixtureFile() {
    Path rel = Path.of("platform-knowledge-engine", "src", "test", "resources", "w5f", "fixture-snapshot.json");
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      for (Path candidate : new Path[] {dir.resolve(rel), dir.resolve("services").resolve("spring-platform").resolve(rel)}) {
        if (Files.isRegularFile(candidate)) {
          return candidate;
        }
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the W5-F fixture snapshot");
  }
}
