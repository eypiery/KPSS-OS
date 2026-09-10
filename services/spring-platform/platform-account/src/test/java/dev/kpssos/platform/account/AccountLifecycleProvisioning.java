package dev.kpssos.platform.account;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;

/**
 * Test-only provisioning of a disposable Account Lifecycle datastore on the shared real
 * PostgreSQL 17 container: a fresh database, a dedicated migration-owner role, the context's
 * own non-privileged runtime role, and the REAL committed migrations {@code V001 → V003}
 * ({@code classpath:db/migration}). The V003 conditional {@code GRANT} block wires the
 * runtime role automatically because the role exists before the migration runs.
 *
 * <p>Everything is torn down in {@link #close()} (LIFO): datasources, then the database,
 * then the cluster-global roles. Failsafe runs sequentially so the fixed role names are safe.
 */
final class AccountLifecycleProvisioning implements AutoCloseable {

  static final String RUNTIME_ROLE = "kpss_account_lifecycle_app";
  static final String SCHEMA = "account_lifecycle";
  static final String RUNTIME_PW = "syn_account_rt_pw"; // synthetic — never a real secret

  final String database;
  final String adminUrl;
  final String ownerRole;
  final String ownerPw;
  final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private AccountLifecycleProvisioning(boolean withRuntimeRole) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "acct_" + suffix;
    this.ownerRole = "acct_owner_" + suffix;
    this.ownerPw = "syn_acct_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withRuntimeRole) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    // The migration owner: DDL on public (V001/V002) + CREATE on the database (V003 CREATE SCHEMA).
    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision the roles + database but do NOT run migrations yet (privilege-seam tests). */
  static AccountLifecycleProvisioning rolesOnly() {
    return new AccountLifecycleProvisioning(true);
  }

  /** Provision + run V001 → V003 as the migration owner; the runtime role is auto-granted by V003. */
  static AccountLifecycleProvisioning migrated() {
    AccountLifecycleProvisioning p = new AccountLifecycleProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + run V001 → V003 with NO runtime role present (proves the V003 grant is a safe no-op). */
  static AccountLifecycleProvisioning migratedWithoutRuntimeRole() {
    AccountLifecycleProvisioning p = new AccountLifecycleProvisioning(false);
    p.migrate(p.ownerDataSource);
    return p;
  }

  void migrate(DataSource dataSource) {
    Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  /** A {@link com.zaxxer.hikari.HikariDataSource} authenticated as the migration owner (admin-style). */
  HikariDataSource ownerConnection() {
    return ownerDataSource;
  }

  /** A pool authenticated as an arbitrary role against this database. */
  HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  /** A schema-bound {@link ContextBoundDataSource} authenticated as the ordinary runtime role. */
  ContextBoundDataSource runtimeDataSource() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("account-lifecycle", adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
    cleanups.push(ds::close);
    return ds;
  }

  /**
   * Run the privilege reconciler once as the schema owner (install order role-after-migrate).
   * The reconciler is a SECURITY DEFINER function owned by the schema owner, so its GRANT /
   * REVOKE execute with owner authority regardless of the caller.
   */
  void reconcileRuntimePrivilegesAsOwner() {
    org.springframework.jdbc.core.simple.JdbcClient.create(ownerDataSource)
        .sql("SELECT account_lifecycle.reconcile_runtime_privileges()")
        .query()
        .listOfRows();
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
