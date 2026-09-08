package dev.kpssos.platform.foundation.migration;

/**
 * The result of a migration run. A safe, low-cardinality summary — never a URL, a
 * credential or a driver stack trace.
 */
public record MigrationOutcome(Status status, int migrationsApplied, String currentVersion, String detail) {

  public enum Status {
    /** Never attempted in this process. */
    NOT_RUN,
    /** Schema is at the head revision (this run applied 0 or more migrations). */
    UP_TO_DATE,
    /** A migration failed; readiness must stay down until it is resolved. */
    FAILED
  }

  public static MigrationOutcome notRun() {
    return new MigrationOutcome(Status.NOT_RUN, 0, null, "migration not run");
  }

  public static MigrationOutcome upToDate(int applied, String version) {
    return new MigrationOutcome(Status.UP_TO_DATE, applied, version, "schema at head");
  }

  public static MigrationOutcome failed(String detail) {
    return new MigrationOutcome(Status.FAILED, 0, null, detail);
  }

  public boolean healthy() {
    return status == Status.UP_TO_DATE;
  }
}
