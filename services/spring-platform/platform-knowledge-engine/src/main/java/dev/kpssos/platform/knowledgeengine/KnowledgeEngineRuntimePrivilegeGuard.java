package dev.kpssos.platform.knowledgeengine;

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
 * A deterministic runtime-privilege gate for the Knowledge Engine context (§M28 / §M9.6 R3),
 * mirroring {@code PreparationRuntimePrivilegeGuard}: plain table and column GRANTs, no
 * stored-procedure mutation primitive. Runs just after the foundation migration gate at startup and
 * FAILS CLOSED for EITHER an under-privileged OR an over-privileged runtime identity.
 *
 * <p>The expected boundary is exactly V016's for {@code kpss_knowledge_engine_app}, read from
 * {@link KnowledgeEngineSchema}: schema USAGE and no CREATE; SELECT on every table; INSERT on every
 * table except the two backfill-written ones; column-scoped UPDATE only on the brief-C7 columns and
 * no UPDATE on any other column of any V016 table (table-level UPDATE only on the outbox); DELETE
 * only on {@code block_concept}, {@code edge} and {@code stale_dependency_queue}; TRUNCATE,
 * REFERENCES and TRIGGER nowhere.
 */
public final class KnowledgeEngineRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  static final String VERIFY_SQL = buildVerifySql();

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public KnowledgeEngineRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this.dataSource = dataSource;
    this.log = log;
  }

  private static String buildVerifySql() {
    StringBuilder sql =
        new StringBuilder("SELECT has_schema_privilege('knowledge_engine', 'USAGE')")
            .append("  AND NOT has_schema_privilege('knowledge_engine', 'CREATE')");
    for (String table : KnowledgeEngineSchema.allTables()) {
      table(sql, table, "SELECT", true);
      table(sql, table, "INSERT", !KnowledgeEngineSchema.RUNTIME_READ_ONLY.contains(table));
      table(sql, table, "UPDATE", table.equals(KnowledgeEngineSchema.RUNTIME_TABLE_UPDATABLE));
      table(sql, table, "DELETE", KnowledgeEngineSchema.RUNTIME_DELETABLE.contains(table));
      table(sql, table, "TRUNCATE", false);
      table(sql, table, "REFERENCES", false);
      table(sql, table, "TRIGGER", false);
    }
    for (Map.Entry<String, List<String>> entry : KnowledgeEngineSchema.RUNTIME_COLUMN_UPDATES.entrySet()) {
      for (String column : entry.getValue()) {
        sql.append("  AND COALESCE(has_column_privilege(to_regclass('knowledge_engine.")
            .append(entry.getKey())
            .append("'), '")
            .append(column)
            .append("', 'UPDATE'), false)");
      }
    }
    // ...and NO other column of any V016 table is updatable (the outbox is the one table-level exception)
    String allowed =
        KnowledgeEngineSchema.RUNTIME_COLUMN_UPDATES.entrySet().stream()
            .flatMap(e -> e.getValue().stream().map(c -> "'" + e.getKey() + "." + c + "'"))
            .collect(Collectors.joining(", "));
    String known = KnowledgeEngineSchema.allTables().stream().map(t -> "'" + t + "'").collect(Collectors.joining(", "));
    sql.append("  AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a")
        .append(" JOIN pg_catalog.pg_class c ON c.oid = a.attrelid")
        .append(" JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace")
        .append(" WHERE n.nspname = 'knowledge_engine' AND c.relkind = 'r' AND a.attnum > 0 AND NOT a.attisdropped")
        .append(" AND c.relname IN (").append(known).append(")")
        .append(" AND c.relname <> '").append(KnowledgeEngineSchema.RUNTIME_TABLE_UPDATABLE).append("'")
        .append(" AND has_column_privilege(c.oid, a.attnum, 'UPDATE')")
        .append(" AND (c.relname || '.' || a.attname) NOT IN (").append(allowed).append("))");
    return sql.toString();
  }

  private static void table(StringBuilder sql, String table, String privilege, boolean expected) {
    sql.append("  AND ")
        .append(expected ? "" : "NOT ")
        .append("COALESCE(has_table_privilege(to_regclass('knowledge_engine.")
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
      adequate = jdbc.queryForObject(VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine runtime role could not be verified against its schema — the"
              + " knowledge_engine schema / tables are missing or unreadable. Run the platform"
              + " migrations and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine runtime role does not match its canonical least-privilege boundary"
              + " (expected: schema USAGE without CREATE + SELECT on every knowledge_engine table +"
              + " INSERT on every table except knowledge_engine_role_grant / backfill_checkpoint +"
              + " column-scoped UPDATE only on the V016 CAS / repoint columns + table UPDATE only on"
              + " platform_outbox + DELETE only on block_concept / edge / stale_dependency_queue + NO"
              + " TRUNCATE / REFERENCES / TRIGGER). Provision the role BEFORE running the platform migrations, or run the"
              + " migrations again after the role exists, and restart.");
    }

    log.info(
        "knowledge_engine.runtime.privileges.verified",
        "Knowledge Engine runtime role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }
}
