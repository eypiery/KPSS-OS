package dev.kpssos.platform.app.learning;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import org.flywaydb.core.Flyway;

/**
 * W7-H test-only disposable platform database on the shared real PostgreSQL 17 container: a fresh database, the
 * Curriculum Registry and Knowledge Engine runtime roles present BEFORE the real committed migrations ({@code
 * classpath:db/migration}, V001 -> latest) so their conditional grants apply, and schema-bound runtime pools for both
 * contexts. Everything it opened is closed (LIFO); the database is dropped.
 */
final class W7hDatabase implements AutoCloseable {

  static final String CURRICULUM_ROLE = "kpss_curriculum_registry_app";
  static final String KE_ROLE = "kpss_knowledge_engine_app";
  private static final String CURRICULUM_PW = "syn_w7h_curr_pw"; // synthetic — never a real secret
  private static final String KE_PW = "syn_w7h_ke_pw"; // synthetic — never a real secret

  final String database;
  final String adminUrl;
  private final Deque<AutoCloseable> closeables = new ArrayDeque<>();

  W7hDatabase(String label) {
    ensureRole(CURRICULUM_ROLE, CURRICULUM_PW);
    ensureRole(KE_ROLE, KE_PW);
    this.database = "w7h_" + label + "_" + Long.toHexString(System.nanoTime());
    this.adminUrl = PostgresSupport.createDatabase(database);
    HikariDataSource admin = admin();
    Flyway.configure()
        .dataSource(admin)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  private static void ensureRole(String role, String password) {
    PostgresSupport.execAdmin(
        "DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '" + role + "') THEN CREATE ROLE " + role + " LOGIN; END IF; END $$");
    PostgresSupport.execAdmin("ALTER ROLE " + role + " LOGIN PASSWORD '" + password + "'");
  }

  /** An admin (superuser) pool on this database — seeding only. */
  HikariDataSource admin() {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    closeables.push(ds);
    return ds;
  }

  /** The Curriculum Registry runtime pool (schema {@code curriculum_registry}, runtime role). */
  ContextBoundDataSource curriculum() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(new ContextBoundDataSource.Spec("curriculum-registry", adminUrl, "curriculum_registry", CURRICULUM_ROLE, CURRICULUM_PW, 4));
    closeables.push(ds::close);
    return ds;
  }

  /** The Knowledge Engine runtime pool (schema {@code knowledge_engine}, runtime role). */
  ContextBoundDataSource knowledgeEngine() {
    ContextBoundDataSource ds =
        ContextBoundDataSource.create(new ContextBoundDataSource.Spec("knowledge-engine", adminUrl, "knowledge_engine", KE_ROLE, KE_PW, 4));
    closeables.push(ds::close);
    return ds;
  }

  @Override
  public void close() {
    while (!closeables.isEmpty()) {
      try {
        closeables.pop().close();
      } catch (Exception ignored) {
        // best-effort hygiene
      }
    }
    PostgresSupport.dropDatabaseIfExists(database);
  }
}
