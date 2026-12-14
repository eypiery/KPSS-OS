package dev.kpssos.platform.app.assessment.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;

/**
 * W9-C's committed 3-page keyset golden ({@value #PAGES_GOLDEN}, WAVE9 §4 W9-C "for W9-H's stub"), read UNCHANGED.
 * The page bodies are located structurally — every JSON object whose key set is exactly {@code {users,
 * nextAfterUserId}}, in document order — so this helper does not depend on the golden's envelope layout. A missing file
 * or fewer than one page FAILS (never skips): until W9-C's registry commit lands, tests that use it are red by design.
 */
final class W9hGoldenPages {

  private W9hGoldenPages() {}

  static final String PAGES_GOLDEN = "contracts/conformance/assessment.get-historical-results-baseline.pages.v1.golden.json";

  private static final Set<String> PAGE_KEYS = Set.of("users", "nextAfterUserId");

  static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) {
        return dir;
      }
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }

  /** The page bodies of the golden, in document order (each re-serialized byte-exactly from its parsed node). */
  static List<JsonNode> pages(ObjectMapper json) {
    Path file = repoRoot().resolve(PAGES_GOLDEN);
    if (!Files.isRegularFile(file)) {
      throw new IllegalStateException("required W9-C golden missing: " + PAGES_GOLDEN + " (W9-C registry commit not landed)");
    }
    JsonNode root;
    try {
      root = json.readTree(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    List<JsonNode> pages = new ArrayList<>();
    collect(root, pages);
    if (pages.isEmpty()) throw new IllegalStateException("the W9-C pages golden holds no {users, nextAfterUserId} page");
    return pages;
  }

  private static void collect(JsonNode node, List<JsonNode> out) {
    if (node.isObject()) {
      Set<String> keys = new java.util.HashSet<>();
      node.fieldNames().forEachRemaining(keys::add);
      if (keys.equals(PAGE_KEYS)) {
        out.add(node);
        return;
      }
      for (Iterator<JsonNode> it = node.elements(); it.hasNext(); ) collect(it.next(), out);
    } else if (node.isArray()) {
      for (JsonNode child : node) collect(child, out);
    }
  }

  /** The limit the golden was paged with: the size of its first page (a full page whenever a cursor follows). */
  static int limit(List<JsonNode> pages) {
    return Math.max(1, pages.get(0).get("users").size());
  }
}
