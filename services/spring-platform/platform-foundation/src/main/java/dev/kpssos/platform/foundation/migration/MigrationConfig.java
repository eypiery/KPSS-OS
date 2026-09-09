package dev.kpssos.platform.foundation.migration;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety;
import javax.sql.DataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Wires the migration runner with a REAL runtime/migration privilege seam (§M9.6 R3).
 *
 * <ul>
 *   <li>a DEDICATED migration credential ({@code kpss.platform.migration.database.*}) is a
 *       schema owner and is used ONLY by {@link PlatformMigrationRunner}; the request path
 *       keeps the plain runtime {@code DataSource} through {@code RuntimeDatabase};
 *   <li>with no dedicated credential the runner falls back to the runtime {@code DataSource}
 *       ONLY in a non-production environment OR when {@code run-on-startup=false} (migrations
 *       are a separate job and readiness verifies the schema is at head, read-only);
 *   <li>a production-shaped runtime with startup migration and no dedicated credential
 *       <b>fails closed</b> at context creation — it never silently runs DDL with the
 *       runtime credential.
 * </ul>
 */
@Configuration(proxyBeanMethods = false)
public class MigrationConfig {

  @Bean(destroyMethod = "closeIfDedicated")
  public MigrationDataSourceHolder migrationDataSourceHolder(
      FoundationProperties properties, DataSource runtimeDataSource) {

    FoundationProperties.Migration migration = properties.migration();

    if (migration.hasDedicatedCredential()) {
      FoundationProperties.MigrationDb db = migration.database();
      // §M9.6 JDBC-URL timeout-precedence — a URL-embedded connect/socket timeout has
      // higher pgjdbc precedence than the driver property we set below and could restore
      // socketTimeout=0. Reject it BEFORE the pool (and any physical connection) exists.
      PostgresJdbcUrlSafety.requireNoReservedTimeoutProperties(
          db.jdbcUrl(),
          "kpss.platform.migration.database.jdbc-url (env KPSS_PLATFORM_MIGRATION_DB_URL)",
          "kpss.platform.migration.connect-timeout / .socket-timeout"
              + " (env KPSS_PLATFORM_MIGRATION_CONNECT_TIMEOUT / KPSS_PLATFORM_MIGRATION_SOCKET_TIMEOUT)");
      HikariConfig config = new HikariConfig();
      config.setJdbcUrl(db.jdbcUrl());
      config.setUsername(db.username());
      config.setPassword(db.password());
      config.setPoolName("kpss-platform-migration");
      config.setMaximumPoolSize(2);
      config.setConnectionTimeout(5_000);
      applyNetworkReadBounds(config, migration);
      HikariDataSource dedicated = new HikariDataSource(config);
      return new MigrationDataSourceHolder(new MigrationDataSource(dedicated, true), dedicated);
    }

    boolean nonProduction = properties.isNonProductionEnvironment();
    if (!nonProduction && migration.runOnStartup()) {
      throw new IllegalStateException(
          "kpss.platform.environment='" + properties.environment()
              + "' with kpss.platform.migration.run-on-startup=true requires a dedicated"
              + " migration credential (kpss.platform.migration.database.jdbc-url). Refusing"
              + " to run startup DDL with the runtime credential (§M9.6 R3).");
    }
    // Non-production, OR run-on-startup=false (migrations are a separate command/job and
    // readiness verifies the schema is already at head).
    return new MigrationDataSourceHolder(new MigrationDataSource(runtimeDataSource, false), null);
  }

  @Bean
  public PlatformMigrationRunner platformMigrationRunner(
      MigrationDataSourceHolder holder, FoundationProperties properties) {
    return new PlatformMigrationRunner(holder.migrationDataSource(), properties.migration());
  }

  /**
   * Explicit FINITE client-side pgjdbc network read bounds on the dedicated migration pool
   * (§M9.6 migration network boundedness). These are DRIVER properties passed through to
   * pgjdbc — distinct from {@link HikariConfig#setConnectionTimeout(long)}, which bounds
   * only pool acquisition and cannot interrupt an in-progress physical socket read. pgjdbc
   * defaults {@code socketTimeout} to {@code 0} (infinite), so a connect / auth /
   * connection-init read against a silent peer would otherwise hang forever — before
   * Flyway's server-side {@code statement_timeout} / {@code lock_timeout} can apply.
   */
  static void applyNetworkReadBounds(HikariConfig config, FoundationProperties.Migration migration) {
    config.addDataSourceProperty("connectTimeout", String.valueOf(migration.connectTimeoutSeconds()));
    config.addDataSourceProperty("socketTimeout", String.valueOf(migration.socketTimeoutSeconds()));
  }

  /** Owns the dedicated pool's lifecycle without exposing a second {@code DataSource} bean. */
  public static final class MigrationDataSourceHolder {

    private final MigrationDataSource migrationDataSource;
    private final HikariDataSource dedicatedPool;

    MigrationDataSourceHolder(MigrationDataSource migrationDataSource, HikariDataSource dedicatedPool) {
      this.migrationDataSource = migrationDataSource;
      this.dedicatedPool = dedicatedPool;
    }

    public MigrationDataSource migrationDataSource() {
      return migrationDataSource;
    }

    public void closeIfDedicated() {
      if (dedicatedPool != null) {
        dedicatedPool.close();
      }
    }
  }
}
