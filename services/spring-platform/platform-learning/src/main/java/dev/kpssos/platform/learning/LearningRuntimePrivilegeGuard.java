package dev.kpssos.platform.learning;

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
 * A deterministic, exact-boundary privilege gate for the two Learning identities (§M28 / §M9.6 R3), mirroring
 * {@code QuestionBankRuntimePrivilegeGuard} and {@code KnowledgeEngineBackfillPrivilegeGuard}. It FAILS CLOSED for
 * EITHER an under-privileged OR an over-privileged identity. Both boundaries are read from {@link LearningSchema}
 * (exactly V019 §10):
 *
 * <ul>
 *   <li>{@link Boundary#RUNTIME} ({@code kpss_learning_app}) — registered by {@code LearningModule}, runs just after
 *       the foundation migration gate at startup: schema USAGE without CREATE; SELECT + INSERT on the append-only
 *       evidence / audit / contributor / quarantine tables (never UPDATE or DELETE); SELECT + INSERT + UPDATE + DELETE
 *       on the mirrors and the knowledge / SR / progress state; SELECT only on the backfill and shadow tables;
 *       EXECUTE on exactly the seven SECURITY DEFINER write paths and on no other function of the schema.
 *   <li>{@link Boundary#BACKFILL} ({@code kpss_learning_backfill}) — called by the operator backfill runner (W7-H) on
 *       its own backfill pool immediately BEFORE it imports anything: schema USAGE without CREATE; SELECT + INSERT on
 *       the append-only evidence / audit / contributor / quarantine tables (never UPDATE or DELETE); SELECT + INSERT +
 *       UPDATE + DELETE on the mirrors and the knowledge / SR / progress state (upsert and per-user re-baseline);
 *       SELECT + INSERT + UPDATE on the run / checkpoint tables; NOTHING on the five shadow tables; EXECUTE on exactly
 *       {@link LearningSchema#BACKFILL_FUNCTIONS} (none) and on no other function of the schema.
 * </ul>
 *
 * <p>Both boundaries also fail closed for: TRUNCATE / REFERENCES / TRIGGER anywhere (no DDL path), a column-scoped
 * grant of a privilege the table matrix withholds, any privilege on a relation or sequence outside the known V019
 * table set (inside {@code learning} or in any other schema), USAGE / CREATE on a sibling schema, and CREATE on
 * {@code public}. Privileges reached through PUBLIC or role membership count too ({@code has_*_privilege}). Only a
 * boolean leaves the database; the failure message names the boundary, never a credential.
 */
public final class LearningRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  /** Which V019 identity a DataSource is expected to authenticate as. */
  public enum Boundary {
    RUNTIME,
    BACKFILL
  }

  // declared BEFORE the SQL constants: static initialisers run in textual order
  private static final List<String> TABLE_PRIVILEGES = List.of("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER");

  /** Privileges PostgreSQL can also grant per column ("never" checks them with has_any_column_privilege). */
  private static final Set<String> COLUMN_GRANTABLE = Set.of("SELECT", "INSERT", "UPDATE", "REFERENCES");

  static final String RUNTIME_VERIFY_SQL = buildSql(LearningSchema.RUNTIME_PRIVILEGES, LearningSchema.RUNTIME_FUNCTIONS);
  static final String BACKFILL_VERIFY_SQL = buildSql(LearningSchema.BACKFILL_PRIVILEGES, LearningSchema.BACKFILL_FUNCTIONS);

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;
  private final Boundary boundary;

  /** The runtime boundary ({@code kpss_learning_app}). */
  public LearningRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this(dataSource, log, Boundary.RUNTIME);
  }

  public LearningRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log, Boundary boundary) {
    this.dataSource = Objects.requireNonNull(dataSource, "dataSource");
    this.log = Objects.requireNonNull(log, "log");
    this.boundary = Objects.requireNonNull(boundary, "boundary");
  }

  public Boundary boundary() {
    return boundary;
  }

  private static String quotedTables() {
    return LearningSchema.TABLES.stream().map(t -> "'" + t + "'").collect(Collectors.joining(", "));
  }

  static String buildSql(Map<String, Set<String>> matrix, List<String> functions) {
    StringBuilder sql =
        new StringBuilder("SELECT has_schema_privilege('learning', 'USAGE')")
            .append("  AND NOT has_schema_privilege('learning', 'CREATE')");
    for (String table : LearningSchema.TABLES) {
      Set<String> granted = matrix.getOrDefault(table, Set.of());
      for (String privilege : TABLE_PRIVILEGES) {
        if (granted.contains(privilege)) {
          expect(sql, table, privilege);
        } else {
          never(sql, table, privilege);
        }
      }
    }
    String known = quotedTables();
    // ...nothing on any OTHER relation: neither an extra relation inside learning nor any table / view elsewhere
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')")
        .append(" AND n.nspname NOT IN ('pg_catalog', 'information_schema')")
        .append(" AND (n.nspname <> 'learning' OR c.relname NOT IN (").append(known).append("))")
        .append(" AND (has_any_column_privilege(c.oid, 'SELECT') OR has_any_column_privilege(c.oid, 'INSERT')")
        .append(" OR has_any_column_privilege(c.oid, 'UPDATE') OR has_any_column_privilege(c.oid, 'REFERENCES')")
        .append(" OR has_table_privilege(c.oid, 'DELETE') OR has_table_privilege(c.oid, 'TRUNCATE')")
        .append(" OR has_table_privilege(c.oid, 'TRIGGER')))");
    // ...nothing on any sequence of the schema (V019 defines none)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE n.nspname = 'learning' AND c.relkind = 'S'")
        .append(" AND (has_sequence_privilege(c.oid, 'USAGE') OR has_sequence_privilege(c.oid, 'SELECT')")
        .append(" OR has_sequence_privilege(c.oid, 'UPDATE')))");
    // ...no USAGE / CREATE on any sibling schema, no CREATE on public
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n")
        .append(" WHERE n.nspname NOT IN ('learning', 'public', 'pg_catalog', 'information_schema')")
        .append(" AND n.nspname NOT LIKE 'pg\\_toast%' AND n.nspname NOT LIKE 'pg\\_temp%'")
        .append(" AND has_schema_privilege(n.oid, 'USAGE, CREATE'))")
        .append("  AND NOT has_schema_privilege('public', 'CREATE')");
    // ...EXECUTE on exactly the listed write paths, and on no other function of the schema
    for (String function : functions) {
      sql.append("  AND COALESCE(has_function_privilege(to_regprocedure('").append(function).append("'), 'EXECUTE'), false)");
    }
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace")
        .append(" WHERE n.nspname = 'learning'");
    if (!functions.isEmpty()) {
      sql.append(" AND p.oid NOT IN (")
          .append(functions.stream().map(f -> "COALESCE(to_regprocedure('" + f + "')::oid, 0)").collect(Collectors.joining(", ")))
          .append(")");
    }
    sql.append(" AND has_function_privilege(p.oid, 'EXECUTE'))");
    return sql.toString();
  }

  private static void expect(StringBuilder sql, String table, String privilege) {
    sql.append("  AND COALESCE(has_table_privilege(to_regclass('learning.")
        .append(table)
        .append("'), '")
        .append(privilege)
        .append("'), false)");
  }

  private static void never(StringBuilder sql, String table, String privilege) {
    String check = COLUMN_GRANTABLE.contains(privilege) ? "has_any_column_privilege" : "has_table_privilege";
    sql.append("  AND NOT COALESCE(")
        .append(check)
        .append("(to_regclass('learning.")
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

  /**
   * Verifies the pool's identity against its exact boundary.
   *
   * @throws PlatformConfigurationException when the boundary cannot be verified or does not match (fail closed)
   */
  public void enforce() {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource.dataSource());
    jdbc.setQueryTimeout(5); // seconds — startup / operator gate, bounded

    Boolean exact;
    try {
      exact = jdbc.queryForObject(boundary == Boundary.RUNTIME ? RUNTIME_VERIFY_SQL : BACKFILL_VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Learning "
              + label()
              + " role could not be verified against its schema — the learning schema / tables are missing or"
              + " unreadable. Run the platform migrations and restart.");
    }

    if (!Boolean.TRUE.equals(exact)) {
      throw new PlatformConfigurationException(
          boundary == Boundary.RUNTIME
              ? "the Learning runtime role does not match its canonical least-privilege boundary (expected: schema USAGE"
                  + " without CREATE + SELECT and INSERT on the append-only evidence / audit / contributor / quarantine"
                  + " tables + SELECT, INSERT, UPDATE and DELETE on the mirrors and the knowledge / SR / progress state +"
                  + " SELECT only on the backfill and shadow tables + EXECUTE on exactly the seven shadow / parity write"
                  + " paths + NO TRUNCATE / REFERENCES / TRIGGER + no privilege on any other relation, function or"
                  + " sibling schema). Provision the role BEFORE running the platform migrations, or run the migrations"
                  + " again after the role exists, remove any extra grant or role membership, and restart."
              : "the Learning backfill role does not match its canonical import / re-baseline boundary (expected:"
                  + " schema USAGE without CREATE + SELECT and INSERT on the append-only evidence / audit / contributor /"
                  + " quarantine tables + SELECT, INSERT, UPDATE and DELETE on the mirrors and the knowledge / SR /"
                  + " progress state + SELECT, INSERT and UPDATE on the run / checkpoint tables + nothing on the shadow"
                  + " tables + EXECUTE on no function + NO TRUNCATE / REFERENCES / TRIGGER + no privilege on any other"
                  + " relation or sibling schema). Provision the role BEFORE running the platform"
                  + " migrations, remove any extra grant or role membership, and restart.");
    }

    log.info(
        boundary == Boundary.RUNTIME ? "learning.runtime.privileges.verified" : "learning.backfill.privileges.verified",
        "Learning " + label() + " role provisioned with its exact boundary",
        Map.of("schema", dataSource.schema()));
  }

  private String label() {
    return boundary == Boundary.RUNTIME ? "runtime" : "backfill";
  }
}
