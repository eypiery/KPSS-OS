package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJsonException;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * The {@code src/main} (operator) adapter of {@link LegacyAuthoringSnapshotSource}: reads the snapshot pages the Core
 * exporter ({@code scripts/ke/export-authoring-snapshot.ts}, W5-E) wrote into an operator-supplied directory.
 *
 * <p><b>Directory layout:</b> every regular file whose name ends in {@code .json} is ONE page
 * ({@code KeGetAuthoringSnapshotResponse}), and the pages are read in ascending file-name order (the exporter writes
 * zero-padded names, e.g. {@code page-000001.json}). Each file is parsed STRICTLY (RFC 8259 grammar, duplicate member
 * names, lone surrogates, U+0000 and non-finite numbers rejected — {@link KeCanonicalJson#parseStrict(String)}), so the
 * values the importer hashes are exactly the values Core hashed.
 *
 * <p><b>Consistency:</b> on first use the whole directory is read once and checked: every page carries the same
 * watermark (otherwise the directory mixes two exports: {@code SNAPSHOT_STALE}), only the last page has
 * {@code nextCursor = null}, and a fingerprint of the content is fixed. The adapter issues its OWN cursors
 * ({@code file:<W>:<fingerprint>:<page>:<row>}) and honours {@code limit} by slicing a file page; a cursor for another
 * watermark or position is {@code INVALID_CURSOR}, a cursor whose watermark or fingerprint no longer matches the
 * directory (the export was replaced) is {@code SNAPSHOT_STALE}. The exporter's own {@code nextCursor} values are only
 * checked for presence — they are opaque to Spring.
 *
 * <p>Never opens a connection; reads files only.
 */
public final class FileLegacyAuthoringSnapshotSource implements LegacyAuthoringSnapshotSource {

  private static final String CURSOR_PREFIX = "file:";
  private static final long MAX_SAFE_INTEGER = 9_007_199_254_740_991L;

  private final Path directory;
  private Index index;

  public FileLegacyAuthoringSnapshotSource(Path directory) {
    this.directory = Objects.requireNonNull(directory, "directory");
  }

  /** A page file that is not a valid snapshot page. The import must stop: nothing from it is trusted. */
  public static final class SnapshotFormatException extends IllegalStateException {
    private static final long serialVersionUID = 1L;

    SnapshotFormatException(String message) {
      super(message);
    }

    SnapshotFormatException(String message, Throwable cause) {
      super(message, cause);
    }
  }

  private record Index(long watermark, String fingerprint, List<SnapshotPage> pages) {}

  @Override
  public synchronized SnapshotPage firstPage(int limit) {
    int bounded = checkLimit(limit);
    return slice(index(), 0, 0, bounded);
  }

  @Override
  public synchronized SnapshotPage nextPage(long watermark, String cursor, int limit) {
    int bounded = checkLimit(limit);
    if (cursor == null || !cursor.startsWith(CURSOR_PREFIX)) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "not a cursor of this source");
    }
    String[] parts = cursor.substring(CURSOR_PREFIX.length()).split(":", -1);
    long cursorWatermark;
    int page;
    int row;
    try {
      if (parts.length != 4) {
        throw new NumberFormatException("cursor shape");
      }
      cursorWatermark = Long.parseLong(parts[0]);
      page = Integer.parseInt(parts[2]);
      row = Integer.parseInt(parts[3]);
    } catch (NumberFormatException e) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "malformed cursor");
    }
    if (cursorWatermark != watermark) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "cursor was issued for another watermark");
    }
    Index idx = index();
    if (idx.watermark() != watermark || !idx.fingerprint().equals(parts[1])) {
      throw new SnapshotSourceException(
          KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE, "the export directory no longer holds the snapshot at watermark " + watermark);
    }
    if (page < 0 || page >= idx.pages().size() || row < 0 || row > idx.pages().get(page).rows().size()) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "cursor position is out of range");
    }
    return slice(idx, page, row, bounded);
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static int checkLimit(int limit) {
    if (limit < 1 || limit > SnapshotPage.MAX_ROWS) {
      throw new IllegalArgumentException("limit must be 1-" + SnapshotPage.MAX_ROWS);
    }
    return limit;
  }

  private static SnapshotPage slice(Index idx, int page, int row, int limit) {
    SnapshotPage file = idx.pages().get(page);
    int end = Math.min(file.rows().size(), row + limit);
    String next;
    if (end < file.rows().size()) {
      next = cursor(idx, page, end);
    } else if (page + 1 < idx.pages().size()) {
      next = cursor(idx, page + 1, 0);
    } else {
      next = null;
    }
    return new SnapshotPage(idx.watermark(), file.table(), file.tableRowOffset() + row, file.rows().subList(row, end), next);
  }

  private static String cursor(Index idx, int page, int row) {
    return CURSOR_PREFIX + idx.watermark() + ":" + idx.fingerprint() + ":" + page + ":" + row;
  }

  private Index index() {
    if (index == null) {
      index = load();
    }
    return index;
  }

  private Index load() {
    List<Path> files;
    try (Stream<Path> listing = Files.list(directory)) {
      files =
          listing
              .filter(Files::isRegularFile)
              .filter(p -> p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".json"))
              .sorted((a, b) -> a.getFileName().toString().compareTo(b.getFileName().toString()))
              .toList();
    } catch (IOException e) {
      throw new UncheckedIOException("cannot list the snapshot directory", e);
    }
    if (files.isEmpty()) {
      throw new SnapshotFormatException("the snapshot directory holds no page file");
    }
    List<SnapshotPage> pages = new ArrayList<>(files.size());
    StringBuilder digest = new StringBuilder();
    Long watermark = null;
    for (int i = 0; i < files.size(); i++) {
      Path file = files.get(i);
      String text;
      try {
        text = Files.readString(file, StandardCharsets.UTF_8);
      } catch (IOException e) {
        throw new SnapshotFormatException("cannot read page file " + file.getFileName() + " as UTF-8", e);
      }
      digest.append(file.getFileName()).append('\u0000').append(KeContentHash.sha256Hex(text)).append('\u0000');
      SnapshotPage page = parsePage(file.getFileName().toString(), text);
      boolean last = i == files.size() - 1;
      if (last != page.isLast()) {
        throw new SnapshotFormatException(
            "page file " + file.getFileName() + (last ? " is the last page but has a nextCursor" : " has no nextCursor but is not the last page"));
      }
      if (watermark == null) {
        watermark = page.watermark();
      } else if (watermark != page.watermark()) {
        throw new SnapshotSourceException(
            KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE, "the snapshot directory mixes pages of two watermarks");
      }
      pages.add(page);
    }
    String fingerprint = KeContentHash.sha256Hex(digest.toString()).substring(0, 16);
    return new Index(watermark, fingerprint, List.copyOf(pages));
  }

  /** Parses ONE page file strictly. Unknown top-level members are tolerated (tolerant reader). */
  static SnapshotPage parsePage(String name, String text) {
    JsonNode root;
    try {
      root = KeCanonicalJson.parseStrict(text);
    } catch (KeCanonicalJsonException e) {
      throw new SnapshotFormatException("page file " + name + " is not strict JSON (" + e.code() + ")", e);
    }
    if (!root.isObject()) {
      throw new SnapshotFormatException("page file " + name + " is not a JSON object");
    }
    long watermark = safeInteger(root.get("watermark"), name, "watermark");
    long offset = safeInteger(root.get("tableRowOffset"), name, "tableRowOffset");
    JsonNode tableNode = root.get("table");
    KeAuthoringTable table;
    try {
      table = KeAuthoringTable.fromWire(tableNode == null || !tableNode.isTextual() ? "" : tableNode.textValue());
    } catch (IllegalArgumentException e) {
      throw new SnapshotFormatException("page file " + name + " names no known snapshot table");
    }
    JsonNode rowsNode = root.get("rows");
    if (rowsNode == null || !rowsNode.isArray()) {
      throw new SnapshotFormatException("page file " + name + " has no rows array");
    }
    List<ObjectNode> rows = new ArrayList<>(rowsNode.size());
    for (JsonNode row : rowsNode) {
      if (!row.isObject()) {
        throw new SnapshotFormatException("page file " + name + " has a row that is not a JSON object");
      }
      rows.add((ObjectNode) row);
    }
    JsonNode cursorNode = root.get("nextCursor");
    if (cursorNode == null || !(cursorNode.isNull() || cursorNode.isTextual())) {
      throw new SnapshotFormatException("page file " + name + " has no nextCursor (string or null)");
    }
    try {
      return new SnapshotPage(watermark, table, offset, rows, cursorNode.isNull() ? null : cursorNode.textValue());
    } catch (IllegalArgumentException e) {
      throw new SnapshotFormatException("page file " + name + " is not a valid snapshot page: " + e.getMessage(), e);
    }
  }

  private static long safeInteger(JsonNode node, String name, String field) {
    if (node == null || !node.isNumber()) {
      throw new SnapshotFormatException("page file " + name + " has no numeric " + field);
    }
    double value = node.doubleValue();
    if (value < 0 || value > MAX_SAFE_INTEGER || value != Math.rint(value)) {
      throw new SnapshotFormatException("page file " + name + " has an invalid " + field);
    }
    return (long) value;
  }
}
