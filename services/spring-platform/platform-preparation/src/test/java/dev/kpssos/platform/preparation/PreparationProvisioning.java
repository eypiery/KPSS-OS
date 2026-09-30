package dev.kpssos.platform.preparation;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;

/**
 * Test-only provisioning of a disposable Preparation datastore on the shared real PostgreSQL 17
 * container: a fresh database, a dedicated migration-owner role, the context's own non-privileged
 * runtime role, and the REAL committed migrations ({@code classpath:db/migration}, V001 -> head).
 * Mirrors {@code ExamCatalogProvisioning}.
 */
public final class PreparationProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_preparation_app";
  public static final String SCHEMA = "preparation";
  public static final String RUNTIME_PW = "syn_preparation_rt_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private PreparationProvisioning(boolean withRuntimeRole) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "prep_" + suffix;
    this.ownerRole = "prep_owner_" + suffix;
    this.ownerPw = "syn_prep_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withRuntimeRole) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision + run every committed migration as the migration owner; the runtime role is auto-granted. */
  public static PreparationProvisioning migrated() {
    PreparationProvisioning p = new PreparationProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO runtime role present (proves the grant block is a safe no-op). */
  public static PreparationProvisioning migratedWithoutRuntimeRole() {
    PreparationProvisioning p = new PreparationProvisioning(false);
    p.migrate(p.ownerDataSource);
    return p;
  }

  public void migrate(DataSource dataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  public HikariDataSource ownerConnection() {
    return ownerDataSource;
  }

  public HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the ordinary runtime role. Caller closes it. */
  public ContextBoundDataSource newRuntimeDataSource() {
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec("preparation", adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
  }

  @Override
  public void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().run();
      } catch (RuntimeException ignored) {
        // best-effort hygiene
      }
    }
  }
}
