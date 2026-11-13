package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Explicit SQL over the 31 {@code knowledge_engine} authoring MIRROR tables, in the snapshot ROW ENCODING (contract
 * {@code knowledge-engine.get-authoring-snapshot.v1}): every column by name, SQL NULL as {@code null}, uuid lowercase,
 * timestamptz as RFC 3339 UTC with exactly six fractional digits, integers as numbers, {@code text[]} in stored order,
 * jsonb verbatim — the SAME encoding the Core producer reads ({@code encodedRowSql} in
 * {@code src/application/ke-authoring-facts.ts}), so a row read here hashes exactly like the snapshot row it came from.
 *
 * <p>Every statement joins the caller's transaction ({@link JdbcClient} on the context DataSource). Table names come
 * only from the closed {@link KeAuthoringTable} set and column names only from the catalog (validated plain
 * identifiers) — never from snapshot text. Writes are INSERT-only ({@code ON CONFLICT DO NOTHING}): the import never
 * updates or deletes, matching the backfill role's grants and the append-only triggers.
 */
public final class AuthoringMirrorStore {

  private static final Pattern IDENTIFIER = Pattern.compile("[a-z_][a-z0-9_]*");
  private static final String SCHEMA = "knowledge_engine";

  private final JdbcClient jdbc;
  private final Map<KeAuthoringTable, List<Column>> columns = new EnumMap<>(KeAuthoringTable.class);

  public AuthoringMirrorStore(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** One column of a mirror table. */
  public record Column(String name, boolean timestamptz) {}

  /** The columns of a mirror table in table order (read once from the catalog). */
  public List<Column> columns(KeAuthoringTable table) {
    requireMirror(table);
    return columns.computeIfAbsent(
        table,
        t -> {
          List<Column> found =
              jdbc.sql(
                      "SELECT a.attname::text AS name, (a.atttypid = 'timestamp with time zone'::regtype) AS ts"
                          + " FROM pg_attribute a WHERE a.attrelid = to_regclass(?::text) AND a.attnum > 0"
                          + " AND NOT a.attisdropped ORDER BY a.attnum")
                  .param(SCHEMA + "." + t.wireValue())
                  .query((rs, i) -> new Column(rs.getString("name"), rs.getBoolean("ts")))
                  .list();
          if (found.isEmpty()) {
            throw new IllegalStateException("knowledge_engine." + t.wireValue() + " is not provisioned (V016)");
          }
          for (Column c : found) {
            if (!IDENTIFIER.matcher(c.name()).matches()) {
              throw new IllegalStateException("unexpected column name in knowledge_engine." + t.wireValue());
            }
          }
          return List.copyOf(found);
        });
  }

  /** The column names of a mirror table, in table order. */
  public List<String> columnNames(KeAuthoringTable table) {
    return columns(table).stream().map(Column::name).toList();
  }

  /**
   * Inserts one row given as canonical JSON in the row encoding, unless a row with any of the table's unique keys
   * already exists ({@code ON CONFLICT DO NOTHING}).
   *
   * @return true iff a row was inserted
   */
  public boolean insertIfAbsent(KeAuthoringTable table, String rowJson) {
    String t = qualified(table);
    int inserted =
        jdbc.sql("INSERT INTO " + t + " SELECT * FROM jsonb_populate_record(NULL::" + t + ", ?::jsonb) ON CONFLICT DO NOTHING")
            .param(rowJson)
            .update();
    return inserted == 1;
  }

  /** The row whose key columns equal those of {@code keyObject}, in the row encoding. */
  public Optional<ObjectNode> readByKey(KeAuthoringTable table, ObjectNode keyObject) {
    String t = qualified(table);
    StringBuilder where = new StringBuilder();
    for (String column : AuthoringSnapshotTables.keyColumns(table)) {
      requireIdentifier(column);
      if (where.length() > 0) {
        where.append(" AND ");
      }
      where.append("t.").append(column).append(" = k.").append(column);
    }
    return jdbc.sql(
            "SELECT "
                + encodedRow(table)
                + " AS row FROM "
                + t
                + " t, jsonb_populate_record(NULL::"
                + t
                + ", ?::jsonb) k WHERE "
                + where)
        .param(KeCanonicalJson.canonicalize(keyObject))
        .query((rs, i) -> rs.getString("row"))
        .optional()
        .map(AuthoringMirrorStore::parseRow);
  }

  /** Every row of a mirror table in the row encoding (unordered; callers key them). */
  public List<ObjectNode> readAll(KeAuthoringTable table) {
    List<ObjectNode> rows = new ArrayList<>();
    jdbc.sql("SELECT " + encodedRow(table) + " AS row FROM " + qualified(table) + " t")
        .query((rs, i) -> rs.getString("row"))
        .list()
        .forEach(text -> rows.add(parseRow(text)));
    return rows;
  }

  /** The SQL expression of the row encoding of {@code t} as JSON text. */
  String encodedRow(KeAuthoringTable table) {
    List<String> pairs = new ArrayList<>();
    for (Column c : columns(table)) {
      if (c.timestamptz()) {
        pairs.add(
            "'" + c.name() + "', to_char(t." + c.name() + " AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')");
      }
    }
    return pairs.isEmpty() ? "to_jsonb(t)::text" : "(to_jsonb(t) || jsonb_build_object(" + String.join(", ", pairs) + "))::text";
  }

  private static ObjectNode parseRow(String text) {
    JsonNode node = KeCanonicalJson.parseStrict(text);
    if (!node.isObject()) {
      throw new IllegalStateException("a row encoding is not a JSON object");
    }
    return (ObjectNode) node;
  }

  private static String qualified(KeAuthoringTable table) {
    requireMirror(table);
    requireIdentifier(table.wireValue());
    return SCHEMA + "." + table.wireValue();
  }

  private static void requireMirror(KeAuthoringTable table) {
    if (!AuthoringSnapshotTables.isMirrorTable(table)) {
      throw new IllegalArgumentException(table.wireValue() + " is not a mirror table");
    }
  }

  private static void requireIdentifier(String name) {
    if (!IDENTIFIER.matcher(name).matches()) {
      throw new IllegalArgumentException("unsafe identifier");
    }
  }
}
