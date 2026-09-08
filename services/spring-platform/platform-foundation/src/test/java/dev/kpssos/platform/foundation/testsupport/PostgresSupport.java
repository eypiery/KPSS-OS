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

  public static void execIgnore(String sql) {
    try {
      execAdmin(sql);
    } catch (RuntimeException ignored) {
      // best-effort cleanup
    }
  }
}
