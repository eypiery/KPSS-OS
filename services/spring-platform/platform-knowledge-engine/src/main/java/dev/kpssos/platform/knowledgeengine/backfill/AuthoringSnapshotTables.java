package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * The closed snapshot table list of {@code knowledge-engine.get-authoring-snapshot.v1} (W5-C) as the Spring importer
 * reads it: the 32 tables in PAGE (foreign-key) order — exactly the generated {@link KeAuthoringTable} order — with the
 * key columns that identify a row ({@code KE_AUTHORING_TABLE_KEY_COLUMNS} in
 * {@code packages/contracts/src/knowledge-engine-contracts.ts}; pinned against the snapshot golden by
 * {@code AuthoringSnapshotTablesTest}).
 *
 * <p>Also the two canonical row functions every runtime shares: the row KEY ({@code effects[].key}: the RFC 8785
 * canonical JSON of the key-column object) and the row HASH ({@code effects[].postStateHash}, reconciliation: sha256 of
 * the canonical JSON of the whole row in the ROW ENCODING).
 */
public final class AuthoringSnapshotTables {

  private static final Map<KeAuthoringTable, List<String>> KEY_COLUMNS = new EnumMap<>(KeAuthoringTable.class);

  static {
    KEY_COLUMNS.put(KeAuthoringTable.Concept, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ConceptAlias, List.of("concept_id", "alias"));
    KEY_COLUMNS.put(KeAuthoringTable.ConceptRedirect, List.of("from_concept_id"));
    KEY_COLUMNS.put(KeAuthoringTable.ConceptLifecycleEvent, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.LearningObjective, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.FactNode, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.FactNodeVersion, List.of("fact_node_id", "version"));
    KEY_COLUMNS.put(KeAuthoringTable.Block, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.BlockVersion, List.of("block_id", "version"));
    KEY_COLUMNS.put(KeAuthoringTable.BlockLearningObjective, List.of("block_id", "learning_objective_id"));
    KEY_COLUMNS.put(KeAuthoringTable.BlockConcept, List.of("block_id", "concept_id"));
    KEY_COLUMNS.put(KeAuthoringTable.BlockFactRef, List.of("block_id", "fact_node_id"));
    KEY_COLUMNS.put(KeAuthoringTable.Page, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.PageLearningObjective, List.of("page_id", "learning_objective_id"));
    KEY_COLUMNS.put(KeAuthoringTable.PageBlock, List.of("page_id", "position"));
    KEY_COLUMNS.put(KeAuthoringTable.QuizAssessment, List.of("quiz_block_id", "assessment_block_id"));
    KEY_COLUMNS.put(KeAuthoringTable.Edge, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.DerivedSource, List.of("derived_block_id", "source_block_id"));
    KEY_COLUMNS.put(KeAuthoringTable.GlossaryEntry, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ReviewRecord, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ValidationRule, List.of("val_id"));
    KEY_COLUMNS.put(KeAuthoringTable.ValidationResult, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.Rfc, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.Adr, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ExceptionRecord, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.OverrideRecord, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.AuditLog, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.GovernanceEvent, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.StaleDependencyQueue, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.DuplicateCheck, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ContentHealthMetric, List.of("id"));
    KEY_COLUMNS.put(KeAuthoringTable.ProfileRoleAssignment, List.of("user_id"));
    if (KEY_COLUMNS.size() != KeAuthoringTable.values().length) {
      throw new IllegalStateException("every snapshot table needs its key columns");
    }
  }

  /** The role mirror pseudo-table: imported into {@code knowledge_engine_role_grant}, never mirrored 1:1. */
  public static final KeAuthoringTable ROLE_MIRROR = KeAuthoringTable.ProfileRoleAssignment;

  /** The only table whose rows reference rows of the SAME table ({@code block.supports_ref}). */
  public static final KeAuthoringTable SELF_REFERENCING = KeAuthoringTable.Block;

  private AuthoringSnapshotTables() {}

  /** The 32 tables in snapshot page order. */
  public static List<KeAuthoringTable> order() {
    return List.of(KeAuthoringTable.values());
  }

  /** The table following {@code table} in page order, or {@code null} after the last one. */
  public static KeAuthoringTable next(KeAuthoringTable table) {
    int index = table.ordinal() + 1;
    return index < KeAuthoringTable.values().length ? KeAuthoringTable.values()[index] : null;
  }

  /** The first table of every snapshot. */
  public static KeAuthoringTable first() {
    return KeAuthoringTable.values()[0];
  }

  /** The last table of every snapshot (its last page carries {@code nextCursor = null}). */
  public static KeAuthoringTable last() {
    KeAuthoringTable[] all = KeAuthoringTable.values();
    return all[all.length - 1];
  }

  /** The key columns of one table. */
  public static List<String> keyColumns(KeAuthoringTable table) {
    return KEY_COLUMNS.get(table);
  }

  /** True for the 31 tables mirrored 1:1 into {@code knowledge_engine.<same name>}. */
  public static boolean isMirrorTable(KeAuthoringTable table) {
    return table != ROLE_MIRROR;
  }

  /**
   * The canonical row key ({@code effects[].key}): the RFC 8785 canonical JSON of {@code {keyColumn: value}}.
   *
   * @throws IllegalArgumentException when a key column is missing or is neither a string nor a number
   */
  public static String rowKey(KeAuthoringTable table, JsonNode row) {
    return KeCanonicalJson.canonicalize(keyObject(table, row));
  }

  /** The key-column object of one row (see {@link #rowKey}). */
  public static ObjectNode keyObject(KeAuthoringTable table, JsonNode row) {
    if (row == null || !row.isObject()) {
      throw new IllegalArgumentException(table.wireValue() + " row is not a JSON object");
    }
    ObjectNode key = JsonNodeFactory.instance.objectNode();
    for (String column : keyColumns(table)) {
      JsonNode value = row.get(column);
      if (value == null || !(value.isTextual() || value.isNumber())) {
        throw new IllegalArgumentException(table.wireValue() + " row has no usable key column " + column);
      }
      key.set(column, value);
    }
    return key;
  }

  /** The canonical row hash: sha256 of the RFC 8785 canonical JSON of the whole row in the row encoding. */
  public static String rowHash(JsonNode row) {
    return KeContentHash.authoringRowHash(row);
  }

  /**
   * Compares two rows of one table by their key columns in the SNAPSHOT order: strings by Unicode code point (the
   * exporter orders under {@code COLLATE "C"}, i.e. UTF-8 byte order = code point order; lowercase uuid text included),
   * numbers numerically.
   */
  public static int compareKeys(KeAuthoringTable table, JsonNode a, JsonNode b) {
    for (String column : keyColumns(table)) {
      JsonNode x = a.get(column);
      JsonNode y = b.get(column);
      int c;
      if (x.isNumber() && y.isNumber()) {
        c = x.decimalValue().compareTo(y.decimalValue());
      } else if (x.isTextual() && y.isTextual()) {
        c = compareCodePoints(x.textValue(), y.textValue());
      } else {
        throw new IllegalArgumentException(table.wireValue() + " key column " + column + " mixes strings and numbers");
      }
      if (c != 0) {
        return c;
      }
    }
    return 0;
  }

  static int compareCodePoints(String a, String b) {
    int i = 0;
    int j = 0;
    while (i < a.length() && j < b.length()) {
      int x = a.codePointAt(i);
      int y = b.codePointAt(j);
      if (x != y) {
        return Integer.compare(x, y);
      }
      i += Character.charCount(x);
      j += Character.charCount(y);
    }
    return Integer.compare(a.length() - i, b.length() - j);
  }
}
