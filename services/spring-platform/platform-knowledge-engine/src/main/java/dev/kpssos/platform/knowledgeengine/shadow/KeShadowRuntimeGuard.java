package dev.kpssos.platform.knowledgeengine.shadow;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A VERIFY-ONLY check of the shadow consumer's runtime capability (the Account {@code RegistrationShadowRuntimeGuard}
 * precedent). Through the Knowledge Engine runtime DataSource it asserts the runtime role holds EXACTLY its V018
 * boundary:
 *
 * <ul>
 *   <li>SELECT on the four V018 tables, and NO raw INSERT / UPDATE / DELETE / TRUNCATE / REFERENCES / TRIGGER on any;
 *   <li>EXECUTE on the five SECURITY DEFINER write paths;
 *   <li>NO EXECUTE on the append-only trigger function or the internal backfill-settled check.
 * </ul>
 *
 * It never GRANTs, REVOKEs or runs DDL — it only reads {@code has_*_privilege(...)} — and fails closed with
 * {@link PlatformConfigurationException} when the capability is missing or excessive. An operator entry point calls it
 * once before the first drain (the consumer itself is not wired, brief W5-H).
 */
public final class KeShadowRuntimeGuard {

  static final String VERIFY_SQL = buildVerifySql();

  private KeShadowRuntimeGuard() {}

  private static String buildVerifySql() {
    StringBuilder sql = new StringBuilder("SELECT true");
    for (String table : KeShadowSchema.TABLES) {
      String regclass = "to_regclass('knowledge_engine." + table + "')";
      sql.append(" AND COALESCE(has_table_privilege(").append(regclass).append(", 'SELECT'), false)");
      for (String excess : new String[] {"INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"}) {
        sql.append(" AND NOT COALESCE(has_table_privilege(").append(regclass).append(", '").append(excess).append("'), false)");
      }
    }
    for (String function : KeShadowSchema.DEFINER_FUNCTIONS) {
      sql.append(" AND COALESCE(has_function_privilege(to_regprocedure('").append(function).append("'), 'EXECUTE'), false)");
    }
    for (String internal : KeShadowSchema.INTERNAL_FUNCTIONS) {
      sql.append(" AND NOT COALESCE(has_function_privilege(to_regprocedure('").append(internal).append("'), 'EXECUTE'), false)");
    }
    return sql.toString();
  }

  /**
   * @throws PlatformConfigurationException when the runtime capability is missing or over-broad. Never repairs.
   */
  public static void verify(ContextBoundDataSource runtime) {
    JdbcTemplate jdbc = new JdbcTemplate(runtime.dataSource());
    jdbc.setQueryTimeout(5); // seconds — bounded, read-only
    Boolean adequate;
    try {
      adequate = jdbc.queryForObject(VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine shadow consumer capability could not be verified — the V018 objects are missing or"
              + " unreadable. Run the platform migrations (with the runtime role provisioned first) and restart.");
    }
    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Knowledge Engine runtime role does not match the shadow consumer's least-privilege boundary (expected:"
              + " SELECT on the receipt / apply cursor / parity incident / parity report tables with NO raw DML, EXECUTE on"
              + " the five V018 SECURITY DEFINER functions, NO EXECUTE on the append-only trigger function or the internal"
              + " backfill-settled check).");
    }
  }
}
