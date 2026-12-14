package dev.kpssos.platform.assessment;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A deterministic, exact-boundary privilege gate for the three Assessment identities (§M28 / §M9.6 R3,
 * WAVE9_EXECUTION_BRIEF §2 T3), in the {@code ExamCatalogRuntimePrivilegeGuard} / {@code LearningRuntimePrivilegeGuard}
 * form. It FAILS CLOSED for EITHER an under-privileged OR an over-privileged identity. Every boundary is read from
 * {@link AssessmentSchema} (exactly V021 §7):
 *
 * <ul>
 *   <li>{@link Boundary#RUNTIME} ({@code kpss_assessment_app}): schema USAGE without CREATE; SELECT + INSERT on the
 *       pinned / attempt / result / incident / outbox tables; INSERT on {@code grading_key} with NOT ONE readable,
 *       updatable or referenceable column; SELECT + INSERT + UPDATE on {@code pin_cursor}; column-scoped UPDATE on
 *       exactly {@code attempt (status, submitted_at)}, {@code attempt_answer (selected_option_id, answered_at)} and the
 *       outbox delivery columns, and on no other column; nothing on the backfill state tables.
 *   <li>{@link Boundary#GRADER} ({@code kpss_assessment_grader}): schema USAGE without CREATE; SELECT on {@code
 *       grading_key} and NO other privilege on any table or column of the schema.
 *   <li>{@link Boundary#BACKFILL} ({@code kpss_assessment_backfill}): schema USAGE without CREATE; SELECT + INSERT +
 *       UPDATE + DELETE on the result and backfill state tables and nothing on the pinned / key / attempt / cursor /
 *       incident / outbox tables.
 * </ul>
 *
 * <p>Every boundary also fails closed for: DELETE / TRUNCATE / REFERENCES / TRIGGER outside its matrix, a column-scoped
 * grant of a privilege the table matrix withholds, any privilege on a relation or sequence outside the known V021 table
 * set (inside {@code assessment} or in any other schema — {@code question_bank} included), USAGE / CREATE on a sibling
 * schema, CREATE on {@code public}, and EXECUTE on any function of the schema. Privileges reached through PUBLIC or role
 * membership count too ({@code has_*_privilege}). Only a boolean leaves the database; the failure message names the
 * boundary, never a credential.
 */
public final class AssessmentRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  /** Which V021 identity a DataSource is expected to authenticate as. */
  public enum Boundary {
    RUNTIME,
    GRADER,
    BACKFILL
  }

  // declared BEFORE the SQL constants: static initialisers run in textual order
  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");

  static final String RUNTIME_VERIFY_SQL = buildSql(AssessmentSchema.RUNTIME_PRIVILEGES, AssessmentSchema.RUNTIME_COLUMN_UPDATES);
  static final String GRADER_VERIFY_SQL = buildSql(AssessmentSchema.GRADER_PRIVILEGES, Map.of());
  static final String BACKFILL_VERIFY_SQL = buildSql(AssessmentSchema.BACKFILL_PRIVILEGES, Map.of());

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;
  private final Boundary boundary;

  public AssessmentRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log, Boundary boundary) {
    this.dataSource = Objects.requireNonNull(dataSource, "dataSource");
    this.log = Objects.requireNonNull(log, "log");
    this.boundary = Objects.requireNonNull(boundary, "boundary");
  }

  public Boundary boundary() {
    return boundary;
  }

  /** The exact verification statement of {@code boundary} (package-visible for the tests). */
  static String verifySql(Boundary boundary) {
    return switch (boundary) {
      case RUNTIME -> RUNTIME_VERIFY_SQL;
      case GRADER -> GRADER_VERIFY_SQL;
      case BACKFILL -> BACKFILL_VERIFY_SQL;
    };
  }

  private static String quoted(List<String> values) {
    return values.stream().map(v -> "'" + v + "'").collect(Collectors.joining(", "));
  }

  /** Every column of the V021 tables (pg_attribute join), as a reusable FROM/WHERE fragment. */
  private static String columnsOfKnownTables() {
    return " FROM pg_catalog.pg_attribute a"
        + " JOIN pg_catalog.pg_class c ON c.oid = a.attrelid"
        + " JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace"
        + " WHERE n.nspname = 'assessment' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped"
        + " AND c.relname IN (" + quoted(AssessmentSchema.TABLES) + ")";
  }

  private static List<String> tablesGranting(Map<String, Set<String>> matrix, String privilege) {
    return AssessmentSchema.TABLES.stream().filter(t -> matrix.getOrDefault(t, Set.of()).contains(privilege)).toList();
  }

  /** {@code <columnCheck> AND c.relname NOT IN (<tables that hold the privilege at table level>)}. */
  private static String columnBeyondTables(String privilege, List<String> tables) {
    String check = "has_column_privilege(c.oid, a.attnum, '" + privilege + "')";
    return tables.isEmpty() ? check : "(" + check + " AND c.relname NOT IN (" + quoted(tables) + "))";
  }

  static String buildSql(Map<String, Set<String>> matrix, Map<String, List<String>> columnUpdates) {
    StringBuilder sql =
        new StringBuilder("SELECT has_schema_privilege('assessment', 'USAGE')")
            .append("  AND NOT has_schema_privilege('assessment', 'CREATE')");
    // table level: exactly the matrix
    for (String table : AssessmentSchema.TABLES) {
      Set<String> granted = matrix.getOrDefault(table, Set.of());
      for (String privilege : TABLE_PRIVILEGES) {
        sql.append("  AND ")
            .append(granted.contains(privilege) ? "" : "NOT ")
            .append("COALESCE(has_table_privilege(to_regclass('assessment.")
            .append(table)
            .append("'), '")
            .append(privilege)
            .append("'), false)");
      }
    }
    // column level: every listed column-scoped UPDATE is present...
    for (Map.Entry<String, List<String>> entry : columnUpdates.entrySet()) {
      for (String column : entry.getValue()) {
        sql.append("  AND COALESCE(has_column_privilege(to_regclass('assessment.")
            .append(entry.getKey())
            .append("'), '")
            .append(column)
            .append("', 'UPDATE'), false)");
      }
    }
    // ...and no column grant widens the table matrix: no column SELECT / INSERT on a table the matrix withholds it
    // from (a column-level GRANT SELECT (correct_option_id) would otherwise slip past the table-level check), no column
    // UPDATE beyond the table-level grants and the listed columns, and REFERENCES on no column at all
    String allowedUpdates =
        columnUpdates.entrySet().stream()
            .flatMap(e -> e.getValue().stream().map(c -> "'" + e.getKey() + "." + c + "'"))
            .collect(Collectors.joining(", "));
    String updateBeyond = columnBeyondTables("UPDATE", tablesGranting(matrix, "UPDATE"));
    if (!allowedUpdates.isEmpty()) {
      updateBeyond = "(" + updateBeyond + " AND (c.relname || '.' || a.attname) NOT IN (" + allowedUpdates + "))";
    }
    sql.append("  AND NOT EXISTS (SELECT 1")
        .append(columnsOfKnownTables())
        .append(" AND (")
        .append(columnBeyondTables("SELECT", tablesGranting(matrix, "SELECT")))
        .append(" OR ")
        .append(columnBeyondTables("INSERT", tablesGranting(matrix, "INSERT")))
        .append(" OR ")
        .append(updateBeyond)
        .append(" OR has_column_privilege(c.oid, a.attnum, 'REFERENCES')))");
    // ...nothing on any OTHER relation: neither an extra relation inside assessment nor any table / view elsewhere
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')")
        .append(" AND n.nspname NOT IN ('pg_catalog', 'information_schema')")
        .append(" AND (n.nspname <> 'assessment' OR c.relname NOT IN (").append(quoted(AssessmentSchema.TABLES)).append("))")
        .append(" AND (has_any_column_privilege(c.oid, 'SELECT') OR has_any_column_privilege(c.oid, 'INSERT')")
        .append(" OR has_any_column_privilege(c.oid, 'UPDATE') OR has_any_column_privilege(c.oid, 'REFERENCES')")
        .append(" OR has_table_privilege(c.oid, 'DELETE') OR has_table_privilege(c.oid, 'TRUNCATE')")
        .append(" OR has_table_privilege(c.oid, 'TRIGGER')))");
    // ...nothing on any sequence of the schema (V021 defines none)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE n.nspname = 'assessment' AND c.relkind = 'S'")
        .append(" AND (has_sequence_privilege(c.oid, 'USAGE') OR has_sequence_privilege(c.oid, 'SELECT')")
        .append(" OR has_sequence_privilege(c.oid, 'UPDATE')))");
    // ...no USAGE / CREATE on any sibling schema (question_bank included), no CREATE on public
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n")
        .append(" WHERE n.nspname NOT IN ('assessment', 'public', 'pg_catalog', 'information_schema')")
        .append(" AND n.nspname NOT LIKE 'pg\\_toast%' AND n.nspname NOT LIKE 'pg\\_temp%'")
        .append(" AND has_schema_privilege(n.oid, 'USAGE, CREATE'))")
        .append("  AND NOT has_schema_privilege('public', 'CREATE')");
    // ...and EXECUTE on no function of the schema (the trigger functions are revoked from PUBLIC)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace")
        .append(" WHERE n.nspname = 'assessment' AND has_function_privilege(p.oid, 'EXECUTE'))");
    return sql.toString();
  }

  @Override
  public int getOrder() {
    return Ordered.HIGHEST_PRECEDENCE + 100; // just after the foundation migration gate
  }

  @Override
  public void run(ApplicationArguments args) {
    enforce();
  }

  /**
   * Verifies the pool's identity against its exact boundary.
   *
   * @throws PlatformConfigurationException when the boundary cannot be verified or does not match (fail closed)
   */
  public void enforce() {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource.dataSource());
    jdbc.setQueryTimeout(5); // seconds — startup gate, bounded

    Boolean exact;
    try {
      exact = jdbc.queryForObject(verifySql(boundary), Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Assessment "
              + label()
              + " role could not be verified against its schema — the assessment schema / tables are missing or"
              + " unreadable. Run the platform migrations and restart.");
    }

    if (!Boolean.TRUE.equals(exact)) {
      throw new PlatformConfigurationException(
          "the Assessment "
              + label()
              + " role does not match its canonical least-privilege boundary ("
              + expectation()
              + " + NO TRUNCATE / REFERENCES / TRIGGER + no privilege on any other relation, function or sibling schema)."
              + " Provision the role BEFORE running the platform migrations, or run the migrations again after the role"
              + " exists, remove any extra grant or role membership, and restart.");
    }

    log.info(
        "assessment." + label() + ".privileges.verified",
        "Assessment " + label() + " role provisioned with its exact boundary",
        Map.of("schema", dataSource.schema()));
  }

  private String expectation() {
    return switch (boundary) {
      case RUNTIME ->
          "expected: schema USAGE without CREATE + SELECT and INSERT on the pinned / attempt / result / incident / outbox"
              + " tables + INSERT only on grading_key with no readable column + SELECT, INSERT and UPDATE on pin_cursor +"
              + " UPDATE only on attempt (status, submitted_at), attempt_answer (selected_option_id, answered_at) and the"
              + " outbox delivery columns + no DELETE";
      case GRADER -> "expected: schema USAGE without CREATE + SELECT on grading_key only";
      case BACKFILL ->
          "expected: schema USAGE without CREATE + SELECT, INSERT, UPDATE and DELETE on the result and backfill state"
              + " tables only";
    };
  }

  private String label() {
    return switch (boundary) {
      case RUNTIME -> "runtime";
      case GRADER -> "grader";
      case BACKFILL -> "backfill";
    };
  }
}
