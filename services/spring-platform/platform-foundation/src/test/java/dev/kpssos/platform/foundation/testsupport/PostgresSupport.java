package dev.kpssos.platform.foundation.testsupport;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/**
 * A single real PostgreSQL 17 container shared across the integration suite (Testcontainers
 * singleton pattern). Real engine — never H2. Ryuk removes the container after the JVM exits.
 * Additional disposable databases (backbone, synthetic contexts) are created inside it.
 */
public final class PostgresSupport {

  public static final PostgreSQLContainer<?> CONTAINER =
      new PostgreSQLContainer<>(DockerImageName.parse("postgres:17-alpine"))
          .withDatabaseName("kpss_platform")
          .withUsername("kpss_admin")
          .withPassword("kpss_admin_pw");

  static {
    CONTAINER.start();
  }

  private PostgresSupport() {}

  public static String adminJdbcUrl() {
    return CONTAINER.getJdbcUrl();
  }

  public static String adminUser() {
    return CONTAINER.getUsername();
  }

  public static String adminPassword() {
    return CONTAINER.getPassword();
  }

  public static HikariDataSource adminDataSource() {
    return dataSource(CONTAINER.getJdbcUrl(), CONTAINER.getUsername(), CONTAINER.getPassword());
  }

  public static HikariDataSource dataSource(String jdbcUrl, String user, String password) {
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(jdbcUrl);
    config.setUsername(user);
    config.setPassword(password);
    config.setMaximumPoolSize(4);
    config.setConnectionTimeout(5_000);
    config.setPoolName("it-" + Integer.toHexString(System.identityHashCode(jdbcUrl + user)));
    return new HikariDataSource(config);
  }

  /**
   * A Hikari pool shaped like the dedicated migration pool but with EXPLICIT, tiny pgjdbc
   * network read bounds — for the migration-network-boundedness regression tests. The
   * pgjdbc {@code connectTimeout} / {@code socketTimeout} driver properties are what bound a
   * blocked physical connect; Hikari's own {@code connectionTimeout} sits just above one
   * driver cycle so it surfaces the driver failure promptly instead of masking it.
   * {@code initializationFailTimeout=-1} so the pool does not eager-connect — the timed
   * call is the migration itself.
   */
  public static HikariDataSource boundedMigrationPool(
      String jdbcUrl, String user, String password, int connectTimeoutSeconds, int socketTimeoutSeconds) {
    HikariConfig config = new HikariConfig();
    config.setJdbcUrl(jdbcUrl);
    config.setUsername(user);
    config.setPassword(password);
    config.setMaximumPoolSize(2);
    config.setConnectionTimeout(Math.max(connectTimeoutSeconds, socketTimeoutSeconds) * 1_000L + 3_000L);
    config.setInitializationFailTimeout(-1);
    config.setPoolName("bounded-mig-" + Long.toHexString(System.nanoTime()));
    config.addDataSourceProperty("connectTimeout", String.valueOf(connectTimeoutSeconds));
    config.addDataSourceProperty("socketTimeout", String.valueOf(socketTimeoutSeconds));
    return new HikariDataSource(config);
  }

  /** CREATE DATABASE {name}; returns its JDBC URL (admin credentials). */
  public static String createDatabase(String name) {
    execIgnore("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
    execAdmin("CREATE DATABASE " + name);
    String base = CONTAINER.getJdbcUrl();
    int q = base.indexOf('?');
    String query = q >= 0 ? base.substring(q) : "";
    String prefix = base.substring(0, base.lastIndexOf('/') + 1);
    return prefix + name + query;
  }

  public static void dropDatabaseIfExists(String name) {
    execIgnore("DROP DATABASE IF EXISTS " + name + " WITH (FORCE)");
  }

  public static void execAdmin(String sql) {
    try (Connection c =
            DriverManager.getConnection(
                CONTAINER.getJdbcUrl(), CONTAINER.getUsername(), CONTAINER.getPassword());
        Statement s = c.createStatement()) {
      s.execute(sql);
    } catch (Exception e) {
      throw new IllegalStateException("admin SQL failed: " + sql, e);
    }
  }

  /** Run admin SQL against a SPECIFIC database URL (e.g. to GRANT inside a freshly created DB). */
  public static void execAdminOn(String jdbcUrl, String sql) {
    try (Connection c = DriverManager.getConnection(jdbcUrl, CONTAINER.getUsername(), CONTAINER.getPassword());
        Statement s = c.createStatement()) {
      s.execute(sql);
    } catch (Exception e) {
      throw new IllegalStateException("admin SQL failed on " + jdbcUrl + ": " + sql, e);
    }
  }

  public static void execIgnore(String sql) {
    try {
      execAdmin(sql);
    } catch (RuntimeException ignored) {
      // best-effort cleanup
    }
  }

  /** A single scalar query against the admin connection. */
  public static long scalar(String sql) {
    try (Connection c =
            DriverManager.getConnection(
                CONTAINER.getJdbcUrl(), CONTAINER.getUsername(), CONTAINER.getPassword());
        Statement s = c.createStatement();
        java.sql.ResultSet rs = s.executeQuery(sql)) {
      return rs.next() ? rs.getLong(1) : 0;
    } catch (Exception e) {
      throw new IllegalStateException("admin query failed: " + sql, e);
    }
  }

  /**
   * Backend sessions on {@code dbName} that are still {@code active} (running a query) or
   * {@code idle in transaction}. After a bounded operation completes / times out there
   * must be none left behind (DB HYGIENE).
   */
  public static long lingeringSessions(String dbName) {
    return scalar(
        "SELECT count(*) FROM pg_stat_activity"
            + " WHERE datname = '" + dbName + "'"
            + " AND pid <> pg_backend_pid()"
            + " AND state IN ('active', 'idle in transaction', 'idle in transaction (aborted)')");
  }

  /** Locks NOT yet granted (a session blocked on a lock) on {@code dbName}. */
  public static long ungrantedLocks(String dbName) {
    return scalar(
        "SELECT count(*) FROM pg_locks l"
            + " JOIN pg_database d ON d.oid = l.database"
            + " WHERE d.datname = '" + dbName + "' AND NOT l.granted");
  }
}
