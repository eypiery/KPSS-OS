package dev.kpssos.platform.knowledgeengine.application.review;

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
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Consumer;

/**
 * The committed W5-G2 review / validation / governance op fixture corpus ({@code w5g2/ke-op-fixture-corpus.json}) — REAL
 * Core facts recorded by {@code services/spring-platform/scripts/generate-ke-op-fixture-corpus.ts --corpus=w5g2}
 * against a fresh local PostgreSQL 17 — and the helpers that load its pre-op state (incl. the {@code validation_rule}
 * registry) into a provisioned Spring mirror the way a W5-F backfill would, and tamper with a recorded fact.
 */
final class W5g2Corpus {

  static final String RESOURCE = "/w5g2/ke-op-fixture-corpus.json";
  static final Instant MIGRATION_TIME = Instant.parse("2026-11-02T00:00:00.000000Z");
  static final String ROLE_SOURCE = RoleGrantMirror.sourceFor(0);
  static final Set<KeAuthoringTable> FINAL_ROWS_EXCLUDED =
      Set.of(KeAuthoringTable.ValidationRule, KeAuthoringTable.StaleDependencyQueue, KeAuthoringTable.ProfileRoleAssignment);

  private static final ObjectMapper JSON = new ObjectMapper();

  final JsonNode root;

  private W5g2Corpus(JsonNode root) {
    this.root = root;
  }

  static W5g2Corpus load() {
    try (InputStream in = W5g2Corpus.class.getResourceAsStream(RESOURCE)) {
      if (in == null) {
        throw new IllegalStateException(RESOURCE + " is missing");
      }
      return new W5g2Corpus(JSON.readTree(in));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The facts in sequence order (canonical envelope JSON text). */
  List<String> factTexts() {
    List<String> out = new ArrayList<>();
    root.get("facts").forEach(f -> out.add(KeCanonicalJson.canonicalize(f)));
    return out;
  }

  List<LegacyMutationFact> facts() {
    return factTexts().stream().map(LegacyMutationFact::parse).toList();
  }

  /** The seeded {@code validation_rule} registry rows, as {@link ValidationRuleRegistry.Rule}s by id. */
  Map<String, ValidationRuleRegistry.Rule> registry() {
    Map<String, ValidationRuleRegistry.Rule> out = new HashMap<>();
    for (JsonNode s : root.get("seed")) {
      if ("validation_rule".equals(s.get("table").asText())) {
        JsonNode r = s.get("row");
        out.put(
            r.get("val_id").asText(),
            new ValidationRuleRegistry.Rule(
                r.get("val_id").asText(), r.get("source_code").asText(), r.get("level").asText(), r.get("category").asText(), r.get("overridable").asBoolean()));
      }
    }
    return out;
  }

  /** {@code table → (canonical key → row hash)} of Core's end state, over the recorded tables. */
  Map<KeAuthoringTable, Map<String, String>> finalRows() {
    Map<KeAuthoringTable, Map<String, String>> out = new TreeMap<>();
    for (JsonNode r : root.get("finalRows")) {
      out.computeIfAbsent(KeAuthoringTable.fromWire(r.get("table").asText()), t -> new TreeMap<>()).put(r.get("key").asText(), r.get("hash").asText());
    }
    return out;
  }

  /** The Spring mirror's rows in the same shape (every mirror table except the excluded ones). */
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
   * Loads the pre-op state through the import-only backfill role (the seed rows in FK order — the registry included —,
   * the role snapshot and the MIGRATION_BASELINE of every seeded artifact), like a W5-F backfill at watermark 0.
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
    BaselinePublicationService.BaselineContext ctx = new BaselinePublicationService.BaselineContext(0, MIGRATION_TIME, "w5g2-baseline");
    List<BaselinePublicationService.Outcome> outcomes = new ArrayList<>();
    for (KeArtifactKind kind : KeArtifactKind.values()) {
      for (UUID id : baseline.artifactIds(kind, null, 1000)) {
        outcomes.add(baseline.publish(kind, id, ctx));
      }
    }
    return outcomes;
  }

  /** A recorded fact with its envelope edited (e.g. a forged hash, actor, input or generated value). */
  static LegacyMutationFact tampered(String factText, Consumer<ObjectNode> editPayload) {
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(factText).deepCopy();
    editPayload.accept((ObjectNode) envelope.get("payload"));
    return LegacyMutationFact.of(envelope);
  }

  /** {@link #tampered} with only {@code payload.input} edited. */
  static LegacyMutationFact withInput(String factText, Consumer<ObjectNode> editInput) {
    return tampered(factText, p -> editInput.accept((ObjectNode) p.get("input")));
  }

  /** {@link #tampered} with only {@code payload.generated} edited. */
  static LegacyMutationFact withGenerated(String factText, Consumer<ObjectNode> editGenerated) {
    return tampered(factText, p -> editGenerated.accept((ObjectNode) p.get("generated")));
  }

  /** {@link #tampered} with a different actor ({@code payload.actor}). */
  static LegacyMutationFact withActor(String factText, UUID userId, String role) {
    return tampered(
        factText,
        p -> {
          ObjectNode actor = (ObjectNode) p.get("actor");
          actor.put("userId", userId.toString());
          actor.put("role", role);
        });
  }
}
