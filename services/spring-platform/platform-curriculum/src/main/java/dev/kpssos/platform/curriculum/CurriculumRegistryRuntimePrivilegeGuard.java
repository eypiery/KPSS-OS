package dev.kpssos.platform.curriculum;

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
 * A deterministic runtime-privilege gate for the Curriculum Registry context (§M28 / §M9.6 R3),
 * mirroring {@code AccountLifecycleRuntimePrivilegeGuard}'s discipline at the ORIGINAL
 * (V003-era) baseline complexity: plain table GRANTs, no stored-procedure mutation primitives.
 *
 * <p>Runs just after the foundation migration gate at startup and FAILS CLOSED (aborts startup)
 * for EITHER an under-privileged OR an over-privileged runtime identity — a missing required
 * grant, or a forbidden excess grant (raw UPDATE/DELETE on the immutable curriculum tables).
 */
public final class CurriculumRegistryRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  private static final String VERIFY_SQL = buildVerifySql();

  /**
   * The canonical boundary: the three curriculum tree tables AND the five Topic -> Concept mapping
   * tables (W3-E, V012) are append-only — SELECT + INSERT only, never UPDATE or DELETE; the outbox
   * additionally needs UPDATE (relay mark-processed / mark-failed) but never DELETE.
   */
  private static String buildVerifySql() {
    StringBuilder sql = new StringBuilder("SELECT has_schema_privilege('curriculum_registry', 'USAGE')");
    for (String table :
        new String[] {
          "curriculum_version",
          "curriculum_subject",
          "curriculum_topic",
          "topic_concept_mapping",
          "topic_concept_mapping_entry",
          "topic_concept_mapping_link",
          "topic_concept_mapping_review",
          "topic_concept_mapping_seal"
        }) {
      privilege(sql, table, "SELECT", true);
      privilege(sql, table, "INSERT", true);
      privilege(sql, table, "UPDATE", false);
      privilege(sql, table, "DELETE", false);
    }
    privilege(sql, "platform_outbox", "SELECT", true);
    privilege(sql, "platform_outbox", "INSERT", true);
    privilege(sql, "platform_outbox", "UPDATE", true);
    privilege(sql, "platform_outbox", "DELETE", false);
    return sql.toString();
  }

  private static void privilege(StringBuilder sql, String table, String privilege, boolean expected) {
    sql.append("  AND ")
        .append(expected ? "" : "NOT ")
        .append("COALESCE(has_table_privilege(to_regclass('curriculum_registry.")
        .append(table)
        .append("'), '")
        .append(privilege)
        .append("'), false)");
  }

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public CurriculumRegistryRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this.dataSource = dataSource;
    this.log = log;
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
          "the Curriculum Registry runtime role could not be verified against its schema — the"
              + " curriculum_registry schema / tables are missing or unreadable. Run the platform"
              + " migrations and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Curriculum Registry runtime role does not match its canonical least-privilege"
              + " boundary (expected: schema USAGE + SELECT/INSERT on the version/subject/topic"
              + " tables and on the five topic-concept-mapping tables + SELECT/INSERT/UPDATE on"
              + " the outbox table + NO UPDATE/DELETE on any immutable curriculum or mapping"
              + " table + NO DELETE on the outbox table). Provision the"
              + " role BEFORE running the platform migrations, or run the migrations again after"
              + " the role exists, and restart.");
    }

    log.info(
        "curriculum.runtime.privileges.verified",
        "Curriculum Registry runtime role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }
}
