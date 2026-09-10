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
 *       another context could borrow;
 *   <li>carry explicit FINITE pgjdbc {@code connectTimeout} / {@code socketTimeout} driver
 *       bounds (§M9.6 — Hikari's own {@code connectionTimeout} bounds only pool
 *       acquisition, not an in-progress physical socket read; pgjdbc's own
 *       {@code socketTimeout} default is {@code 0} / infinite), and the context JDBC URL
 *       may not override those via a query property ({@link PostgresJdbcUrlSafety}).
 * </ul>
 *
 * <p>The synthetic context-A / context-B datasources the DB-boundary integration test
 * provisions and drops prove the M28 rule mechanically; the Account Lifecycle context
 * (Wave 2 W2-B) is the first real business use.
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

    // §M9.6 JDBC-URL timeout-precedence — reject a URL-embedded connect/socket timeout
    // BEFORE the pool (and any physical connection) exists; the finite driver properties
    // set below are the single source of truth for a context datasource too.
    PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(
        spec.jdbcUrl(),
        "the " + spec.contextName() + " context JDBC URL",
        "the context's connect/socket-timeout configuration");
    // Wave 2 W2-B — a bounded-context URL must not carry credentials or a
    // security/override property that pgjdbc would give precedence over this Spec's
    // explicit identity / connection-security policy (W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT).
    PostgresJdbcUrlSafety.requireNoBoundContextIdentityOverride(
        spec.jdbcUrl(), "the " + spec.contextName() + " context JDBC URL");

    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(spec.jdbcUrl());
    config.setUsername(spec.role());
    config.setPassword(spec.rolePassword());
    config.setPoolName("kpss-ctx-" + spec.contextName());
    config.setMaximumPoolSize(Math.max(1, spec.maxPoolSize()));
    // Pool-acquisition bound (not a socket-read bound — see the driver properties below).
    // Kept short so a paused / unreachable context DB surfaces on readiness quickly.
    config.setConnectionTimeout(3_000);
    config.setValidationTimeout(2_000);
    config.setInitializationFailTimeout(-1);
    // Explicit finite client-side pgjdbc network read bounds (SECONDS).
    config.addDataSourceProperty("connectTimeout", String.valueOf(spec.connectTimeoutSeconds()));
    config.addDataSourceProperty("socketTimeout", String.valueOf(spec.socketTimeoutSeconds()));
    // Pin the boundary: unqualified names resolve only inside this context's schema. The
    // schema is a validated plain identifier (Spec compact constructor) and is emitted as a
    // double-quoted identifier literal — a value carrying ',' / ';' / whitespace is rejected
    // before it can reach SQL (Wave 2 W2-B — search_path construction hardening).
    config.setConnectionInitSql(
        "SET search_path TO " + PostgresSchemaName.searchPathLiteral(spec.schema()));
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

  /**
   * A cheap, BOUNDED connectivity probe for readiness — never used on a request path.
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
      int maxPoolSize,
      int connectTimeoutSeconds,
      int socketTimeoutSeconds) {

    public Spec {
      if (contextName == null || schema == null || role == null || jdbcUrl == null) {
        throw new IllegalArgumentException("ContextBoundDataSource.Spec requires contextName/jdbcUrl/schema/role");
      }
      schema = PostgresSchemaName.requireSafe(schema, "the " + contextName + " context");
      connectTimeoutSeconds = clamp(connectTimeoutSeconds, 1, 60, 10);
      socketTimeoutSeconds = clamp(socketTimeoutSeconds, 1, 120, 30);
    }

    /** Convenience: default finite network bounds (10 s connect / 30 s socket). */
    public Spec(String contextName, String jdbcUrl, String schema, String role, String rolePassword, int maxPoolSize) {
      this(contextName, jdbcUrl, schema, role, rolePassword, maxPoolSize, 10, 30);
    }

    private static int clamp(int value, int min, int max, int fallback) {
      if (value <= 0) {
        return fallback;
      }
      return Math.min(max, Math.max(min, value));
    }
  }
}
