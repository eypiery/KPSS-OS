package dev.kpssos.platform.learning.parity;

import dev.kpssos.platform.learning.persistence.CanonicalJson;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.TreeMap;

/**
 * W7-K — the reconciliation's own digests on top of W7-E's canonical mirror form ({@code
 * persistence.CanonicalMirrorForm}, the one input of every {@code row_sha256} and baseline evidence payload digest, T19).
 * Mirrored byte for byte by {@code src/lib/migration/learning/expected-learning-state.ts}.
 */
public final class ParityDigests {

  private ParityDigests() {}

  /**
   * The per-user checksum of one dataset: SHA-256 of the canonical JSON object {@code {legacyRef: rowSha256}} with the
   * refs in UTF-16 code-unit order ({@link String#compareTo}, = the JavaScript default sort).
   */
  public static String datasetChecksum(Map<String, String> rowShaByRef) {
    return CanonicalJson.sha256(CanonicalJson.write(new TreeMap<>(rowShaByRef)));
  }

  /** One review of an item's sequence: its order keys and its canonical row digest. */
  public record ReviewEntry(String srItemId, String reviewedAt, String id, String rowSha256) {
    public ReviewEntry {
      Objects.requireNonNull(srItemId, "srItemId");
      Objects.requireNonNull(reviewedAt, "reviewedAt");
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(rowSha256, "rowSha256");
    }
  }

  /**
   * The per-item review-sequence hashes (§M18.2): per {@code sr_items} id with at least one review, SHA-256 of the
   * canonical JSON array of its reviews' row digests ordered by {@code reviewed_at} token, then {@code id} text. The
   * fixed-width token orders as PostgreSQL for years 0001-9999; the {@code UNREPRESENTABLE} token sorts by its text on
   * both sides alike.
   */
  public static SortedMap<String, String> reviewSequences(List<ReviewEntry> reviews) {
    TreeMap<String, List<ReviewEntry>> byItem = new TreeMap<>();
    for (ReviewEntry e : reviews) byItem.computeIfAbsent(e.srItemId(), k -> new ArrayList<>()).add(e);
    TreeMap<String, String> out = new TreeMap<>();
    for (Map.Entry<String, List<ReviewEntry>> e : byItem.entrySet()) {
      List<ReviewEntry> ordered = new ArrayList<>(e.getValue());
      ordered.sort(Comparator.comparing(ReviewEntry::reviewedAt).thenComparing(ReviewEntry::id));
      List<Object> shas = new ArrayList<>();
      for (ReviewEntry r : ordered) shas.add(r.rowSha256());
      out.put(e.getKey(), CanonicalJson.sha256(CanonicalJson.write(shas)));
    }
    return out;
  }

  /** SHA-256 hex of the UTF-8 bytes of {@code text}. */
  public static String sha256(String text) {
    return CanonicalJson.sha256(text);
  }

  /** The canonical JSON of a plain value (insertion-ordered maps). */
  public static String json(Object value) {
    return CanonicalJson.write(value);
  }
}
