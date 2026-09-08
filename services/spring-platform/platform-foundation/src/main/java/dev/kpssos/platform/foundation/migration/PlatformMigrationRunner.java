package dev.kpssos.platform.foundation.migration;

import dev.kpssos.platform.foundation.FoundationProperties;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.output.MigrateResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * The explicit migration runner — parity with the Node services' {@code migrate.ts}
 * discipline (§DP30):
 *
 * <ul>
 *   <li>an explicit startup / command path ({@link MigrationStartupRunner} calls
 *       {@link #migrate()}; Spring Boot's own Flyway auto-run is disabled);
 *   <li>an idempotent migration history ({@code flyway_schema_history}); a second run
 *       no-ops;
 *   <li>ordered forward migrations ({@code V001__...}, {@code V002__...});
 *   <li>fail closed on failure — the outcome is {@link MigrationOutcome.Status#FAILED} and
 *       readiness stays down; {@link MigrationStartupRunner} additionally aborts startup
 *       when {@code fail-closed} is set;
 *   <li>no silent destructive auto-DDL — {@code clean} is permanently disabled and
 *       Hibernate DDL generation is not on the classpath.
 * </ul>
 *
 * <p>Migration privilege is kept conceptually separate from runtime privilege: this runner
 * uses the {@code migrationDataSource} (which may authenticate as a schema owner), while
 * request-path code uses {@code RuntimeDatabase} with a plain application role.
 */
public class PlatformMigrationRunner {

  private static final Logger LOG = LoggerFactory.getLogger(PlatformMigrationRunner.class);

  private final DataSource migrationDataSource;
  private final FoundationProperties.Migration config;
  private final AtomicReference<MigrationOutcome> lastOutcome = new AtomicReference<>(MigrationOutcome.notRun());

  public PlatformMigrationRunner(DataSource migrationDataSource, FoundationProperties.Migration config) {
    this.migrationDataSource = migrationDataSource;
    this.config = config;
  }

  /** Run pending forward migrations. Never throws for a migration failure — returns FAILED. */
  public synchronized MigrationOutcome migrate() {
    Flyway flyway =
        Flyway.configure()
            .dataSource(migrationDataSource)
            .locations(("classpath:" + config.locations()).split(","))
            .table("flyway_schema_history")
            .baselineOnMigrate(false)
            .cleanDisabled(true)
            .validateMigrationNaming(true)
            .outOfOrder(false)
            .load();
    try {
      MigrateResult result = flyway.migrate();
      String version = result.targetSchemaVersion != null ? result.targetSchemaVersion : "none";
      MigrationOutcome outcome = MigrationOutcome.upToDate(result.migrationsExecuted, version);
      lastOutcome.set(outcome);
      LOG.info(
          "platform migration ok: applied={} head={}", result.migrationsExecuted, version);
      return outcome;
    } catch (FlywayException failure) {
      MigrationOutcome outcome = MigrationOutcome.failed(sanitize(failure));
      lastOutcome.set(outcome);
      LOG.error("platform migration FAILED: {}", outcome.detail());
      return outcome;
    }
  }

  public MigrationOutcome lastOutcome() {
    return lastOutcome.get();
  }

  public boolean failClosed() {
    return config.failClosed();
  }

  public boolean runOnStartup() {
    return config.runOnStartup();
  }

  /** A bounded, non-leaking summary of a Flyway failure. */
  private static String sanitize(FlywayException failure) {
    String message = failure.getMessage();
    if (message == null) {
      return "migration failed";
    }
    String firstLine = message.split("\\R", 2)[0];
    String trimmed = firstLine.length() > 300 ? firstLine.substring(0, 300) : firstLine;
    // Never echo a JDBC URL / credential fragment.
    return trimmed.replaceAll("(?i)jdbc:[^\\s]+", "jdbc:[redacted]").replaceAll("(?i)password=\\S+", "password=[redacted]");
  }
}
