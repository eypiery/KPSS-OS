package dev.kpssos.platform.examcatalog;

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
 * A deterministic runtime-privilege gate for the Exam Catalog context (§M28 / §M9.6 R3), mirroring
 * {@code CurriculumRegistryRuntimePrivilegeGuard}'s discipline: plain table GRANTs, no
 * stored-procedure mutation primitives. Runs just after the foundation migration gate at startup
 * and FAILS CLOSED for EITHER an under-privileged OR an over-privileged runtime identity.
 */
public final class ExamCatalogRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  private static final String VERIFY_SQL =
      "SELECT"
          + "  has_schema_privilege('exam_catalog', 'USAGE')"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_definition'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_definition'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_definition'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_definition'), 'DELETE'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version'), 'DELETE'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version_section'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version_section'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version_section'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_version_section'), 'DELETE'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.platform_outbox'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.platform_outbox'), 'INSERT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.platform_outbox'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.platform_outbox'), 'DELETE'), false)"
          // W9-K (V022): the insert-only scoring policy table — SELECT/INSERT, never UPDATE/DELETE.
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_scoring_policy'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_scoring_policy'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_scoring_policy'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('exam_catalog.exam_scoring_policy'), 'DELETE'), false)";

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public ExamCatalogRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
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
          "the Exam Catalog runtime role could not be verified against its schema — the"
              + " exam_catalog schema / tables are missing or unreadable. Run the platform"
              + " migrations and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Exam Catalog runtime role does not match its canonical least-privilege boundary"
              + " (expected: schema USAGE + SELECT/INSERT on the definition/version/section"
              + " tables and the scoring policy table + SELECT/INSERT/UPDATE on the outbox table + NO"
              + " UPDATE/DELETE on the immutable exam and scoring policy tables + NO DELETE on the"
              + " outbox table). Provision the role"
              + " BEFORE running the platform migrations, or run the migrations again after the"
              + " role exists, and restart.");
    }

    log.info(
        "examcatalog.runtime.privileges.verified",
        "Exam Catalog runtime role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }
}
