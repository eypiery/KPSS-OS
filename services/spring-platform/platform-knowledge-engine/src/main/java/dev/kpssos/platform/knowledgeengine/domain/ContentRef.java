package dev.kpssos.platform.knowledgeengine.domain;

import dev.kpssos.platform.knowledgeengine.domain.ecma.EcmaWhitespace;
import java.util.List;

/**
 * The Core {@code "<table>:<uuid>"} entity / content reference ({@code
 * src/services/knowledge-engine/drizzle/entity-ref.ts}): split at the FIRST colon, the table must
 * be one of the five known names (case-sensitive) and the id non-empty (it may itself contain
 * colons). {@link #requireBlockId()} adds Core's branded-id rule ({@code BlockId(value)} rejects
 * an id that ES-trims to empty).
 */
public record ContentRef(String table, String id) {

  /** {@code ENTITY_REF_TABLES}, in Core order. */
  public static final List<String> TABLES = List.of("concept", "fact_node", "block", "page", "learning_objective");

  /** Parses a reference; an unknown table or empty id throws, as {@code parseEntityRef} does. */
  public static ContentRef parse(String entityRef) {
    int separator = entityRef.indexOf(':');
    String table = separator == -1 ? "" : entityRef.substring(0, separator);
    String id = separator == -1 ? "" : entityRef.substring(separator + 1);
    if (!TABLES.contains(table) || id.isEmpty()) {
      throw new IllegalArgumentException("invalid entityRef (expected \"<table>:<uuid>\")");
    }
    return new ContentRef(table, id);
  }

  public boolean isBlock() {
    return "block".equals(table);
  }

  /** The id as a Core {@code BlockId}: throws when it ES-trims to empty. */
  public String requireBlockId() {
    if (EcmaWhitespace.trim(id).isEmpty()) throw new IllegalArgumentException("blank BlockId");
    return id;
  }
}
