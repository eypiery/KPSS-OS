package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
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

/**
 * The committed W5-G1 graph-op fixture corpus ({@code w5g1/ke-op-fixture-corpus.json}) — REAL Core facts recorded by
 * {@code services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts} against a fresh local PostgreSQL 17 — and
 * the helpers that load its pre-op state into a provisioned Spring mirror the way a W5-F backfill would.
 */
final class W5g1Corpus {

  static final String RESOURCE = "/w5g1/ke-op-fixture-corpus.json";
  static final Instant MIGRATION_TIME = Instant.parse("2026-11-02T00:00:00.000000Z");
  static final String ROLE_SOURCE = RoleGrantMirror.sourceFor(0);
  static final Set<KeAuthoringTable> FINAL_ROWS_EXCLUDED =
      Set.of(KeAuthoringTable.ValidationRule, KeAuthoringTable.StaleDependencyQueue, KeAuthoringTable.ProfileRoleAssignment);

  private static final ObjectMapper JSON = new ObjectMapper();

  final JsonNode root;

  private W5g1Corpus(JsonNode root) {
    this.root = root;
  }

  static W5g1Corpus load() {
    try (InputStream in = W5g1Corpus.class.getResourceAsStream(RESOURCE)) {
      if (in == null) {
        throw new IllegalStateException(RESOURCE + " is missing");
      }
      return new W5g1Corpus(JSON.readTree(in));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The facts in sequence order, as recorded (envelope JSON text). */
  List<String> factTexts() {
    List<String> out = new ArrayList<>();
    root.get("facts").forEach(f -> out.add(KeCanonicalJson.canonicalize(f)));
    return out;
  }

  List<LegacyMutationFact> facts() {
    return factTexts().stream().map(LegacyMutationFact::parse).toList();
  }

  /** {@code table → (canonical key → row hash)} of Core's end state, over the recorded tables. */
  Map<KeAuthoringTable, Map<String, String>> finalRows() {
    Map<KeAuthoringTable, Map<String, String>> out = new TreeMap<>();
    for (JsonNode r : root.get("finalRows")) {
      out.computeIfAbsent(KeAuthoringTable.fromWire(r.get("table").asText()), t -> new TreeMap<>()).put(r.get("key").asText(), r.get("hash").asText());
    }
    return out;
  }

  /** The Spring mirror's current rows in the same shape (every mirror table except the excluded ones). */
  static Map<KeAuthoringTable, Map<String, String>> mirrorRows(AuthoringMirrorStore store) {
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
   * Loads the corpus's pre-op state through the import-only backfill role, exactly like a W5-F backfill at watermark 0:
   * the seed rows (FK order), the role snapshot, and the MIGRATION_BASELINE of every seeded artifact.
   *
   * @return the baseline outcomes
   */
  List<BaselinePublicationService.Outcome> loadBaseline(ContextBoundDataSource backfill) {
    AuthoringMirrorStore store = new AuthoringMirrorStore(backfill.jdbc());
    for (JsonNode s : root.get("seed")) {
      KeAuthoringTable table = KeAuthoringTable.fromWire(s.get("table").asText());
      if (!store.insertIfAbsent(table, KeCanonicalJson.canonicalize(s.get("row")))) {
        throw new IllegalStateException("seed row already present: " + table.wireValue());
      }
    }
    RoleGrantMirror roles = new RoleGrantMirror(backfill.jdbc());
    for (JsonNode g : root.get("roleGrants")) {
      roles.insertIfAbsent(UUID.fromString(g.get("userId").asText()), g.get("role").asText(), ROLE_SOURCE, MIGRATION_TIME);
    }
    BaselinePublicationService baseline = new BaselinePublicationService(backfill.jdbc(), new OutboxStore(backfill.jdbc(), JSON));
    BaselinePublicationService.BaselineContext ctx = new BaselinePublicationService.BaselineContext(0, MIGRATION_TIME, "w5g1-baseline");
    List<BaselinePublicationService.Outcome> outcomes = new ArrayList<>();
    for (KeArtifactKind kind : KeArtifactKind.values()) {
      for (UUID id : baseline.artifactIds(kind, null, 1000)) {
        outcomes.add(baseline.publish(kind, id, ctx));
      }
    }
    return outcomes;
  }
}
