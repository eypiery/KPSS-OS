package dev.kpssos.platform.assessment;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.sql.SQLException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Test-only provisioning of a disposable Assessment datastore on the shared real PostgreSQL 17 container: a fresh
 * database, a dedicated migration-owner role, the context's three non-privileged roles (runtime {@value #RUNTIME_ROLE},
 * grader {@value #GRADER_ROLE}, backfill {@value #BACKFILL_ROLE}) and the REAL committed migrations ({@code
 * classpath:db/migration}, V001 -> head). Mirrors {@code LearningProvisioning}. Shared root test helper of
 * platform-assessment (W9-A; R3 hand-off owner W9-P).
 */
public final class AssessmentProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = AssessmentSchema.RUNTIME_ROLE;
  public static final String GRADER_ROLE = AssessmentSchema.GRADER_ROLE;
  public static final String BACKFILL_ROLE = AssessmentSchema.BACKFILL_ROLE;
  public static final String SCHEMA = AssessmentSchema.CANONICAL;
  public static final String RUNTIME_PW = "syn_assessment_rt_pw"; // synthetic — never a real secret
  public static final String GRADER_PW = "syn_assessment_gr_pw"; // synthetic — never a real secret
  public static final String BACKFILL_PW = "syn_assessment_bf_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private AssessmentProvisioning(boolean withContextRoles) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "asm_" + suffix;
    this.ownerRole = "asm_owner_" + suffix;
    this.ownerPw = "syn_asm_owner_" + suffix;

    for (String role : new String[] {RUNTIME_ROLE, GRADER_ROLE, BACKFILL_ROLE}) {
      PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role);
    }
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withContextRoles) {
      createRole(RUNTIME_ROLE, RUNTIME_PW);
      createRole(GRADER_ROLE, GRADER_PW);
      createRole(BACKFILL_ROLE, BACKFILL_PW);
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  private void createRole(String role, String password) {
    PostgresSupport.execAdmin("CREATE ROLE " + role + " LOGIN PASSWORD '" + password + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + role));
  }

  /** Provision + run every committed migration as the migration owner; all three context roles are auto-granted. */
  public static AssessmentProvisioning migrated() {
    AssessmentProvisioning p = new AssessmentProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO context role present (proves the grant block is a safe no-op). */
  public static AssessmentProvisioning migratedWithoutContextRoles() {
    AssessmentProvisioning p = new AssessmentProvisioning(false);
    p.migrate(p.ownerDataSource);
    return p;
  }

  public MigrateResult migrate(DataSource dataSource) {
    return Flyway.configure()
        .dataSource(dataSource)
        .locations("classpath:db/migration")
        .table("flyway_schema_history")
        .cleanDisabled(true)
        .validateMigrationNaming(true)
        .load()
        .migrate();
  }

  public JdbcClient owner() {
    return JdbcClient.create(ownerDataSource);
  }

  /** A plain pool as {@code role} (no search_path pinning). Closed with this provisioning. */
  public HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  public JdbcClient as(String role, String password) {
    return JdbcClient.create(poolAs(role, password));
  }

  /**
   * Runs {@code statements} in ONE transaction on {@code dataSource} (the way the attempt engine writes a result and its
   * sections at submit), committing at the end; any failure rolls the whole transaction back and is rethrown.
   */
  public static void inOneTransaction(DataSource dataSource, String... statements) {
    JdbcClient jdbc = JdbcClient.create(dataSource);
    new TransactionTemplate(new DataSourceTransactionManager(dataSource))
        .executeWithoutResult(
            status -> {
              for (String statement : statements) {
                jdbc.sql(statement).update();
              }
            });
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the runtime role. Caller closes it. */
  public ContextBoundDataSource newRuntimeDataSource() {
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec(AssessmentModule.CONTEXT_NAME, adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 2));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the grader role. Caller closes it. */
  public ContextBoundDataSource newGraderDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(AssessmentModule.GRADER_CONTEXT_NAME, adminUrl, SCHEMA, GRADER_ROLE, GRADER_PW, 2));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the backfill role. Caller closes it. */
  public ContextBoundDataSource newBackfillDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(AssessmentModule.BACKFILL_CONTEXT_NAME, adminUrl, SCHEMA, BACKFILL_ROLE, BACKFILL_PW, 2));
  }

  /** The SQLSTATE of the first {@link SQLException} in {@code failure}'s cause chain, or {@code null}. */
  public static String sqlState(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }

  /**
   * Synthetic rows (fixed ids, synthetic values only — no real learner or question data). Every statement is plain SQL
   * so the same text runs as the owner or as a context role.
   */
  public static final class Fixtures {

    public static final UUID USER = UUID.fromString("00000000-0000-4000-8000-000000000a01");
    public static final UUID OTHER_USER = UUID.fromString("00000000-0000-4000-8000-000000000a02");
    public static final UUID QUESTION_VERSION = UUID.fromString("00000000-0000-4000-8000-000000000b01");
    public static final UUID QUESTION = UUID.fromString("00000000-0000-4000-8000-000000000b02");
    public static final UUID CORRECT_OPTION = UUID.fromString("00000000-0000-4000-8000-000000000b03");
    public static final UUID OTHER_OPTION = UUID.fromString("00000000-0000-4000-8000-000000000b04");
    public static final UUID ATTEMPT = UUID.fromString("00000000-0000-4000-8000-000000000c01");
    public static final UUID ATTEMPT_RESULT = UUID.fromString("00000000-0000-4000-8000-000000000d01");
    public static final UUID BASELINE_RESULT = UUID.fromString("00000000-0000-4000-8000-000000000d02");
    public static final UUID PREPARATION = UUID.fromString("00000000-0000-4000-8000-000000000e01");
    public static final UUID EXAM_VERSION = UUID.fromString("00000000-0000-4000-8000-000000000e02");
    public static final UUID POLICY = UUID.fromString("00000000-0000-4000-8000-000000000e03");
    public static final String HASH = "a".repeat(64);
    public static final String POLICY_HASH = "c".repeat(64);
    public static final String TS = "TIMESTAMPTZ '2026-09-07T12:00:00.123456Z'";

    private Fixtures() {}

    private static String q(Object value) {
      return "'" + value + "'";
    }

    /** The attempt-serving snapshot JSON of a pinned question whose identity members agree with its columns. */
    public static String snapshotJson(UUID questionVersionId, UUID questionId, int publishSequence, String contentHash, String subject) {
      return "jsonb_build_object('questionVersionId', " + q(questionVersionId) + ", 'questionId', " + q(questionId)
          + ", 'publishSequence', " + publishSequence + ", 'contentHash', " + q(contentHash) + ", 'subject', " + q(subject)
          + ", 'stem', 'synthetic stem', 'options', jsonb_build_array(jsonb_build_object('id', " + q(CORRECT_OPTION)
          + ", 'text', 'A'), jsonb_build_object('id', " + q(OTHER_OPTION) + ", 'text', 'B')), 'difficulty', null,"
          + " 'conceptIds', '[]'::jsonb, 'rationaleReleasePolicy', 'never')";
    }

    public static String insertPinnedQuestion(UUID questionVersionId, String contentHash) {
      return "INSERT INTO assessment.pinned_question (question_version_id, question_id, publish_sequence, content_hash, subject, snapshot, pinned_at)"
          + " VALUES (" + q(questionVersionId) + ", " + q(QUESTION) + ", 1, " + q(contentHash) + ", 'matematik', "
          + snapshotJson(questionVersionId, QUESTION, 1, contentHash, "matematik") + ", " + TS + ")";
    }

    public static String insertGradingKey(UUID questionVersionId, String contentHash) {
      return "INSERT INTO assessment.grading_key (question_version_id, content_hash, correct_option_id, pinned_at) VALUES ("
          + q(questionVersionId) + ", " + q(contentHash) + ", " + q(CORRECT_OPTION) + ", " + TS + ")";
    }

    public static String insertAttempt(UUID attemptId, UUID userId) {
      return "INSERT INTO assessment.attempt (id, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash,"
          + " status, question_count, started_at, submitted_at) VALUES (" + q(attemptId) + ", " + q(userId) + ", " + q(PREPARATION)
          + ", " + q(EXAM_VERSION) + ", " + q(POLICY) + ", " + q(POLICY_HASH) + ", 'STARTED', 1, " + TS + ", NULL)";
    }

    public static String insertAttemptQuestion(UUID attemptId, int position, UUID questionVersionId, String contentHash) {
      return "INSERT INTO assessment.attempt_question (attempt_id, position, question_version_id, content_hash) VALUES ("
          + q(attemptId) + ", " + position + ", " + q(questionVersionId) + ", " + q(contentHash) + ")";
    }

    /** The re-answer upsert of the attempt engine (T3): replaces the row before submit. */
    public static String upsertAnswer(UUID attemptId, UUID questionVersionId, UUID selectedOptionOrNull) {
      String selected = selectedOptionOrNull == null ? "NULL" : q(selectedOptionOrNull) + "::uuid";
      return "INSERT INTO assessment.attempt_answer (attempt_id, question_version_id, selected_option_id, answered_at) VALUES ("
          + q(attemptId) + ", " + q(questionVersionId) + ", " + selected + ", " + TS + ")"
          + " ON CONFLICT (attempt_id, question_version_id) DO UPDATE"
          + " SET selected_option_id = EXCLUDED.selected_option_id, answered_at = EXCLUDED.answered_at";
    }

    public static String submitAttempt(UUID attemptId) {
      return "UPDATE assessment.attempt SET status = 'SUBMITTED', submitted_at = " + TS + " WHERE id = " + q(attemptId)
          + " AND status = 'STARTED'";
    }

    public static String insertAttemptResult(UUID resultId, UUID attemptId, UUID userId) {
      return "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date,"
          + " name, total_questions, scoring_policy_id) VALUES (" + q(resultId) + ", 'SPRING_ATTEMPT', " + q(attemptId) + ", "
          + q(userId) + ", " + q(PREPARATION) + ", " + q(EXAM_VERSION) + ", DATE '2026-09-07', 'synthetic attempt', 1, " + q(POLICY) + ")";
    }

    public static String insertBaselineResult(UUID resultId, UUID userId) {
      return "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date,"
          + " name, publisher, legacy_type, duration_min, total_questions, note, scoring_policy_id, legacy_created_at,"
          + " legacy_updated_at, source_watermark, migrated_at) VALUES (" + q(resultId) + ", 'MIGRATION_BASELINE', NULL, " + q(userId)
          + ", " + q(PREPARATION) + ", " + q(EXAM_VERSION) + ", DATE '2026-09-07', 'synthetic deneme', NULL, 'genel_deneme', NULL,"
          + " 120, '', NULL, " + TS + ", " + TS + ", 3, " + TS + ")";
    }

    public static String insertSection(UUID resultId, String sectionKey, String mappingStatus) {
      return "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong,"
          + " blank, net) VALUES (" + q(resultId) + ", " + q(sectionKey) + ", "
          + ("MAPPED".equals(mappingStatus) ? q(EXAM_VERSION) : "NULL") + ", " + q(mappingStatus) + ", 5, 4, 1, 4.00)";
    }

    public static String insertTopic(UUID resultId, String legacyTopicId) {
      return "INSERT INTO assessment.result_topic (result_id, legacy_topic_id, curriculum_topic_id, mapping_status, correct, wrong,"
          + " blank) VALUES (" + q(resultId) + ", " + q(legacyTopicId) + ", NULL, 'UNMAPPED', 1, 0, 0)";
    }

    /** One pinned question with its key, one STARTED attempt over it (owner-only seeding). */
    public static void seedPinnedAttempt(JdbcClient owner) {
      owner.sql(insertPinnedQuestion(QUESTION_VERSION, HASH)).update();
      owner.sql(insertGradingKey(QUESTION_VERSION, HASH)).update();
      owner.sql(insertAttempt(ATTEMPT, USER)).update();
      owner.sql(insertAttemptQuestion(ATTEMPT, 1, QUESTION_VERSION, HASH)).update();
    }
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
