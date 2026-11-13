package dev.kpssos.platform.knowledgeengine.shadow;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.backfill.RoleGrantMirror;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.publication.BaselinePublicationService;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * Test-only access to the committed REAL Core op fixture corpora ({@code w5g1/ke-op-fixture-corpus.json} — the graph
 * ops — and {@code w5g2/ke-op-fixture-corpus.json} — all ten review / validation / governance ops, the graph ops their
 * scenario needs and three unresolved-actor facts, over a seed that carries the {@code validation_rule} registry), and
 * the helpers that load a corpus' pre-op state into a provisioned Spring mirror the way a W5-F backfill at watermark 0
 * would. The W5-G corpus classes are package-private to their slices, so W5-H reads the same committed resources here.
 */
public final class KeShadowCorpus {

  public static final String W5G1 = "/w5g1/ke-op-fixture-corpus.json";
  public static final String W5G2 = "/w5g2/ke-op-fixture-corpus.json";
  public static final Instant MIGRATION_TIME = Instant.parse("2026-11-02T00:00:00.000000Z");

  /** Tables whose end state the corpus does not record (registry, stale queue, role pseudo-table). */
  static final Set<KeAuthoringTable> FINAL_ROWS_EXCLUDED =
      Set.of(KeAuthoringTable.ValidationRule, KeAuthoringTable.StaleDependencyQueue, KeAuthoringTable.ProfileRoleAssignment);

  private static final ObjectMapper JSON = new ObjectMapper();

  private final JsonNode root;

  private KeShadowCorpus(JsonNode root) {
    this.root = root;
  }

  public static KeShadowCorpus load(String resource) {
    try (InputStream in = KeShadowCorpus.class.getResourceAsStream(resource)) {
      if (in == null) {
        throw new IllegalStateException(resource + " is missing");
      }
      return new KeShadowCorpus(JSON.readTree(in));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The facts in sequence order (canonical envelope JSON text — what the Core relay writes as canonical_envelope). */
  public List<String> factTexts() {
    List<String> out = new ArrayList<>();
    root.get("facts").forEach(f -> out.add(KeCanonicalJson.canonicalize(f)));
    return out;
  }

  public List<LegacyMutationFact> facts() {
    return factTexts().stream().map(LegacyMutationFact::parse).toList();
  }

  /** The seed rows of one table (canonical JSON text). */
  public List<String> seedRows(KeAuthoringTable table) {
    List<String> out = new ArrayList<>();
    for (JsonNode s : root.get("seed")) {
      if (table.wireValue().equals(s.get("table").asText())) {
        out.add(KeCanonicalJson.canonicalize(s.get("row")));
      }
    }
    return out;
  }

  /** {@code table → (canonical key → row hash)} of Core's end state. */
  public Map<KeAuthoringTable, Map<String, String>> finalRows() {
    Map<KeAuthoringTable, Map<String, String>> out = new TreeMap<>();
    for (JsonNode r : root.get("finalRows")) {
      out.computeIfAbsent(KeAuthoringTable.fromWire(r.get("table").asText()), t -> new TreeMap<>()).put(r.get("key").asText(), r.get("hash").asText());
    }
    return out;
  }

  /** The Spring mirror's rows in the same shape. */
  public static Map<KeAuthoringTable, Map<String, String>> mirrorRows(AuthoringMirrorStore store) {
    Map<KeAuthoringTable, Map<String, String>> out = new TreeMap<>();
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      if (FINAL_ROWS_EXCLUDED.contains(table)) {
        continue;
      }
      for (ObjectNode row : store.readAll(table)) {
        out.computeIfAbsent(table, t -> new TreeMap<>()).put(AuthoringSnapshotTables.rowKey(table, row), AuthoringSnapshotTables.rowHash(row));
      }
    }
    return out;
  }

  /**
   * Loads the pre-op state through the import-only backfill role: the seed rows in FK order, the role snapshot and the
   * MIGRATION_BASELINE of every seeded artifact (like a W5-F backfill at watermark 0), plus any {@code extraSeed} rows
   * (e.g. another corpus' {@code validation_rule} registry).
   */
  public void loadBaseline(ContextBoundDataSource backfill, Map<KeAuthoringTable, List<String>> extraSeed) {
    AuthoringMirrorStore store = new AuthoringMirrorStore(backfill.jdbc());
    for (JsonNode s : root.get("seed")) {
      KeAuthoringTable table = KeAuthoringTable.fromWire(s.get("table").asText());
      if (!store.insertIfAbsent(table, KeCanonicalJson.canonicalize(s.get("row")))) {
        throw new IllegalStateException("seed row already present: " + table.wireValue());
      }
    }
    extraSeed.forEach((table, rows) -> rows.forEach(row -> store.insertIfAbsent(table, row)));
    RoleGrantMirror roles = new RoleGrantMirror(backfill.jdbc());
    for (JsonNode g : root.get("roleGrants")) {
      roles.insertIfAbsent(UUID.fromString(g.get("userId").asText()), g.get("role").asText(), RoleGrantMirror.sourceFor(0), MIGRATION_TIME);
    }
    BaselinePublicationService baseline = new BaselinePublicationService(backfill.jdbc(), new OutboxStore(backfill.jdbc(), JSON));
    BaselinePublicationService.BaselineContext ctx = new BaselinePublicationService.BaselineContext(0, MIGRATION_TIME, "w5h-baseline");
    for (KeArtifactKind kind : KeArtifactKind.values()) {
      for (UUID id : baseline.artifactIds(kind, null, 1000)) {
        baseline.publish(kind, id, ctx);
      }
    }
  }

  public void loadBaseline(ContextBoundDataSource backfill) {
    loadBaseline(backfill, Map.of());
  }

  /** The role snapshot ({@code profile_role_assignment} pseudo-table rows {@code {user_id, role}}) of the corpus. */
  public List<ObjectNode> roleRows() {
    List<ObjectNode> out = new ArrayList<>();
    for (JsonNode g : root.get("roleGrants")) {
      ObjectNode row = JSON.createObjectNode();
      row.put("user_id", g.get("userId").asText());
      row.put("role", g.get("role").asText());
      out.add(row);
    }
    return out;
  }

  /** A recorded fact text with its payload edited (canonical text). */
  public static String tamperedText(String factText, Consumer<ObjectNode> editPayload) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(factText).deepCopy();
    editPayload.accept((ObjectNode) envelope.get("payload"));
    return KeCanonicalJson.canonicalize(envelope);
  }

  /** The recorded fact text with its first effect's post-state hash forged. */
  public static String forgedHash(String factText) {
    return tamperedText(factText, p -> ((ObjectNode) p.get("effects").get(0)).put("postStateHash", "f".repeat(64)));
  }
}
