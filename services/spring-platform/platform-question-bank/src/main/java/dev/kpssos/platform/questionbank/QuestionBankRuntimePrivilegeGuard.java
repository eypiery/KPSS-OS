package dev.kpssos.platform.questionbank;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A deterministic privilege gate for the Question Bank identities (§M28 / §M9.6 R3), mirroring
 * {@code KnowledgeEngineRuntimePrivilegeGuard}: plain table and column GRANTs, no stored-procedure
 * mutation primitive. Runs just after the foundation migration gate at startup and FAILS CLOSED for
 * EITHER an under-privileged OR an over-privileged identity.
 *
 * <p>Two boundaries, both exactly V017's (read from {@link QuestionBankSchema}):
 *
 * <ul>
 *   <li>{@link Boundary#RUNTIME} ({@code kpss_question_bank_app}): schema USAGE and no CREATE;
 *       SELECT on every table except {@value QuestionBankSchema#SECRET_TABLE}, where not even one
 *       column is readable (decision T6); INSERT on every table except {@code
 *       question_bank_role_grant} (read-only: no runtime path grants an authoring role);
 *       column-scoped UPDATE only on {@code question (status, updated_at)} and no UPDATE on any other
 *       column (table-level UPDATE only on the outbox); DELETE, TRUNCATE, REFERENCES and TRIGGER
 *       nowhere.
 *   <li>{@link Boundary#SECURE_READER} ({@code kpss_question_bank_secure}): schema USAGE and no
 *       CREATE; SELECT on {@value QuestionBankSchema#SECRET_TABLE} and NO other privilege on any
 *       table or column of the schema.
 * </ul>
 *
 * <p>Both boundaries also fail closed for ANY privilege outside the known V017 table set: an extra
 * relation inside {@code question_bank}, any table or view in another schema, USAGE / CREATE on a
 * sibling schema, or CREATE on {@code public}.
 */
public final class QuestionBankRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  /** Which V017 identity a DataSource is expected to authenticate as. */
  public enum Boundary {
    RUNTIME,
    SECURE_READER
  }

  // declared BEFORE the SQL constants: static initialisers run in textual order
  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");

  static final String RUNTIME_VERIFY_SQL = buildRuntimeSql();
  static final String SECURE_READER_VERIFY_SQL = buildSecureReaderSql();

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;
  private final Boundary boundary;

  /** The runtime boundary ({@code kpss_question_bank_app}). */
  public QuestionBankRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this(dataSource, log, Boundary.RUNTIME);
  }

  public QuestionBankRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log, Boundary boundary) {
    this.dataSource = dataSource;
    this.log = log;
    this.boundary = boundary;
  }

  private static StringBuilder schemaUsage() {
    return new StringBuilder("SELECT has_schema_privilege('question_bank', 'USAGE')")
        .append("  AND NOT has_schema_privilege('question_bank', 'CREATE')")
        .append(outsideTheKnownBoundary());
  }

  /**
   * Shared by both boundaries: NO privilege on any relation the guard does not know — neither an
   * extra relation inside {@code question_bank} nor any table / view anywhere else (a grant on a
   * sibling context's schema, or on {@code public}) — and no USAGE / CREATE on any sibling schema.
   * Privileges reached through PUBLIC or role membership count too ({@code has_*_privilege}).
   */
  private static String outsideTheKnownBoundary() {
    String anyTablePrivilege = "'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'";
    return "  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c"
        + " JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace"
        + " WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')"
        + " AND n.nspname NOT IN ('pg_catalog', 'information_schema')"
        + " AND (n.nspname <> 'question_bank' OR c.relname NOT IN (" + knownTables() + "))"
        + " AND has_table_privilege(c.oid, " + anyTablePrivilege + "))"
        + "  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n"
        + " WHERE n.nspname NOT IN ('question_bank', 'public', 'pg_catalog', 'information_schema')"
        + " AND n.nspname NOT LIKE 'pg\\_toast%' AND n.nspname NOT LIKE 'pg\\_temp%'"
        + " AND has_schema_privilege(n.oid, 'USAGE, CREATE'))"
        + "  AND NOT has_schema_privilege('public', 'CREATE')";
  }

  private static String knownTables() {
    return QuestionBankSchema.TABLES.stream().map(t -> "'" + t + "'").collect(Collectors.joining(", "));
  }

  /** Every column of the V017 tables (pg_attribute join), as a reusable FROM/WHERE fragment. */
  private static String columnsOfKnownTables() {
    return " FROM pg_catalog.pg_attribute a"
        + " JOIN pg_catalog.pg_class c ON c.oid = a.attrelid"
        + " JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace"
        + " WHERE n.nspname = 'question_bank' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped"
        + " AND c.relname IN ("
        + knownTables()
        + ")";
  }

  private static String buildRuntimeSql() {
    StringBuilder sql = schemaUsage();
    for (String table : QuestionBankSchema.TABLES) {
      table(sql, table, "SELECT", !table.equals(QuestionBankSchema.SECRET_TABLE));
      table(sql, table, "INSERT", !QuestionBankSchema.RUNTIME_READ_ONLY.contains(table));
      table(sql, table, "UPDATE", table.equals(QuestionBankSchema.RUNTIME_TABLE_UPDATABLE));
      table(sql, table, "DELETE", false);
      table(sql, table, "TRUNCATE", false);
      table(sql, table, "REFERENCES", false);
      table(sql, table, "TRIGGER", false);
    }
    for (Map.Entry<String, List<String>> entry : QuestionBankSchema.RUNTIME_COLUMN_UPDATES.entrySet()) {
      for (String column : entry.getValue()) {
        sql.append("  AND COALESCE(has_column_privilege(to_regclass('question_bank.")
            .append(entry.getKey())
            .append("'), '")
            .append(column)
            .append("', 'UPDATE'), false)");
      }
    }
    // ...NO other column of any V017 table is updatable (the outbox is the one table-level exception)
    String allowed =
        QuestionBankSchema.RUNTIME_COLUMN_UPDATES.entrySet().stream()
            .flatMap(e -> e.getValue().stream().map(c -> "'" + e.getKey() + "." + c + "'"))
            .collect(Collectors.joining(", "));
    sql.append("  AND NOT EXISTS (SELECT 1")
        .append(columnsOfKnownTables())
        .append(" AND c.relname <> '").append(QuestionBankSchema.RUNTIME_TABLE_UPDATABLE).append("'")
        .append(" AND has_column_privilege(c.oid, a.attnum, 'UPDATE')")
        .append(" AND (c.relname || '.' || a.attname) NOT IN (").append(allowed).append("))");
    // ...and NOT ONE column of the secret table is readable, updatable or referenceable (a
    // column-level GRANT SELECT (answer_key) would slip past the table-level check above)
    sql.append("  AND NOT EXISTS (SELECT 1")
        .append(columnsOfKnownTables())
        .append(" AND c.relname = '").append(QuestionBankSchema.SECRET_TABLE).append("'")
        .append(" AND (has_column_privilege(c.oid, a.attnum, 'SELECT')")
        .append(" OR has_column_privilege(c.oid, a.attnum, 'UPDATE')")
        .append(" OR has_column_privilege(c.oid, a.attnum, 'REFERENCES')))");
    // ...and NOT ONE column of a read-only table is insertable (a column-level GRANT INSERT would
    // slip past the table-level check: the runtime role must never write a role grant)
    String readOnly = QuestionBankSchema.RUNTIME_READ_ONLY.stream().sorted().map(t -> "'" + t + "'").collect(Collectors.joining(", "));
    sql.append("  AND NOT EXISTS (SELECT 1")
        .append(columnsOfKnownTables())
        .append(" AND c.relname IN (").append(readOnly).append(")")
        .append(" AND has_column_privilege(c.oid, a.attnum, 'INSERT'))");
    return sql.toString();
  }

  private static String buildSecureReaderSql() {
    StringBuilder sql = schemaUsage();
    for (String table : QuestionBankSchema.TABLES) {
      for (String privilege : TABLE_PRIVILEGES) {
        table(sql, table, privilege, table.equals(QuestionBankSchema.SECRET_TABLE) && privilege.equals("SELECT"));
      }
    }
    // column level: SELECT only on the secret table's columns; INSERT / UPDATE / REFERENCES on none
    sql.append("  AND NOT EXISTS (SELECT 1")
        .append(columnsOfKnownTables())
        .append(" AND ((c.relname <> '").append(QuestionBankSchema.SECRET_TABLE).append("'")
        .append(" AND has_column_privilege(c.oid, a.attnum, 'SELECT'))")
        .append(" OR has_column_privilege(c.oid, a.attnum, 'INSERT')")
        .append(" OR has_column_privilege(c.oid, a.attnum, 'UPDATE')")
        .append(" OR has_column_privilege(c.oid, a.attnum, 'REFERENCES')))");
    return sql.toString();
  }

  private static void table(StringBuilder sql, String table, String privilege, boolean expected) {
    sql.append("  AND ")
        .append(expected ? "" : "NOT ")
        .append("COALESCE(has_table_privilege(to_regclass('question_bank.")
        .append(table)
        .append("'), '")
        .append(privilege)
        .append("'), false)");
  }

  @Override
  public int getOrder() {
    return Ordered.HIGHEST_PRECEDENCE + 100; // just after the foundation migration gate
  }

  @Override
  public void run(ApplicationArguments args) {
    enforce();
  }

  public void enforce() {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource.dataSource());
    jdbc.setQueryTimeout(5); // seconds — startup gate, bounded

    Boolean adequate;
    try {
      adequate = jdbc.queryForObject(boundary == Boundary.RUNTIME ? RUNTIME_VERIFY_SQL : SECURE_READER_VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Question Bank "
              + label()
              + " role could not be verified against its schema — the question_bank schema / tables"
              + " are missing or unreadable. Run the platform migrations and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          boundary == Boundary.RUNTIME
              ? "the Question Bank runtime role does not match its canonical least-privilege boundary"
                  + " (expected: schema USAGE without CREATE + SELECT on every question_bank table except"
                  + " question_version_secret, which is INSERT-only with no readable column + INSERT on"
                  + " every table except question_bank_role_grant (read-only) + column-scoped UPDATE"
                  + " only on question (status, updated_at) + table UPDATE only on platform_outbox + NO"
                  + " DELETE / TRUNCATE / REFERENCES / TRIGGER + no privilege on any other relation or"
                  + " sibling schema)."
                  + " Provision the role BEFORE running the platform migrations, or run the migrations"
                  + " again after the role exists, and restart."
              : "the Question Bank secure reader role does not match its canonical boundary (expected:"
                  + " schema USAGE without CREATE + SELECT on question_version_secret and NO other"
                  + " privilege on any question_bank table or column, nor on any other relation or"
                  + " sibling schema). Provision the role BEFORE running"
                  + " the platform migrations, or run the migrations again after the role exists, and"
                  + " restart.");
    }

    log.info(
        boundary == Boundary.RUNTIME ? "question_bank.runtime.privileges.verified" : "question_bank.secure_reader.privileges.verified",
        "Question Bank " + label() + " role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }

  private String label() {
    return boundary == Boundary.RUNTIME ? "runtime" : "secure reader";
  }
}
