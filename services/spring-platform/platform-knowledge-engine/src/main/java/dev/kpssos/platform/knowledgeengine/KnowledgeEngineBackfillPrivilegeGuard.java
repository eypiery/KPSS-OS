package dev.kpssos.platform.knowledgeengine;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * The exact-boundary privilege gate of the Knowledge Engine IMPORT-ONLY backfill identity (WAVE5_EXECUTION_BRIEF §7
 * W5-8 (b)), the backfill-role counterpart of {@link KnowledgeEngineRuntimePrivilegeGuard}. The operator backfill runner
 * calls {@link #enforce()} on its own import-only pool immediately BEFORE it imports anything, and the run is refused
 * (fail closed) for EITHER an under-privileged OR an over-privileged identity.
 *
 * <p>The expected boundary is exactly V016 §4 for {@code kpss_knowledge_engine_backfill}, unchanged by V018:
 *
 * <ul>
 *   <li>schema USAGE, never CREATE;
 *   <li>every mirror table, {@code content_version}, {@code legacy_ke_artifact_map} and {@code
 *       knowledge_engine_role_grant}: table SELECT + INSERT, and no UPDATE on any column;
 *   <li>{@code backfill_checkpoint}: SELECT + INSERT + table UPDATE (the cursor advances);
 *   <li>{@code platform_outbox}: INSERT only — no SELECT and no UPDATE on any column;
 *   <li>DELETE, TRUNCATE, REFERENCES and TRIGGER on no V016 table;
 *   <li>no privilege at all on any other relation or sequence of the schema (the four V018 shadow tables included), and
 *       no EXECUTE on any SECURITY DEFINER function of the schema (the V018 shadow write paths).
 * </ul>
 *
 * <p>"No privilege" checks use {@code has_any_column_privilege} where a column grant could exist, so a column-scoped
 * grant is caught as well as a table grant. A superuser or a role inheriting another role's grants fails the "never"
 * checks. Only booleans leave the database; the failure message names the boundary, never a credential.
 */
public final class KnowledgeEngineBackfillPrivilegeGuard {

  /** The one table the backfill role may UPDATE (V016: the restartable cursor). */
  static final String BACKFILL_UPDATABLE = "backfill_checkpoint";

  /** The one table the backfill role may write but never read (V016: the import rides the runtime relay). */
  static final String BACKFILL_INSERT_ONLY = "platform_outbox";

  /** Privileges PostgreSQL can also grant per column ("never" checks them with has_any_column_privilege). */
  private static final Set<String> COLUMN_GRANTABLE = Set.of("SELECT", "INSERT", "UPDATE", "REFERENCES");

  static final String VERIFY_SQL = buildVerifySql(); // after COLUMN_GRANTABLE: static initialisation is in textual order

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public KnowledgeEngineBackfillPrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this.dataSource = Objects.requireNonNull(dataSource, "dataSource");
    this.log = Objects.requireNonNull(log, "log");
  }

  private static String buildVerifySql() {
    List<String> known = KnowledgeEngineSchema.allTables();
    StringBuilder sql =
        new StringBuilder("SELECT has_schema_privilege('knowledge_engine', 'USAGE')")
            .append("  AND NOT has_schema_privilege('knowledge_engine', 'CREATE')");
    for (String table : known) {
      boolean insertOnly = table.equals(BACKFILL_INSERT_ONLY);
      boolean updatable = table.equals(BACKFILL_UPDATABLE);
      expectTable(sql, table, "INSERT");
      if (insertOnly) {
        never(sql, table, "SELECT");
      } else {
        expectTable(sql, table, "SELECT");
      }
      if (updatable) {
        expectTable(sql, table, "UPDATE");
      } else {
        never(sql, table, "UPDATE");
      }
      for (String privilege : List.of("DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")) {
        never(sql, table, privilege);
      }
    }
    String knownList = known.stream().map(t -> "'" + t + "'").collect(Collectors.joining(", "));
    // ...nothing on any OTHER relation of the schema (the V018 shadow tables, or anything added later)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE n.nspname = 'knowledge_engine' AND c.relkind IN ('r', 'p', 'v', 'm', 'f')")
        .append(" AND c.relname NOT IN (").append(knownList).append(")")
        .append(" AND (has_any_column_privilege(c.oid, 'SELECT') OR has_any_column_privilege(c.oid, 'INSERT')")
        .append(" OR has_any_column_privilege(c.oid, 'UPDATE') OR has_any_column_privilege(c.oid, 'REFERENCES')")
        .append(" OR has_table_privilege(c.oid, 'DELETE') OR has_table_privilege(c.oid, 'TRUNCATE')")
        .append(" OR has_table_privilege(c.oid, 'TRIGGER')))");
    // ...nothing on any sequence of the schema (V016 defines none; a later one is not the backfill's)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE n.nspname = 'knowledge_engine' AND c.relkind = 'S'")
        .append(" AND (has_sequence_privilege(c.oid, 'USAGE') OR has_sequence_privilege(c.oid, 'SELECT')")
        .append(" OR has_sequence_privilege(c.oid, 'UPDATE')))");
    // ...and no EXECUTE on any SECURITY DEFINER function of the schema (V018's shadow write paths)
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_proc p")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace")
        .append(" WHERE n.nspname = 'knowledge_engine' AND p.prosecdef")
        .append(" AND has_function_privilege(p.oid, 'EXECUTE'))");
    return sql.toString();
  }

  private static void expectTable(StringBuilder sql, String table, String privilege) {
    sql.append("  AND COALESCE(has_table_privilege(to_regclass('knowledge_engine.")
        .append(table)
        .append("'), '")
        .append(privilege)
        .append("'), false)");
  }

  private static void never(StringBuilder sql, String table, String privilege) {
    String check = COLUMN_GRANTABLE.contains(privilege) ? "has_any_column_privilege" : "has_table_privilege";
    sql.append("  AND NOT COALESCE(")
        .append(check)
        .append("(to_regclass('knowledge_engine.")
        .append(table)
        .append("'), '")
        .append(privilege)
        .append("'), false)");
  }

  /**
   * Verifies the backfill pool's identity against its exact boundary.
   *
   * @throws PlatformConfigurationException when the boundary cannot be verified or does not match (fail closed)
   */
  public void enforce() {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource.dataSource());
    jdbc.setQueryTimeout(5); // seconds — operator gate, bounded

    Boolean exact;
    try {
      exact = jdbc.queryForObject(VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine backfill role could not be verified against its schema — the knowledge_engine schema /"
              + " tables are missing or unreadable. Run the platform migrations and restart.");
    }

    if (!Boolean.TRUE.equals(exact)) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine backfill role does not match its canonical import-only boundary (expected: schema USAGE"
              + " without CREATE + SELECT and INSERT on every mirror table, content_version, legacy_ke_artifact_map and"
              + " knowledge_engine_role_grant + SELECT, INSERT and UPDATE on backfill_checkpoint + INSERT only on"
              + " platform_outbox + NO other UPDATE, NO DELETE / TRUNCATE / REFERENCES / TRIGGER, nothing on any other"
              + " knowledge_engine relation or sequence, and no EXECUTE on its SECURITY DEFINER functions). Provision the"
              + " role BEFORE running the platform migrations, remove any extra grant or role membership, and restart.");
    }

    log.info(
        "knowledge_engine.backfill.privileges.verified",
        "Knowledge Engine backfill role provisioned with its exact import-only boundary",
        Map.of("schema", dataSource.schema()));
  }
}
