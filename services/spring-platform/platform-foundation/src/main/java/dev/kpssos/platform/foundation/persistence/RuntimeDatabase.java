package dev.kpssos.platform.foundation.persistence;

import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * The single sanctioned runtime data-access point for the foundation. It exposes a
 * {@link JdbcClient} bound to the application's own runtime {@link DataSource} and nothing
 * else — there is deliberately no arbitrary-schema query helper, no shared admin
 * {@code JdbcTemplate}, and no way to reach a sibling context's schema (§M28,
 * "NO CROSS-CONTEXT TABLE ACCESS").
 *
 * <p>The runtime credential is a plain application role: it can read/write the foundation
 * tables in its own schema and has no schema-owner / admin privilege (that is a separate
 * migration credential — see {@code dev.kpssos.platform.foundation.migration}).
 *
 * <p>A future bounded context does NOT inject this bean. It builds its own
 * {@link ContextBoundDataSource} for its own schema + role.
 */
@Component
public class RuntimeDatabase {

  private final JdbcClient jdbcClient;
  private final DataSource dataSource;

  public RuntimeDatabase(JdbcClient jdbcClient, DataSource dataSource) {
    this.jdbcClient = jdbcClient;
    this.dataSource = dataSource;
  }

  public JdbcClient jdbc() {
    return jdbcClient;
  }

  DataSource dataSource() {
    return dataSource;
  }

  /**
   * A cheap, BOUNDED connectivity probe for readiness — never used on the request path.
   * {@link java.sql.Connection#isValid(int)} carries its own timeout so a hung / paused DB
   * cannot block readiness at the socket level.
   */
  public boolean ping() {
    try (java.sql.Connection connection = dataSource.getConnection()) {
      return connection.isValid(2);
    } catch (Exception unreachable) {
      return false;
    }
  }
}
