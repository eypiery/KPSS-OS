package dev.kpssos.platform.foundation.migration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.health.MigrationReadinessCheck;
import dev.kpssos.platform.foundation.testsupport.BlockingSession;
import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the migration/runtime PRIVILEGE seam (§M9.6 R3). The migration
 * credential is a schema owner (CREATE / ALTER / DROP); the runtime credential is a plain
 * application role (DML only). A production-shaped startup migration with only the runtime
 * credential fails closed; a blocked migration lock fails within a finite bound.
 */
class MigrationPrivilegeIT {

  private final List<Runnable> cleanups = new ArrayList<>();

  @BeforeEach
  void setUp() {
    cleanups.clear();
  }

  @AfterEach
  void tearDown() {
    // LIFO — datasources close, then DB drops, then the cluster-global roles drop.
    for (int i = cleanups.size() - 1; i >= 0; i--) {
      try {
        cleanups.get(i).run();
      } catch (RuntimeException ignored) {
        // best-effort hygiene
      }
    }
  }

  /** A disposable DB with a schema-owner role and a DML-only runtime role. */
  private final class Seam {
    final String db;
    final String ownerUrl;
    final String runtimeUrl;
    final HikariDataSource ownerDs;
    final HikariDataSource runtimeDs;

    Seam() {
      String suffix = Long.toHexString(System.nanoTime());
      db = "mp_" + suffix;
      String owner = "mp_owner_" + suffix;
      String runtime = "mp_rt_" + suffix;
      String ownerPw = "syn_owner_" + suffix; // synthetic — never a real secret
      String runtimePw = "syn_rt_" + suffix;

      PostgresSupport.execAdmin("CREATE ROLE " + owner + " LOGIN PASSWORD '" + ownerPw + "'");
      PostgresSupport.execAdmin("CREATE ROLE " + runtime + " LOGIN PASSWORD '" + runtimePw + "'");
      String adminUrl = PostgresSupport.createDatabase(db);
      cleanups.add(() -> PostgresSupport.dropDatabaseIfExists(db));
      cleanups.add(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + owner));
      cleanups.add(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + runtime));

