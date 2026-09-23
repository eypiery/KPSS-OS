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
 * own non-privileged runtime role, the dedicated W2-C backfill role, and the REAL committed
 * migrations {@code V001 → V006} ({@code classpath:db/migration}). The V004 / V005 / V006
 * conditional {@code GRANT} blocks wire the runtime and backfill roles automatically because
 * the roles exist before the migration runs.
 *
 * <p>Everything is torn down in {@link #close()} (LIFO): datasources, then the database, then
 * the cluster-global roles. Failsafe runs sequentially so the fixed role names are safe.
 */
public final class AccountLifecycleProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_account_lifecycle_app";
  public static final String BACKFILL_ROLE = "kpss_account_lifecycle_backfill";
  public static final String SCHEMA = "account_lifecycle";
  public static final String RUNTIME_PW = "syn_account_rt_pw"; // synthetic — never a real secret
  public static final String BACKFILL_PW = "syn_account_bf_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private AccountLifecycleProvisioning(boolean withRuntimeRole, boolean withBackfillRole) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "acct_" + suffix;
    this.ownerRole = "acct_owner_" + suffix;
    this.ownerPw = "syn_acct_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withRuntimeRole) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
    }
    if (withBackfillRole) {
      PostgresSupport.execAdmin("CREATE ROLE " + BACKFILL_ROLE + " LOGIN PASSWORD '" + BACKFILL_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE));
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
  public static AccountLifecycleProvisioning rolesOnly() {
    return new AccountLifecycleProvisioning(true, true);
  }

  /** Provision + run V001 → V005 as the migration owner; the runtime + backfill roles are auto-granted. */
  public static AccountLifecycleProvisioning migrated() {
    AccountLifecycleProvisioning p = new AccountLifecycleProvisioning(true, true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + run V001 → V005 with NO runtime / backfill role present (proves the grants are safe no-ops). */
  public static AccountLifecycleProvisioning migratedWithoutRuntimeRole() {
    AccountLifecycleProvisioning p = new AccountLifecycleProvisioning(false, false);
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

  /** A {@link com.zaxxer.hikari.HikariDataSource} authenticated as the migration owner (admin-style). */
  public HikariDataSource ownerConnection() {
    return ownerDataSource;
  }

  /** A pool authenticated as an arbitrary role against this database. */
  public HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  /** A schema-bound {@link ContextBoundDataSource} authenticated as the ordinary runtime role. */
  public ContextBoundDataSource runtimeDataSource() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec("account-lifecycle", adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
    cleanups.push(ds::close);
    return ds;
  }

  /** A schema-bound {@link ContextBoundDataSource} authenticated as the dedicated W2-C backfill role. */
  public ContextBoundDataSource backfillDataSource() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "account-lifecycle-backfill", adminUrl, SCHEMA, BACKFILL_ROLE, BACKFILL_PW, 4));
    cleanups.push(ds::close);
    return ds;
  }

  /**
   * Run a privilege reconciler once as the schema owner (install order role-after-migrate).
   * The reconcilers are SECURITY DEFINER functions owned by the schema owner, so their GRANT /
   * REVOKE execute with owner authority regardless of the caller.
   */
  public void reconcileRuntimePrivilegesAsOwner() {
    org.springframework.jdbc.core.simple.JdbcClient.create(ownerDataSource)
        .sql("SELECT account_lifecycle.reconcile_runtime_privileges()")
        .query()
        .listOfRows();
  }

  public void reconcileBackfillPrivilegesAsOwner() {
    org.springframework.jdbc.core.simple.JdbcClient.create(ownerDataSource)
        .sql("SELECT account_lifecycle.reconcile_backfill_privileges()")
        .query()
        .listOfRows();
  }

  public void reconcileShadowPrivilegesAsOwner() {
    org.springframework.jdbc.core.simple.JdbcClient.create(ownerDataSource)
        .sql("SELECT account_lifecycle.reconcile_shadow_privileges()")
        .query()
        .listOfRows();
  }

  /** Runs the V008 staff-allowlist reconciler once as the schema owner (install order role-after-migrate). */
  public void reconcileStaffAllowlistPrivilegesAsOwner() {
    org.springframework.jdbc.core.simple.JdbcClient.create(ownerDataSource)
        .sql("SELECT account_lifecycle.reconcile_staff_allowlist_privileges()")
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
