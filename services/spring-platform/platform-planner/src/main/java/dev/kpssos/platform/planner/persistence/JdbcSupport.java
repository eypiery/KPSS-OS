package dev.kpssos.platform.planner.persistence;

import dev.kpssos.platform.planner.port.TextDigest;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Objects;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W8-E — shared plumbing of the Planner JDBC stores (the W7-E {@code JdbcSupport} pattern). Every store binds ONE {@link
 * DataSource} (the runtime pool, or the backfill pool for the backfill's stores). {@link JdbcClient} obtains its
 * connection through Spring's {@code DataSourceUtils}, so a store call made inside a {@link TransactionTemplate} over the
 * same DataSource (the backfill's per-learner transaction, W8-F's apply) joins it; a call made outside runs in auto-commit.
 */
final class JdbcSupport {

  private JdbcSupport() {}

  static JdbcClient jdbc(DataSource dataSource) {
    return JdbcClient.create(Objects.requireNonNull(dataSource, "dataSource"));
  }

  static TransactionTemplate tx(DataSource dataSource) {
    return new TransactionTemplate(new DataSourceTransactionManager(Objects.requireNonNull(dataSource, "dataSource")));
  }

  static OffsetDateTime ts(Instant instant) {
    return instant == null ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
  }

  static Instant instant(ResultSet rs, String column) throws SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value == null ? null : value.toInstant();
  }

  static UUID uuid(ResultSet rs, String column) throws SQLException {
    return rs.getObject(column, UUID.class);
  }

  static Integer nullableInt(ResultSet rs, String column) throws SQLException {
    int value = rs.getInt(column);
    return rs.wasNull() ? null : value;
  }

  /** A digest pair column set ({@code <prefix>_sha256}, {@code <prefix>_length}) as a {@link TextDigest}, or {@code null}. */
  static TextDigest digest(ResultSet rs, String prefix) throws SQLException {
    String sha = rs.getString(prefix + "_sha256");
    if (sha == null) {
      return null;
    }
    return new TextDigest(sha, rs.getInt(prefix + "_length"));
  }

  static String sha(TextDigest d) {
    return d == null ? null : d.sha256();
  }

  static Integer length(TextDigest d) {
    return d == null ? null : d.length();
  }

  /** The SQLSTATE of the first {@link SQLException} in the cause chain, or {@code null}. */
  static String sqlState(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }

  /** Re-throws a refused V020 statement or function call as {@link PlannerStoreException} carrying its SQLSTATE. */
  static PlannerStoreException refused(String operation, DataAccessException e) {
    return new PlannerStoreException(operation + " refused", sqlState(e), e);
  }
}