      // The owner owns the public schema; the runtime role only ever gets DML, and only on
      // objects the owner will create (ALTER DEFAULT PRIVILEGES set BEFORE any migration).
      PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + owner);
      PostgresSupport.execAdminOn(adminUrl, "GRANT USAGE ON SCHEMA public TO " + runtime);
      // V003 (Account Lifecycle provisioning, §M12.4 Stage 2) creates its OWN schema, so the
      // migration owner needs CREATE on the database. The runtime role never gets it.
      PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + db + " TO " + owner);
      PostgresSupport.execAdminOn(
          adminUrl,
          "ALTER DEFAULT PRIVILEGES FOR ROLE " + owner + " IN SCHEMA public"
              + " GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO " + runtime);

      ownerUrl = adminUrl;
      runtimeUrl = adminUrl;
      ownerDs = PostgresSupport.dataSource(adminUrl, owner, ownerPw);
      runtimeDs = PostgresSupport.dataSource(adminUrl, runtime, runtimePw);
      cleanups.add(ownerDs::close);
      cleanups.add(runtimeDs::close);
    }
  }

  private static FoundationProperties.Migration migrationConfig(boolean runOnStartup, long lockMs, long stmtMs, int retries) {
    FoundationProperties.Migration d = FoundationProperties.Migration.defaults();
    return new FoundationProperties.Migration(
        runOnStartup,
        true,
        "db/migration",
        java.time.Duration.ofMillis(stmtMs),
        java.time.Duration.ofMillis(lockMs),
        retries,
        null,
        d.connectTimeout(),
        d.socketTimeout());
  }

  private static FoundationProperties.Migration defaults(boolean runOnStartup) {
    FoundationProperties.Migration d = FoundationProperties.Migration.defaults();
    return new FoundationProperties.Migration(
        runOnStartup, true, "db/migration", d.statementTimeout(), d.lockTimeout(), d.lockRetryCount(), null,
        d.connectTimeout(), d.socketTimeout());
  }

  // ---- R3E #3 — dedicated owner migrates, runtime becomes usable ---------------

  @Test
  void dedicatedOwnerMigratesAndTheRuntimeRoleCanDoDml() {
    Seam seam = new Seam();
    PlatformMigrationRunner owner =
        new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true));

    MigrationOutcome outcome = owner.migrate();
    assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.UP_TO_DATE);
    // A fresh database applies EVERY committed migration on the classpath — verified against
    // the real committed migration set (MigrationInventory), not a hardcoded count.
    assertThat(outcome.migrationsApplied()).isEqualTo(MigrationInventory.count());
    assertThat(owner.usingDedicatedCredential()).isTrue();

    JdbcClient runtime = JdbcClient.create(seam.runtimeDs);
    runtime
        .sql("INSERT INTO platform_work_queue (work_id, work_type, payload) VALUES (gen_random_uuid(), 'x', '{}'::jsonb)")
        .update();
    assertThat(runtime.sql("SELECT count(*)::int FROM platform_work_queue").query(Integer.class).single())
        .isEqualTo(1);
    // V002 columns are present.
    runtime.sql("SELECT completed_by_token, completed_by_owner FROM platform_work_queue").query().listOfRows();
    runtime.sql("SELECT reservation_token, reservation_expires_at FROM platform_idempotency_key").query().listOfRows();
  }

  // ---- R3E #1 — pre-migrated DB + runtime-only credential verifies at head ------

  @Test
  void preMigratedSchemaVerifiesAtHeadWithTheRuntimeCredentialOnly() {
    Seam seam = new Seam();
    new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true)).migrate();
    // Flyway's history table was created by the owner AFTER the default-privileges grant.
    PostgresSupport.execAdminOn(seam.ownerUrl, "GRANT SELECT ON flyway_schema_history TO PUBLIC");

    PlatformMigrationRunner verifier =
        new PlatformMigrationRunner(new MigrationDataSource(seam.runtimeDs, false), defaults(false));
    MigrationOutcome outcome = verifier.verifyAtHead();

    assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.UP_TO_DATE);
    assertThat(outcome.healthy()).isTrue();
    assertThat(verifier.usingDedicatedCredential()).isFalse();
  }

  // ---- R3E #2 — unapplied schema + runtime-only credential fails closed --------

  @Test
  void unappliedSchemaWithRuntimeOnlyCredentialFailsClosedAndNeverThrows() {
    Seam seam = new Seam();

    PlatformMigrationRunner verifier =
        new PlatformMigrationRunner(new MigrationDataSource(seam.runtimeDs, false), defaults(false));
    MigrationOutcome verify = verifier.verifyAtHead();
    assertThat(verify.status()).isEqualTo(MigrationOutcome.Status.FAILED);
    assertThat(verify.healthy()).isFalse();

    // And if it tried to actually migrate with the DML-only role: CREATE is denied -> FAILED,
    // returned (not thrown), with a sanitized detail.
    PlatformMigrationRunner blocked =
        new PlatformMigrationRunner(new MigrationDataSource(seam.runtimeDs, false), defaults(true));
    MigrationOutcome migrate = blocked.migrate();
    assertThat(migrate.status()).isEqualTo(MigrationOutcome.Status.FAILED);
    assertThat(migrate.detail()).doesNotContain("jdbc:postgresql");
    assertThat(migrate.detail().toLowerCase())
        .doesNotContain(PostgresSupport.adminPassword().toLowerCase());
  }

  // ---- R3E #4 — runtime role cannot CREATE / ALTER / DROP ----------------------

  @Test
  void theRuntimeRoleHasDmlButNoDdlPrivilege() {
    Seam seam = new Seam();
    new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true)).migrate();

    JdbcClient runtime = JdbcClient.create(seam.runtimeDs);

    assertThatThrownBy(() -> runtime.sql("CREATE TABLE mp_evil (id int)").update())
        .isInstanceOf(org.springframework.dao.DataAccessException.class)
        .hasStackTraceContaining("permission denied");
    assertThatThrownBy(
            () -> runtime.sql("ALTER TABLE platform_work_queue ADD COLUMN mp_evil int").update())
        .isInstanceOf(org.springframework.dao.DataAccessException.class)
        .hasStackTraceContaining("must be owner");
    assertThatThrownBy(() -> runtime.sql("DROP TABLE platform_idempotency_key").update())
        .isInstanceOf(org.springframework.dao.DataAccessException.class)
        .hasStackTraceContaining("must be owner");
    assertThat(
            JdbcClient.create(seam.runtimeDs)
                .sql("SELECT count(*)::int FROM platform_idempotency_key")
                .query(Integer.class)
                .single())
        .as("the DROP was refused — the table is still there")
        .isEqualTo(0);

    // DML still works.
    runtime
        .sql("INSERT INTO platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
            + " VALUES (gen_random_uuid(), 't', 'v1', 'a', '1', '{}'::jsonb)")
        .update();
  }

  // ---- R3E #5 — request-path and migration credentials are distinct -----------

  @Test
  void theMigrationCredentialAndTheRuntimeCredentialAreNotTheSameRole() {
    Seam seam = new Seam();
    PlatformMigrationRunner owner =
        new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true));
    owner.migrate();

    String migrationRole =
        JdbcClient.create(owner.migrationDataSourceForTest())
            .sql("SELECT current_user")
            .query(String.class)
            .single();
    String runtimeRole =
        JdbcClient.create(seam.runtimeDs).sql("SELECT current_user").query(String.class).single();

    assertThat(migrationRole).isNotEqualTo(runtimeRole);
    assertThat(migrationRole).startsWith("mp_owner_");
    assertThat(runtimeRole).startsWith("mp_rt_");
  }

  // ---- R3E #6 — a blocked migration lock fails within a finite bound ----------

  @Test
  void aBlockedMigrationLockFailsWithinAFiniteBound() {
    Seam seam = new Seam();
    // Bring the schema to V001 only, so V002 (which ALTERs platform_work_queue) is pending.
    dev.kpssos.platform.foundation.testsupport.PlatformSchema.applyTo(seam.ownerDs, "1");

    PlatformMigrationRunner runner =
        new PlatformMigrationRunner(
            new MigrationDataSource(seam.ownerDs, true),
            migrationConfig(true, 250L, 3_000L, 1)); // lock_timeout 250ms, statement_timeout 3s, 1 lock retry

    try (BlockingSession lock =
        BlockingSession.lockTable(
            seam.ownerUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword(),
            "platform_work_queue")) {
      long startedAt = System.nanoTime();
      MigrationOutcome outcome = runner.migrate();
      long elapsedMs = (System.nanoTime() - startedAt) / 1_000_000;

      assertThat(outcome.status()).isEqualTo(MigrationOutcome.Status.FAILED);
      assertThat(outcome.healthy()).isFalse();
      assertThat(outcome.detail()).doesNotContain("jdbc:postgresql");
      assertThat(elapsedMs).as("bounded, not hung").isLessThan(30_000);
    }

    // The lock is released; a normal re-run now reaches head.
    assertThat(
            new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true))
                .migrate()
                .healthy())
        .isTrue();
    assertThat(PostgresSupport.lingeringSessions(seam.db)).as("no orphan migration session").isZero();
  }

  // ---- R3E #7 — a repeated migration is a safe no-op -------------------------

  @Test
  void aRepeatedMigrationIsANoOp() {
    Seam seam = new Seam();
    PlatformMigrationRunner owner =
        new PlatformMigrationRunner(new MigrationDataSource(seam.ownerDs, true), defaults(true));

    int committed = MigrationInventory.count();
    assertThat(owner.migrate().migrationsApplied()).isEqualTo(committed);
    MigrationOutcome second = owner.migrate();
    assertThat(second.status()).isEqualTo(MigrationOutcome.Status.UP_TO_DATE);
    assertThat(second.migrationsApplied()).isZero();

    long versions =
        JdbcClient.create(seam.ownerDs)
            .sql("SELECT count(*)::bigint FROM flyway_schema_history WHERE version IS NOT NULL AND success")
            .query(Long.class)
            .single();
    assertThat(versions).isEqualTo(committed);
  }

  // ---- R3E #8 — a failed migration keeps readiness down and startup fails closed

  @Test
  void aFailedMigrationKeepsReadinessDownAndFailClosedStartupAborts() {
    Seam seam = new Seam();
    PlatformMigrationRunner runner =
        new PlatformMigrationRunner(new MigrationDataSource(seam.runtimeDs, false), defaults(true));

    runner.migrate(); // runtime role cannot CREATE -> FAILED (returned, not thrown)
    assertThat(runner.lastOutcome().healthy()).isFalse();

    MigrationReadinessCheck readiness = new MigrationReadinessCheck(runner);
    assertThat(readiness.check().healthy()).isFalse();

    MigrationStartupRunner startup = new MigrationStartupRunner(runner);
    Throwable thrown = catchThrowable(() -> startup.run(null));
    assertThat(thrown).isInstanceOf(IllegalStateException.class);
    assertThat(String.valueOf(thrown.getMessage())).contains("Startup migration gate failed");
  }
}
