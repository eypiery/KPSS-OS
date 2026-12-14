package dev.kpssos.platform.assessment.backfill;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.assessment.AssessmentModule;
import dev.kpssos.platform.assessment.AssessmentSchema;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W9-H test-only provisioning (the {@code LearningProvisioning} form, kept inside the W9-H package so the slice does not
 * depend on another slice's test helper): a fresh database on the shared PostgreSQL 17 container, a migration-owner role,
 * the three Assessment roles of T3 created BEFORE the real committed migrations ({@code classpath:db/migration}, V001 →
 * head, so V021 grants them), and the import-only {@code assessment-backfill} pool as {@value #BACKFILL_ROLE}. All
 * credentials are synthetic.
 */
final class W9hBackfillDatabase implements AutoCloseable {

  static final String APP_ROLE = AssessmentSchema.RUNTIME_ROLE;
  static final String GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  static final String BACKFILL_ROLE = AssessmentSchema.BACKFILL_ROLE;
  static final String SCHEMA = AssessmentSchema.CANONICAL;
  static final String PW = "syn_w9h_role_pw"; // synthetic — never a real secret

  final String database;
  final String adminUrl;
  private final String ownerRole;
  private final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  W9hBackfillDatabase() {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "w9h_" + suffix;
    this.ownerRole = "w9h_owner_" + suffix;
    String ownerPw = "syn_w9h_owner_" + suffix;
    for (String role : List.of(APP_ROLE, GRADER_ROLE, BACKFILL_ROLE)) {
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role);
    }
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    for (String role : List.of(APP_ROLE, GRADER_ROLE, BACKFILL_ROLE)) {
      PostgresSupport.execAdmin("CREATE ROLE " + role + " LOGIN PASSWORD '" + PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role));
    }
    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));
    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);
    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
    Flyway.configure()
        .dataSource(ownerDataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  /** A NEW import-only pool (the T3 {@code assessment-backfill} boundary). Closed with this database. */
  ContextBoundDataSource backfillPool() {
    ContextBoundDataSource pool =
        ContextBoundDataSource.create(new ContextBoundDataSource.Spec(AssessmentModule.BACKFILL_CONTEXT_NAME, adminUrl, SCHEMA, BACKFILL_ROLE, PW, 2));
    cleanups.push(pool::close);
    return pool;
  }

  /** The migration owner (assertions only; never the code under test). */
  JdbcClient owner() {
    return JdbcClient.create(ownerDataSource);
  }

  long count(String sql, Object... params) {
    JdbcClient.StatementSpec spec = owner().sql(sql);
    for (Object p : params) spec = spec.param(p);
    return spec.query(Long.class).single();
  }

  @Override
  public void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().run();
      } catch (RuntimeException ignored) {
        // best-effort teardown of a disposable database
      }
    }
  }
}
