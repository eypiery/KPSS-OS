package dev.kpssos.platform.foundation.persistence;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The executable "one authoritative datastore boundary per context" convention (§M28).
 *
 * <p>A bounded context is handed a {@link ContextBoundDataSource} whose connections:
 *
 * <ul>
 *   <li>authenticate as that context's <b>own non-privileged DB role</b> — never a
 *       schema-owner / admin role, never a shared universal role;
 *   <li>pin {@code search_path} to that context's <b>own schema</b> via a connection-init
 *       statement, so an unqualified table name can only resolve inside the boundary;
 *   <li>are created from a fresh pool — there is no shared {@code JdbcTemplate} that
 *       another context could borrow.
 * </ul>
 *
 * <p>This foundation registers NO business context, so the only real instances are the
 * synthetic context-A / context-B datasources the DB-boundary integration test provisions
 * and drops. It proves the M28 rule mechanically without inventing a business context.
 */
public final class ContextBoundDataSource implements AutoCloseable {

  private final String contextName;
  private final String schema;
  private final String role;
  private final HikariDataSource dataSource;
  private final JdbcClient jdbcClient;

  private ContextBoundDataSource(Spec spec) {
    this.contextName = spec.contextName();
    this.schema = spec.schema();
    this.role = spec.role();

    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(spec.jdbcUrl());
    config.setUsername(spec.role());
    config.setPassword(spec.rolePassword());
    config.setPoolName("kpss-ctx-" + spec.contextName());
    config.setMaximumPoolSize(Math.max(1, spec.maxPoolSize()));
    config.setConnectionTimeout(5_000);
    // Pin the boundary: unqualified names resolve only inside this context's schema.
    config.setConnectionInitSql("SET search_path TO " + spec.schema());
    this.dataSource = new HikariDataSource(config);
    this.jdbcClient = JdbcClient.create(this.dataSource);
  }

  public static ContextBoundDataSource create(Spec spec) {
    return new ContextBoundDataSource(spec);
  }

  public String contextName() {
    return contextName;
  }

  public String schema() {
    return schema;
  }

  public String role() {
    return role;
  }

  public DataSource dataSource() {
    return dataSource;
  }

  public JdbcClient jdbc() {
    return jdbcClient;
  }

  @Override
  public void close() {
    dataSource.close();
  }

  /** The immutable description of a context's datastore boundary. */
  public record Spec(
      String contextName,
      String jdbcUrl,
      String schema,
      String role,
      String rolePassword,
      int maxPoolSize) {

    public Spec {
      if (contextName == null || schema == null || role == null || jdbcUrl == null) {
        throw new IllegalArgumentException("ContextBoundDataSource.Spec requires contextName/jdbcUrl/schema/role");
      }
    }
  }
}
