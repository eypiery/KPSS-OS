package dev.kpssos.platform.foundation.migration;

import dev.kpssos.platform.foundation.FoundationProperties;
import java.util.concurrent.atomic.AtomicReference;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.MigrationInfo;
import org.flywaydb.core.api.configuration.FluentConfiguration;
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
 *       readiness stays down;
 *   <li>no silent destructive auto-DDL — {@code clean} is permanently disabled and
 *       Hibernate DDL generation is not on the classpath;
 *   <li><b>finite lock / statement bounds</b> (§M9.6 R3D) — a bounded Flyway lock-retry
 *       count plus a per-connection {@code SET lock_timeout} / {@code SET statement_timeout}
 *       via {@code initSql}, so a blocked migration cannot hang startup forever.
 * </ul>
 *
 * <p>Migration privilege is kept separate from runtime privilege: this runner uses the
 * {@link MigrationDataSource} (a schema owner when {@code dedicated}), while request-path
 * code uses {@code RuntimeDatabase} with a plain application role (§M9.6 R3).
 */
public class PlatformMigrationRunner {

  private static final Logger LOG = LoggerFactory.getLogger(PlatformMigrationRunner.class);

  private final MigrationDataSource migrationDataSource;
  private final FoundationProperties.Migration config;
  private final AtomicReference<MigrationOutcome> lastOutcome = new AtomicReference<>(MigrationOutcome.notRun());

  public PlatformMigrationRunner(MigrationDataSource migrationDataSource, FoundationProperties.Migration config) {
    this.migrationDataSource = migrationDataSource;
    this.config = config;
  }

  /** Run pending forward migrations. Never throws for a migration failure — returns FAILED. */
  public synchronized MigrationOutcome migrate() {
    try {
      MigrateResult result = configure().load().migrate();
      String version = result.targetSchemaVersion != null ? result.targetSchemaVersion : "none";
      MigrationOutcome outcome = MigrationOutcome.upToDate(result.migrationsExecuted, version);
      lastOutcome.set(outcome);
      LOG.info(
          "platform migration ok: applied={} head={} dedicatedCredential={}",
          result.migrationsExecuted,
          version,
          migrationDataSource.dedicated());
      return outcome;
    } catch (FlywayException failure) {
      MigrationOutcome outcome = MigrationOutcome.failed(sanitize(failure));
      lastOutcome.set(outcome);
      LOG.error("platform migration FAILED: {}", outcome.detail());
      return outcome;
    }
  }

  /**
   * Read-only verification that the schema is at head (§M9.6 R3B) — used when startup
   * migration is disabled and migrations run as a separate job. Does NOT apply anything and
   * does NOT need schema-owner rights (only {@code SELECT} on {@code flyway_schema_history}).
   */
  public synchronized MigrationOutcome verifyAtHead() {
    try {
      Flyway flyway = configure().load();
      MigrationInfo[] pending = flyway.info().pending();
      if (pending.length == 0) {
        MigrationInfo current = flyway.info().current();
        String version = current != null && current.getVersion() != null ? current.getVersion().toString() : "none";
        MigrationOutcome outcome = MigrationOutcome.upToDate(0, version);
        lastOutcome.set(outcome);
        LOG.info("platform migration verify ok: schema at head={}", version);
        return outcome;
      }
      MigrationOutcome outcome =
          MigrationOutcome.failed("schema not at head: " + pending.length + " pending migration(s)");
      lastOutcome.set(outcome);
      LOG.error("platform migration verify FAILED: {}", outcome.detail());
      return outcome;
    } catch (FlywayException failure) {
      MigrationOutcome outcome = MigrationOutcome.failed(sanitize(failure));
      lastOutcome.set(outcome);
      LOG.error("platform migration verify FAILED: {}", outcome.detail());
      return outcome;
    }
  }

  private FluentConfiguration configure() {
    long statementMs = config.statementTimeoutMs();
    long lockMs = config.lockTimeoutMs();
    return Flyway.configure()
        .dataSource(migrationDataSource.dataSource())
        .locations(("classpath:" + config.locations()).split(","))
        .table("flyway_schema_history")
        .baselineOnMigrate(false)
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .outOfOrder(false)
        // R3D — bounded lock acquisition + a per-connection PostgreSQL deadline.
        .lockRetryCount(config.lockRetries())
        .initSql("SET lock_timeout = '" + lockMs + "ms'; SET statement_timeout = '" + statementMs + "ms'");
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

  public boolean usingDedicatedCredential() {
    return migrationDataSource.dedicated();
  }

  DataSource migrationDataSourceForTest() {
    return migrationDataSource.dataSource();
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
    return dev.kpssos.platform.foundation.logging.Redaction.redactString(
        trimmed.replaceAll("(?i)jdbc:[^\\s]+", "jdbc:[redacted]"));
  }
}
