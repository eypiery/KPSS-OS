package dev.kpssos.platform.curriculum;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;

/**
 * Test-only provisioning of a disposable Curriculum Registry datastore on the shared real
 * PostgreSQL 17 container: a fresh database, a dedicated migration-owner role, the context's
 * own non-privileged runtime role, and the REAL committed migrations {@code V001 -> V009}
 * ({@code classpath:db/migration}). The V009 conditional {@code GRANT} block wires the runtime
 * role automatically because the role exists before the migration runs — mirrors {@code
 * AccountLifecycleProvisioning}.
 *
 * <p>Everything is torn down in {@link #close()} (LIFO). Failsafe runs sequentially so the
 * fixed role name is safe.
 */
public final class CurriculumRegistryProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_curriculum_registry_app";
  public static final String SCHEMA = "curriculum_registry";
  public static final String RUNTIME_PW = "syn_curriculum_rt_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private CurriculumRegistryProvisioning(boolean withRuntimeRole) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "curr_" + suffix;
    this.ownerRole = "curr_owner_" + suffix;
    this.ownerPw = "syn_curr_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withRuntimeRole) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    // The migration owner: DDL on public (V001/V002) + CREATE on the database (V003+ CREATE SCHEMA).
    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision the role + database but do NOT run migrations yet (privilege-seam tests). */
  public static CurriculumRegistryProvisioning rolesOnly() {
    return new CurriculumRegistryProvisioning(true);
  }

  /** Provision + run V001 -> V009 as the migration owner; the runtime role is auto-granted. */
  public static CurriculumRegistryProvisioning migrated() {
    CurriculumRegistryProvisioning p = new CurriculumRegistryProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + run V001 -> V009 with NO runtime role present (proves the grant is a safe no-op). */
  public static CurriculumRegistryProvisioning migratedWithoutRuntimeRole() {
    CurriculumRegistryProvisioning p = new CurriculumRegistryProvisioning(false);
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

  /** A schema-bound {@link ContextBoundDataSource} authenticated as the ordinary runtime role. */
  public ContextBoundDataSource runtimeDataSource() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("curriculum-registry", adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
    cleanups.push(ds::close);
    return ds;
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
