package dev.kpssos.platform.foundation.migration;

import com.zaxxer.hikari.HikariConfig;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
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
      HikariConfig config = new HikariConfig();
      config.setJdbcUrl(db.jdbcUrl());
      config.setUsername(db.username());
      config.setPassword(db.password());
      config.setPoolName("kpss-platform-migration");
      config.setMaximumPoolSize(2);
      config.setConnectionTimeout(5_000);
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
