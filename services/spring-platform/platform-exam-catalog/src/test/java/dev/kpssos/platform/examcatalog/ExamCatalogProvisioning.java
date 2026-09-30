package dev.kpssos.platform.examcatalog;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;

/**
 * Test-only provisioning of a disposable Exam Catalog datastore on the shared real PostgreSQL 17
 * container: a fresh database, a dedicated migration-owner role, the context's own
 * non-privileged runtime role, and the REAL committed migrations {@code V001 -> V010} ({@code
 * classpath:db/migration}). Mirrors {@code CurriculumRegistryProvisioning}.
 */
public final class ExamCatalogProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_exam_catalog_app";
  public static final String SCHEMA = "exam_catalog";
  public static final String RUNTIME_PW = "syn_examcatalog_rt_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private ExamCatalogProvisioning(boolean withRuntimeRole) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "exca_" + suffix;
    this.ownerRole = "exca_owner_" + suffix;
    this.ownerPw = "syn_exca_owner_" + suffix;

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

  /** Provision the role + database but do NOT run migrations yet (privilege-seam tests). */
  public static ExamCatalogProvisioning rolesOnly() {
    return new ExamCatalogProvisioning(true);
  }

  /** Provision + run V001 -> V010 as the migration owner; the runtime role is auto-granted. */
  public static ExamCatalogProvisioning migrated() {
    ExamCatalogProvisioning p = new ExamCatalogProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + run V001 -> V010 with NO runtime role present (proves the grant is a safe no-op). */
  public static ExamCatalogProvisioning migratedWithoutRuntimeRole() {
    ExamCatalogProvisioning p = new ExamCatalogProvisioning(false);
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
        ContextBoundDataSource.create(new ContextBoundDataSource.Spec("exam-catalog", adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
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
