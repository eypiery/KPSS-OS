package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A deterministic runtime-privilege gate for the Preparation context (§M28 / §M9.6 R3), mirroring
 * {@code ExamCatalogRuntimePrivilegeGuard}'s discipline: plain table GRANTs, no stored-procedure
 * mutation primitives. Runs just after the foundation migration gate at startup and FAILS CLOSED
 * for EITHER an under-privileged OR an over-privileged runtime identity.
 *
 * <p>The expected boundary is exactly V011's: the Preparation and compatibility-map tables are
 * immutable (SELECT + INSERT only); the selected pointer is SELECT + INSERT with UPDATE on
 * {@code preparation_id} / {@code updated_at} ONLY (its owner column can never be rewritten) and no
 * DELETE; the checkpoint and outbox tables add UPDATE; nothing has DELETE.
 */
public final class PreparationRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  private static final String VERIFY_SQL = buildVerifySql();

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public PreparationRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this.dataSource = dataSource;
    this.log = log;
  }

  private static String buildVerifySql() {
    StringBuilder sql = new StringBuilder("SELECT has_schema_privilege('preparation', 'USAGE')");
    // immutable tables: read + append only
    for (String table : new String[] {"preparation", "legacy_user_preparation_map"}) {
      table(sql, table, "SELECT", true);
      table(sql, table, "INSERT", true);
      table(sql, table, "UPDATE", false);
      table(sql, table, "DELETE", false);
    }
    // the selected pointer: it may MOVE (column-level UPDATE) but its owner never changes
    table(sql, "selected_preparation", "SELECT", true);
    table(sql, "selected_preparation", "INSERT", true);
    table(sql, "selected_preparation", "UPDATE", false); // table-level UPDATE would include user_id
    table(sql, "selected_preparation", "DELETE", false);
    column(sql, "selected_preparation", "preparation_id", true);
    column(sql, "selected_preparation", "updated_at", true);
    column(sql, "selected_preparation", "user_id", false);
    // mutable-by-design tables: the cursor advances / the relay marks rows; never DELETE
    for (String table : new String[] {"baseline_migration_checkpoint", "platform_outbox"}) {
      table(sql, table, "SELECT", true);
      table(sql, table, "INSERT", true);
      table(sql, table, "UPDATE", true);
      table(sql, table, "DELETE", false);
    }
    return sql.toString();
  }

  private static void table(StringBuilder sql, String table, String privilege, boolean expected) {
    sql.append("  AND ").append(expected ? "" : "NOT ").append("COALESCE(has_table_privilege(to_regclass('preparation.")
        .append(table).append("'), '").append(privilege).append("'), false)");
  }

  private static void column(StringBuilder sql, String table, String column, boolean expected) {
    sql.append("  AND ").append(expected ? "" : "NOT ").append("COALESCE(has_column_privilege(to_regclass('preparation.")
        .append(table).append("'), '").append(column).append("', 'UPDATE'), false)");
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
          "the Preparation runtime role could not be verified against its schema — the preparation"
              + " schema / tables are missing or unreadable. Run the platform migrations and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Preparation runtime role does not match its canonical least-privilege boundary"
              + " (expected: schema USAGE + SELECT/INSERT on the preparation and compatibility-map"
              + " tables + SELECT/INSERT and column-level UPDATE(preparation_id, updated_at) on the"
              + " selected pointer + SELECT/INSERT/UPDATE on the checkpoint and outbox tables + NO"
              + " DELETE anywhere + NO UPDATE on the immutable tables). Provision the role BEFORE"
              + " running the platform migrations, or run the migrations again after the role"
              + " exists, and restart.");
    }

    log.info(
        "preparation.runtime.privileges.verified",
        "Preparation runtime role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }
}
