package dev.kpssos.platform.foundation.persistence;

import java.sql.SQLException;
import java.sql.SQLTimeoutException;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Application-controlled PostgreSQL statement/lock bounds (§M9.6 R2). These are actual
 * PostgreSQL semantics — {@code SET LOCAL} scoped to the current transaction (released on
 * commit/rollback, never leaked through the pool) — NOT a cosmetic {@code Future.cancel()}
 * that leaves a server-side query running, and NOT a bound on the low-level durable-COMMIT
 * critical section (that stays DB-engine responsibility for DEV_READY, §M9.3 governance).
 */
public final class SqlSafety {

  /** PostgreSQL SQLSTATE: query cancelled / {@code statement_timeout}. */
  public static final String QUERY_CANCELED = "57014";

  /** PostgreSQL SQLSTATE: lock not available / {@code lock_timeout}. */
  public static final String LOCK_NOT_AVAILABLE = "55P03";

  private SqlSafety() {}

  /**
   * Set transaction-local {@code statement_timeout} + {@code lock_timeout} (milliseconds).
   * MUST be called inside a transaction. {@code set_config(..., is_local := true)} is
   * exactly the M9.3-hardened approach — a server-side deadline that fires even if an
   * application cancellation signal is lost.
   */
  public static void applyLocalTimeouts(JdbcClient jdbc, int statementTimeoutMs, int lockTimeoutMs) {
    jdbc.sql("SELECT set_config('statement_timeout', ?, true)")
        .param(String.valueOf(Math.max(1, statementTimeoutMs)))
        .query(String.class)
        .single();
    jdbc.sql("SELECT set_config('lock_timeout', ?, true)")
        .param(String.valueOf(Math.max(1, lockTimeoutMs)))
        .query(String.class)
        .single();
  }

  /**
   * True when {@code t} (or a cause) is a PostgreSQL statement/lock timeout or cancellation —
   * classified by SQLSTATE / typed exception, never by parsing an English message (§M9.6 R2E).
   */
  public static boolean isTimeoutOrCancellation(Throwable t) {
    for (Throwable c = t; c != null; c = c.getCause()) {
      if (c instanceof SQLTimeoutException || c instanceof QueryTimeoutException) {
        return true;
      }
      if (c instanceof SQLException sql) {
        String state = sql.getSQLState();
        if (QUERY_CANCELED.equals(state) || LOCK_NOT_AVAILABLE.equals(state)) {
          return true;
        }
      }
      if (c == c.getCause()) {
        break;
      }
    }
    return false;
  }
}
