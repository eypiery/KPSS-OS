package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.BlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.ConceptInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactNodeInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.FactRefInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageBlockInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PageInput;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PublishedBody;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.QuizMemberInput;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Builds the PUBLISHED body of a Core artifact from the Core authoring SNAPSHOT rows at W — the in-memory twin of
 * {@code publication.MirrorArtifactReader} (which reads the same inputs from the Spring mirror tables). The reconciler
 * hashes it and compares it with the artifact's latest Spring ContentVersion, so this check never trusts a Spring row.
 *
 * <p>Published at W means: a concept / block / page whose status is {@code published}, a fact node whose
 * {@code latest_published_version} is set (Core has no fact-node status column, brief §7 W3-5).
 */
final class KeSnapshotArtifactReader {

  private final Map<KeAuthoringTable, Map<String, ObjectNode>> tables;
  private final Map<KeAuthoringTable, Map<String, Map<String, List<ObjectNode>>>> groups = new EnumMap<>(KeAuthoringTable.class);

  /** @param tables the snapshot rows: table → canonical key → row (row encoding) */
  KeSnapshotArtifactReader(Map<KeAuthoringTable, Map<String, ObjectNode>> tables) {
    this.tables = tables;
  }

  /** The ids (lowercase uuid text) of every artifact of {@code kind} that is published at W, in id order. */
  List<String> publishedIds(KeArtifactKind kind) {
    List<String> out = new ArrayList<>();
    for (ObjectNode row : rows(table(kind))) {
      if (isPublished(kind, row)) {
        out.add(row.get("id").asText());
      }
    }
    out.sort(String::compareTo);
    return out;
  }

  /**
   * The body of a published artifact built exactly like the Spring publication builds it.
   *
   * @throws IllegalArgumentException when the snapshot rows do not form a valid published body
   */
  PublishedBody build(KeArtifactKind kind, String id) {
    ObjectNode row = header(kind, id).orElseThrow(() -> new IllegalArgumentException("not in the snapshot"));
    UUID uuid = UUID.fromString(id);
    return switch (kind) {
      case Concept ->
          PublishedBodyBuilder.concept(
              new ConceptInput(
                  uuid,
                  text(row, "canonical_name"),
                  text(row, "short_definition"),
                  text(row, "subject"),
                  group(KeAuthoringTable.ConceptAlias, "concept_id", id).stream().map(r -> text(r, "alias")).toList(),
                  group(KeAuthoringTable.ConceptRedirect, "from_concept_id", id).stream()
                      .findFirst()
                      .map(r -> UUID.fromString(text(r, "to_concept_id")))
                      .orElse(null)));
      case FactNode -> {
        String version = text(row, "latest_published_version");
        ObjectNode v = versionRow(KeAuthoringTable.FactNodeVersion, "fact_node_id", id, version);
        yield PublishedBodyBuilder.factNode(
            new FactNodeInput(uuid, UUID.fromString(text(row, "concept_id")), text(row, "volatility_tier"), version, text(v, "canonical_value")));
      }
      case Block -> {
        String version = text(row, "latest_published_version");
        ObjectNode v = versionRow(KeAuthoringTable.BlockVersion, "block_id", id, version);
        String supports = text(row, "supports_ref");
        yield PublishedBodyBuilder.block(
            new BlockInput(
                uuid,
                text(row, "type"),
                text(row, "plane"),
                text(row, "subject"),
                text(row, "scope"),
                supports == null ? null : UUID.fromString(supports),
                version,
                v.get("body"),
                uuids(KeAuthoringTable.BlockLearningObjective, "block_id", id, "learning_objective_id"),
                uuids(KeAuthoringTable.BlockConcept, "block_id", id, "concept_id"),
                group(KeAuthoringTable.BlockFactRef, "block_id", id).stream()
                    .map(r -> new FactRefInput(UUID.fromString(text(r, "fact_node_id")), text(r, "resolution_mode")))
                    .toList(),
                group(KeAuthoringTable.QuizAssessment, "quiz_block_id", id).stream()
                    .map(r -> new QuizMemberInput(UUID.fromString(text(r, "assessment_block_id")), r.get("position").asInt()))
                    .toList()));
      }
      case Page ->
          PublishedBodyBuilder.page(
              new PageInput(
                  uuid,
                  text(row, "scope"),
                  uuids(KeAuthoringTable.PageLearningObjective, "page_id", id, "learning_objective_id"),
                  group(KeAuthoringTable.PageBlock, "page_id", id).stream()
                      .map(
                          r ->
                              new PageBlockInput(
                                  r.get("position").asInt(),
                                  UUID.fromString(text(r, "block_id")),
                                  text(r, "block_version"),
                                  text(r, "resolution_mode")))
                      .toList()));
    };
  }

  // -------------------------------------------------------------------------------------------------------------------

  private static boolean isPublished(KeArtifactKind kind, ObjectNode row) {
    return switch (kind) {
      case Concept -> "published".equals(text(row, "lifecycle_status"));
      case FactNode -> text(row, "latest_published_version") != null;
      case Block, Page -> "published".equals(text(row, "status"));
    };
  }

  private Optional<ObjectNode> header(KeArtifactKind kind, String id) {
    ObjectNode key = JsonNodeFactory.instance.objectNode().put("id", id);
    return Optional.ofNullable(tables.getOrDefault(table(kind), Map.of()).get(KeCanonicalJson.canonicalize(key)));
  }

  private ObjectNode versionRow(KeAuthoringTable table, String column, String id, String version) {
    if (version == null) {
      throw new IllegalArgumentException("a published " + table.wireValue() + " pointer is missing");
    }
    return group(table, column, id).stream()
        .filter(r -> version.equals(text(r, "version")))
        .findFirst()
        .orElseThrow(() -> new IllegalArgumentException("the published " + table.wireValue() + " row is missing"));
  }

  private List<UUID> uuids(KeAuthoringTable table, String column, String id, String valueColumn) {
    return group(table, column, id).stream().map(r -> UUID.fromString(text(r, valueColumn))).toList();
  }

  private List<ObjectNode> group(KeAuthoringTable table, String column, String id) {
    return groups
        .computeIfAbsent(table, t -> new HashMap<>())
        .computeIfAbsent(
            column,
            c -> {
              Map<String, List<ObjectNode>> byValue = new HashMap<>();
              for (ObjectNode row : rows(table)) {
                String value = text(row, c);
                if (value != null) {
                  byValue.computeIfAbsent(value, v -> new ArrayList<>()).add(row);
                }
              }
              return byValue;
            })
        .getOrDefault(id, List.of());
  }

  private List<ObjectNode> rows(KeAuthoringTable table) {
    return List.copyOf(tables.getOrDefault(table, Map.of()).values());
  }

  private static String text(JsonNode row, String column) {
    JsonNode value = row.get(column);
    return value == null || value.isNull() ? null : value.asText();
  }

  private static KeAuthoringTable table(KeArtifactKind kind) {
    return switch (kind) {
      case Concept -> KeAuthoringTable.Concept;
      case FactNode -> KeAuthoringTable.FactNode;
      case Block -> KeAuthoringTable.Block;
      case Page -> KeAuthoringTable.Page;
    };
  }
}
