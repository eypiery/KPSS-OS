package dev.kpssos.platform.questionbank;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Test-only provisioning of a disposable Question Bank datastore on the shared real PostgreSQL 17
 * container: a fresh database, a dedicated migration-owner role, the context's two non-privileged
 * roles (runtime {@value #RUNTIME_ROLE} and secure reader {@value #SECURE_ROLE}) and the REAL
 * committed migrations ({@code classpath:db/migration}, V001 -> head). Mirrors {@code
 * KnowledgeEngineProvisioning}.
 */
public final class QuestionBankProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = "kpss_question_bank_app";
  public static final String SECURE_ROLE = "kpss_question_bank_secure";
  public static final String SCHEMA = QuestionBankSchema.CANONICAL;
  public static final String RUNTIME_PW = "syn_question_bank_rt_pw"; // synthetic — never a real secret
  public static final String SECURE_PW = "syn_question_bank_sec_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private QuestionBankProvisioning(boolean withContextRoles) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "qb_" + suffix;
    this.ownerRole = "qb_owner_" + suffix;
    this.ownerPw = "syn_qb_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + SECURE_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withContextRoles) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
      PostgresSupport.execAdmin("CREATE ROLE " + SECURE_ROLE + " LOGIN PASSWORD '" + SECURE_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + SECURE_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision + run every committed migration as the migration owner; both context roles are auto-granted. */
  public static QuestionBankProvisioning migrated() {
    QuestionBankProvisioning p = new QuestionBankProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO context role present (proves the grant blocks are a safe no-op). */
  public static QuestionBankProvisioning migratedWithoutContextRoles() {
    QuestionBankProvisioning p = new QuestionBankProvisioning(false);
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

  /** A NEW schema-bound {@link ContextBoundDataSource} as the runtime role. Caller closes it. */
  public ContextBoundDataSource newRuntimeDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(QuestionBankModule.CONTEXT_NAME, adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the secure reader role. Caller closes it. */
  public ContextBoundDataSource newSecureDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(QuestionBankModule.SECURE_CONTEXT_NAME, adminUrl, SCHEMA, SECURE_ROLE, SECURE_PW, 2));
  }

  /**
   * Synthetic rows for every V017 table, written through any {@link JdbcClient} that may INSERT them.
   * Fixed ids, synthetic values only — no real content.
   */
  public static final class Fixtures {

    public static final UUID QUESTION = UUID.fromString("00000000-0000-4000-8000-0000000a0001");
    public static final UUID BASELINE_QUESTION = UUID.fromString("00000000-0000-4000-8000-0000000a0002");
    public static final UUID AUTHOR = UUID.fromString("00000000-0000-4000-8000-0000000b0001");
    public static final UUID REVIEWER = UUID.fromString("00000000-0000-4000-8000-0000000b0002");
    public static final UUID UNIT_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000b0003");
    public static final UUID DOMAIN_OWNER = UUID.fromString("00000000-0000-4000-8000-0000000b0004");
    public static final UUID CONCEPT = UUID.fromString("00000000-0000-4000-8000-0000000c0001");
    public static final UUID EXAM_VERSION = UUID.fromString("00000000-0000-4000-8000-0000000d0001");
    public static final UUID CURRICULUM_SUBJECT = UUID.fromString("00000000-0000-4000-8000-0000000e0001");
    public static final String HASH = "0".repeat(64);
    public static final UUID VERSION = QuestionBankIdentity.questionVersionId(QUESTION, 1);
    public static final UUID BASELINE_VERSION = QuestionBankIdentity.questionVersionId(BASELINE_QUESTION, 1);

    private Fixtures() {}

    /** An AUTHORED question names both owners; a MIGRATION_BASELINE question has none. */
    public static void question(JdbcClient jdbc, UUID id, String status, String origin, UUID createdBy) {
      boolean authored = origin.equals("AUTHORED");
      jdbc.sql(
              "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id,"
                  + " created_at, updated_at) VALUES (?::uuid, 'tarih', ?, ?, ?::uuid, ?::uuid, ?::uuid, now(), now())")
          .params(
              id.toString(),
              status,
              origin,
              createdBy == null ? null : createdBy.toString(),
              authored ? UNIT_OWNER.toString() : null,
              authored ? DOMAIN_OWNER.toString() : null)
          .update();
    }

    public static void draft(JdbcClient jdbc, UUID questionId, int revision, UUID author) {
      jdbc.sql(
              "INSERT INTO question_bank.question_draft_revision (question_id, revision, body, created_by, created_at)"
                  + " VALUES (?::uuid, ?, '{\"stem\":\"synthetic stem\"}'::jsonb, ?::uuid, now())")
          .params(questionId.toString(), revision, author.toString())
          .update();
    }

    public static void review(JdbcClient jdbc, UUID questionId, int revision, UUID author, UUID reviewer, String outcome) {
      jdbc.sql(
              "INSERT INTO question_bank.question_review (id, question_id, revision, revision_author_id, reviewer_id, outcome, note,"
                  + " created_at) VALUES (gen_random_uuid(), ?::uuid, ?, ?::uuid, ?::uuid, ?, NULL, now())")
          .params(questionId.toString(), revision, author.toString(), reviewer.toString(), outcome)
          .update();
    }

    public static String options(UUID versionId, int count) {
      StringBuilder json = new StringBuilder("[");
      for (int i = 0; i < count; i++) {
        if (i > 0) json.append(',');
        json.append("{\"id\":\"").append(QuestionBankIdentity.optionId(versionId, i)).append("\",\"text\":\"option ").append(i).append("\"}");
      }
      return json.append(']').toString();
    }

    /** An AUTHORED version (sequence {@code sequence}, from revision {@code revision}) with one concept. */
    public static void authoredVersion(JdbcClient jdbc, UUID versionId, UUID questionId, int sequence, int revision) {
      jdbc.sql(
              "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
                  + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
                  + " VALUES (?::uuid, ?::uuid, ?, 'AUTHORED', ?, 'synthetic stem', ?::jsonb, 'orta', ARRAY[?::uuid],"
                  + " 'AFTER_ANSWER', NULL, ?, now(), ?::uuid)")
          .params(versionId.toString(), questionId.toString(), sequence, revision, options(versionId, 5), CONCEPT.toString(), HASH, REVIEWER.toString())
          .update();
    }

    /** A MIGRATION_BASELINE version (sequence 1, no revision, no publisher, empty concept list — T9). */
    public static void baselineVersion(JdbcClient jdbc, UUID versionId, UUID questionId) {
      jdbc.sql(
              "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
                  + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
                  + " VALUES (?::uuid, ?::uuid, 1, 'MIGRATION_BASELINE', NULL, 'synthetic baseline stem', ?::jsonb, NULL, '{}'::uuid[],"
                  + " 'AFTER_ANSWER', NULL, ?, now(), NULL)")
          .params(versionId.toString(), questionId.toString(), options(versionId, 4), HASH)
          .update();
    }

    public static void secret(JdbcClient jdbc, UUID versionId) {
      jdbc.sql(
              "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, rubric, unreleased_rationale, created_at)"
                  + " VALUES (?::uuid, ?::jsonb, NULL, 'synthetic post-answer feedback', now())")
          .params(versionId.toString(), "{\"optionId\":\"" + QuestionBankIdentity.optionId(versionId, 2) + "\"}")
          .update();
    }

    /** The authored chain: question, revision 1 by AUTHOR, an approving review by REVIEWER. */
    public static void authoredChain(JdbcClient jdbc) {
      question(jdbc, QUESTION, "draft", "AUTHORED", AUTHOR);
      draft(jdbc, QUESTION, 1, AUTHOR);
      review(jdbc, QUESTION, 1, AUTHOR, REVIEWER, "approve");
    }

    /** One row in each of the 7 append-only tables (plus the question headers they need). Owner only: the role log is read-only for the runtime role. */
    public static void appendOnlyRows(JdbcClient jdbc) {
      authoringRows(jdbc);
      roleGrant(jdbc, AUTHOR, "author", "GRANT");
    }

    /** One row in each append-only table the RUNTIME role may write (all but the role log). */
    public static void authoringRows(JdbcClient jdbc) {
      authoredChain(jdbc);
      authoredVersion(jdbc, VERSION, QUESTION, 1, 1);
      secret(jdbc, VERSION);
      jdbc.sql(
              "INSERT INTO question_bank.question_exam_mapping (question_version_id, exam_version_id, curriculum_subject_id, created_at)"
                  + " VALUES (?::uuid, ?::uuid, ?::uuid, now())")
          .params(VERSION.toString(), EXAM_VERSION.toString(), CURRICULUM_SUBJECT.toString())
          .update();
      jdbc.sql(
              "INSERT INTO question_bank.legacy_item_map (legacy_source, legacy_item_id, source_revision, disposition, question_id,"
                  + " question_version_id, reason, recorded_at) VALUES ('synthetic-pool', 'syn-1', 'rev-1', 'QUESTION_VERSION', ?::uuid, ?::uuid, NULL, now())")
          .params(QUESTION.toString(), VERSION.toString())
          .update();
    }

    public static void roleGrant(JdbcClient jdbc, UUID user, String role, String action) {
      jdbc.sql(
              "INSERT INTO question_bank.question_bank_role_grant (user_id, role, action, recorded_at, recorded_by, reason)"
                  + " VALUES (?::uuid, ?, ?, clock_timestamp(), ?::uuid, 'synthetic')")
          .params(user.toString(), role, action, REVIEWER.toString())
          .update();
    }

    public static void outboxRow(JdbcClient jdbc, UUID eventId) {
      jdbc.sql(
              "INSERT INTO question_bank.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                  + " VALUES (?::uuid, 'question_bank.question_version.published', '1.0.0', 'question_bank_question_version', 'x', '{}'::jsonb)")
          .param(eventId.toString())
          .update();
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
