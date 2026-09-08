package dev.kpssos.platform.foundation.testsupport;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;

/**
 * Holds a real PostgreSQL transaction that takes an {@code ACCESS EXCLUSIVE} lock on a
 * table, so any other session's statement touching that table blocks until this session is
 * {@link #close() closed}. Used to prove that the relay's application-controlled
 * {@code statement_timeout} / {@code lock_timeout} give every blocked operation a finite
 * bound — the block is real PostgreSQL lock contention, never a mocked delay.
 */
public final class BlockingSession implements AutoCloseable {

  private final Connection connection;

  private BlockingSession(Connection connection) {
    this.connection = connection;
  }

  /** Open a session that ACCESS EXCLUSIVE-locks {@code table} for the caller to release. */
  public static BlockingSession lockTable(String jdbcUrl, String user, String password, String table) {
    try {
      Connection c = DriverManager.getConnection(jdbcUrl, user, password);
      c.setAutoCommit(false);
      try (Statement s = c.createStatement()) {
        s.execute("LOCK TABLE " + table + " IN ACCESS EXCLUSIVE MODE");
      }
      return new BlockingSession(c);
    } catch (Exception e) {
      throw new IllegalStateException("could not open blocking session on " + table, e);
    }
  }

  @Override
  public void close() {
    try {
      connection.rollback();
    } catch (Exception ignored) {
      // best effort
    }
    try {
      connection.close();
    } catch (Exception ignored) {
      // best effort
    }
  }
}
