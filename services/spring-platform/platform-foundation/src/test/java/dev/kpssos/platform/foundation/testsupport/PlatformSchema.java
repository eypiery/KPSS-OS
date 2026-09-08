package dev.kpssos.platform.foundation.testsupport;

import javax.sql.DataSource;
import org.flywaydb.core.Flyway;

/**
 * Applies the REAL committed foundation migrations ({@code classpath:db/migration} — V001
 * then V002 …) to a disposable test database, so integration tests exercise the exact
 * production schema (one source of truth) instead of a hand-written {@code CREATE TABLE}
 * that can drift.
 */
public final class PlatformSchema {

  private PlatformSchema() {}

  public static void apply(DataSource dataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  /** Apply only up to (and including) a target version — for "V001-only database" upgrade tests. */
  public static void applyTo(DataSource dataSource, String targetVersion) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .target(targetVersion)
        .load()
        .migrate();
  }
}
