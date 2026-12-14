package dev.kpssos.platform.assessment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.assessment.AssessmentProvisioning.Fixtures;
import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 ({@code postgres:17-alpine}) — the Assessment schema shape (V021) and its database-level
 * invariants (WAVE9_EXECUTION_BRIEF §2 T2, §4 W9-A). Everything here is driven as the schema OWNER, so it proves the
 * DATABASE enforces each invariant (the provenance CHECKs, the immutability triggers, the answer-after-submit refusal,
 * the SPRING_ATTEMPT result protection, the cascade of a migrated result), not merely a role's missing grant.
 */
class AssessmentSchemaIT {

  private static final String CHECK_VIOLATION = "23514";
  private static final String FK_VIOLATION = "23503";

  /** The T2 columns of every table, in declaration order (exact). */
  private static final Map<String, List<String>> COLUMNS = columns();

  private static Map<String, List<String>> columns() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put("pinned_question", List.of("question_version_id", "question_id", "publish_sequence", "content_hash", "subject", "snapshot", "pinned_at"));
    m.put("grading_key", List.of("question_version_id", "content_hash", "correct_option_id", "pinned_at"));
    m.put("pin_cursor", List.of("consumer_key", "last_backbone_sequence", "updated_at"));
    m.put("pin_incident", List.of("id", "question_version_id", "event_id", "code", "detail", "raised_at"));
    m.put(
        "attempt",
        List.of(
            "id", "user_id", "preparation_id", "exam_version_id", "scoring_policy_id", "scoring_policy_hash", "status", "question_count",
            "started_at", "submitted_at"));
    m.put("attempt_question", List.of("attempt_id", "position", "question_version_id", "content_hash"));
    m.put("attempt_answer", List.of("attempt_id", "question_version_id", "selected_option_id", "answered_at"));
    m.put(
        "assessment_result",
        List.of(
            "id", "origin", "attempt_id", "user_id", "preparation_id", "exam_version_id", "result_date", "name", "publisher", "legacy_type",
            "duration_min", "total_questions", "note", "scoring_policy_id", "legacy_created_at", "legacy_updated_at", "source_watermark",
            "migrated_at"));
    m.put("result_section", List.of("result_id", "section_key", "curriculum_subject_id", "mapping_status", "correct", "wrong", "blank", "net"));
    m.put("result_topic", List.of("result_id", "legacy_topic_id", "curriculum_topic_id", "mapping_status", "correct", "wrong", "blank"));
    m.put("backfill_checkpoint", List.of("run_key", "after_user_id", "pages", "imported", "skipped_ineligible", "updated_at"));
    m.put("backfill_user_watermark", List.of("user_id", "source_watermark", "imported_at"));
    m.put(
        "platform_outbox",
        List.of(
            "event_id", "event_type", "contract_version", "aggregate_type", "aggregate_id", "envelope", "created_at", "processed_at",
            "attempt_count", "last_error"));
    return m;
  }

  private static List<String> columnsOf(JdbcClient jdbc, String table) {
    return jdbc.sql("SELECT column_name FROM information_schema.columns WHERE table_schema = 'assessment' AND table_name = ? ORDER BY ordinal_position")
        .param(table)
        .query(String.class)
        .list();
  }

  private static void assertRejected(JdbcClient jdbc, String sql, String sqlState, String why) {
    assertThatThrownBy(() -> jdbc.sql(sql).update())
        .as(why)
        .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).as("%s — SQLSTATE", why).isEqualTo(sqlState));
  }

  private static int count(JdbcClient jdbc, String sql) {
    return jdbc.sql(sql).query(Integer.class).single();
  }

  // ---- shape --------------------------------------------------------------------------------------------------

  @Test
  void theFullMigrationSetAppliesAndCreatesExactlyTheT2Tables() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();

      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
              .query(String.class)
              .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "019", "021");

      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'assessment' ORDER BY table_name").query(String.class).list();
      assertThat(tables).containsExactlyInAnyOrderElementsOf(AssessmentSchema.TABLES);
      assertThat(COLUMNS.keySet()).containsExactlyElementsOf(AssessmentSchema.TABLES);
      for (Map.Entry<String, List<String>> table : COLUMNS.entrySet()) {
        assertThat(columnsOf(jdbc, table.getKey())).as("columns of %s", table.getKey()).containsExactlyElementsOf(table.getValue());
      }
      assertThat(columnsOf(jdbc, "grading_key")).as("only grading needs are stored (T2)").doesNotContain("rubric", "rationale", "rationales");
      assertThat(count(jdbc, "SELECT count(*)::int FROM information_schema.columns WHERE table_schema = 'assessment'"
              + " AND column_default IS NOT NULL AND table_name <> 'platform_outbox'"))
          .as("no business column invents a value through a default (only the shared outbox shape keeps its defaults)")
          .isZero();
      assertThat(count(jdbc, "SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
              + " WHERE n.nspname = 'assessment' AND c.relkind = 'S'"))
          .as("no sequence: every id is supplied by the application")
          .isZero();
    }
  }

  @Test
  void aSecondMigrateIsANoOp() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      assertThat(p.migrate(p.ownerDataSource).migrationsExecuted).isZero();
    }
  }

  @Test
  void noForeignKeyLeavesOrEntersTheAssessmentSchema() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      List<String> crossing =
          p.owner()
              .sql(
                  "SELECT src.nspname || '.' || sc.relname || ' -> ' || dst.nspname || '.' || dc.relname"
                      + " FROM pg_constraint k"
                      + " JOIN pg_class sc ON sc.oid = k.conrelid JOIN pg_namespace src ON src.oid = sc.relnamespace"
                      + " JOIN pg_class dc ON dc.oid = k.confrelid JOIN pg_namespace dst ON dst.oid = dc.relnamespace"
                      + " WHERE k.contype = 'f' AND (src.nspname = 'assessment') <> (dst.nspname = 'assessment')")
              .query(String.class)
              .list();
      assertThat(crossing).isEmpty();
      assertThat(count(p.owner(), "SELECT count(*)::int FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid"
              + " JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'assessment' AND k.contype = 'f'"))
          .as("the in-schema FKs exist")
          .isGreaterThanOrEqualTo(6);
    }
  }

  // ---- result provenance CHECKs (§M4.9 / §M32, T2) -------------------------------------------------------------

  @Test
  void everyResultProvenanceCheckBites() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      Fixtures.seedPinnedAttempt(owner);
      UUID id = UUID.randomUUID();

      // a baseline row with an attempt_id (a fabricated attempt)
      assertRejected(
          owner,
          Fixtures.insertBaselineResult(id, Fixtures.USER).replace("'MIGRATION_BASELINE', NULL,", "'MIGRATION_BASELINE', '" + Fixtures.ATTEMPT + "',"),
          CHECK_VIOLATION,
          "baseline with attempt_id");
      // an attempt result without its scoring policy
      assertRejected(
          owner,
          Fixtures.insertAttemptResult(id, Fixtures.ATTEMPT, Fixtures.USER).replace(", '" + Fixtures.POLICY + "')", ", NULL)"),
          CHECK_VIOLATION,
          "attempt result without policy");
      // migrated_at, both directions: a baseline without it, an attempt result with it
      assertRejected(
          owner,
          Fixtures.insertBaselineResult(id, Fixtures.USER).replaceFirst(", 3, " + java.util.regex.Pattern.quote(Fixtures.TS) + "\\)$", ", 3, NULL)"),
          CHECK_VIOLATION,
          "baseline without migrated_at");
      assertRejected(
          owner,
          "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date, name,"
              + " total_questions, scoring_policy_id, migrated_at) VALUES ('" + id + "', 'SPRING_ATTEMPT', '" + Fixtures.ATTEMPT + "', '"
              + Fixtures.USER + "', '" + Fixtures.PREPARATION + "', '" + Fixtures.EXAM_VERSION + "', DATE '2026-09-07', 'n', 1, '"
              + Fixtures.POLICY + "', now())",
          CHECK_VIOLATION,
          "attempt result with migrated_at");
      // a baseline row missing a T7 legacy member
      assertRejected(
          owner,
          Fixtures.insertBaselineResult(id, Fixtures.USER).replace("'genel_deneme'", "NULL"),
          CHECK_VIOLATION,
          "baseline without legacy type");
      // an attempt result that names another learner's attempt
      assertRejected(owner, Fixtures.insertAttemptResult(id, Fixtures.ATTEMPT, Fixtures.OTHER_USER), FK_VIOLATION, "attempt result of another learner");

      // both legal shapes insert
      assertThatCode(() -> owner.sql(Fixtures.insertBaselineResult(Fixtures.BASELINE_RESULT, Fixtures.USER)).update()).doesNotThrowAnyException();
      assertThatCode(() -> owner.sql(Fixtures.insertAttemptResult(Fixtures.ATTEMPT_RESULT, Fixtures.ATTEMPT, Fixtures.USER)).update())
          .doesNotThrowAnyException();
      assertThat(owner.sql("SELECT to_char(legacy_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') FROM assessment.assessment_result WHERE id = ?")
              .param(Fixtures.BASELINE_RESULT)
              .query(String.class)
              .single())
          .as("microsecond timestamps survive (T7)")
          .isEqualTo("2026-09-07T12:00:00.123456Z");
    }
  }

  @Test
  void mappingAndCountChecksBite() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      owner.sql(Fixtures.insertBaselineResult(Fixtures.BASELINE_RESULT, Fixtures.USER)).update();
      assertRejected(
          owner,
          Fixtures.insertSection(Fixtures.BASELINE_RESULT, "s1", "MAPPED").replace("'" + Fixtures.EXAM_VERSION + "'", "NULL"),
          CHECK_VIOLATION,
          "MAPPED section without a curriculum subject");
      assertRejected(
          owner,
          Fixtures.insertSection(Fixtures.BASELINE_RESULT, "s1", "UNMAPPED").replace(", NULL, 'UNMAPPED'", ", '" + Fixtures.EXAM_VERSION + "', 'UNMAPPED'"),
          CHECK_VIOLATION,
          "UNMAPPED section with a curriculum subject");
      assertRejected(owner, Fixtures.insertSection(Fixtures.BASELINE_RESULT, "s1", "UNMAPPED").replace("5, 4, 1", "-1, 4, 1"), CHECK_VIOLATION, "negative count");
      assertRejected(
          owner,
          Fixtures.insertTopic(Fixtures.BASELINE_RESULT, "t1").replace("'UNMAPPED'", "'NOT_APPLICABLE'"),
          CHECK_VIOLATION,
          "a topic is never NOT_APPLICABLE");
      assertThatCode(() -> owner.sql(Fixtures.insertSection(Fixtures.BASELINE_RESULT, "s1", "MAPPED")).update()).doesNotThrowAnyException();
      assertThatCode(() -> owner.sql(Fixtures.insertTopic(Fixtures.BASELINE_RESULT, "t1")).update()).doesNotThrowAnyException();
    }
  }

  // ---- pinning ------------------------------------------------------------------------------------------------

  @Test
  void pinnedRowsAndKeysAreImmutableAndAgreeWithTheirSnapshot() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      Fixtures.seedPinnedAttempt(owner);

      assertRejected(owner, "UPDATE assessment.pinned_question SET pinned_at = now()", AssessmentSchema.SQLSTATE_IMMUTABLE, "pinned row update");
      assertRejected(owner, "DELETE FROM assessment.pinned_question", AssessmentSchema.SQLSTATE_IMMUTABLE, "pinned row delete");
      assertRejected(owner, "UPDATE assessment.grading_key SET correct_option_id = gen_random_uuid()", AssessmentSchema.SQLSTATE_IMMUTABLE, "key update");
      assertRejected(owner, "DELETE FROM assessment.grading_key", AssessmentSchema.SQLSTATE_IMMUTABLE, "key delete");
      assertRejected(owner, "TRUNCATE assessment.grading_key", AssessmentSchema.SQLSTATE_IMMUTABLE, "key truncate");
      assertRejected(owner, "UPDATE assessment.attempt_question SET position = 2", AssessmentSchema.SQLSTATE_IMMUTABLE, "attempt question update");
      owner.sql("INSERT INTO assessment.pin_incident (id, question_version_id, event_id, code, detail, raised_at)"
              + " VALUES (gen_random_uuid(), NULL, gen_random_uuid(), 'CONTENT_HASH_MISMATCH', 'synthetic', now())")
          .update();
      assertRejected(owner, "DELETE FROM assessment.pin_incident", AssessmentSchema.SQLSTATE_IMMUTABLE, "incident delete");

      UUID other = UUID.randomUUID();
      // a key for another content hash than the pinned one
      owner.sql(Fixtures.insertPinnedQuestion(other, "b".repeat(64))).update();
      assertRejected(owner, Fixtures.insertGradingKey(other, "d".repeat(64)), FK_VIOLATION, "key for another content hash");
      // a snapshot that disagrees with its columns, or names a correct option
      assertRejected(
          owner,
          Fixtures.insertPinnedQuestion(UUID.randomUUID(), Fixtures.HASH).replace("'subject', 'matematik'", "'subject', 'tarih'"),
          CHECK_VIOLATION,
          "snapshot subject disagrees");
      assertRejected(
          owner,
          Fixtures.insertPinnedQuestion(UUID.randomUUID(), Fixtures.HASH).replace("'stem', 'synthetic stem'", "'stem', 'x', 'correctOptionId', 'y'"),
          CHECK_VIOLATION,
          "snapshot carries a key");
      // an attempt question that is not pinned
      assertRejected(owner, Fixtures.insertAttemptQuestion(Fixtures.ATTEMPT, 2, UUID.randomUUID(), Fixtures.HASH), FK_VIOLATION, "un-pinned question");
      assertRejected(owner, Fixtures.insertAttemptQuestion(Fixtures.ATTEMPT, 2, Fixtures.QUESTION_VERSION, Fixtures.HASH), "23505", "duplicate question");
    }
  }

  // ---- answers and submit -------------------------------------------------------------------------------------

  @Test
  void aReAnswerBeforeSubmitReplacesTheRowAndEveryAnswerWriteAfterSubmitRaises() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      Fixtures.seedPinnedAttempt(owner);

      owner.sql(Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, null)).update();
      owner.sql(Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, Fixtures.OTHER_OPTION)).update();
      owner.sql(Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, Fixtures.CORRECT_OPTION)).update();
      assertThat(owner.sql("SELECT selected_option_id::text FROM assessment.attempt_answer").query(String.class).list())
          .as("one row, the newest option")
          .containsExactly(Fixtures.CORRECT_OPTION.toString());

      assertRejected(
          owner,
          "INSERT INTO assessment.attempt_answer VALUES ('" + Fixtures.ATTEMPT + "', gen_random_uuid(), NULL, now())",
          FK_VIOLATION,
          "an answer to a question outside the attempt");

      assertThat(owner.sql(Fixtures.submitAttempt(Fixtures.ATTEMPT)).update()).isEqualTo(1);
      assertThat(owner.sql(Fixtures.submitAttempt(Fixtures.ATTEMPT)).update()).as("a second submit matches no STARTED row").isZero();

      assertRejected(owner, Fixtures.upsertAnswer(Fixtures.ATTEMPT, Fixtures.QUESTION_VERSION, Fixtures.OTHER_OPTION), AssessmentSchema.SQLSTATE_ATTEMPT_CLOSED, "re-answer after submit");
      assertRejected(owner, "UPDATE assessment.attempt_answer SET selected_option_id = NULL", AssessmentSchema.SQLSTATE_ATTEMPT_CLOSED, "update after submit");
      assertRejected(owner, "DELETE FROM assessment.attempt_answer", AssessmentSchema.SQLSTATE_ATTEMPT_CLOSED, "delete after submit");
      assertRejected(owner, "UPDATE assessment.attempt SET submitted_at = now()", AssessmentSchema.SQLSTATE_ATTEMPT_CLOSED, "a submitted attempt is frozen");
      assertRejected(owner, "DELETE FROM assessment.attempt", AssessmentSchema.SQLSTATE_IMMUTABLE, "an attempt is never deleted");
      assertThat(owner.sql("SELECT selected_option_id::text FROM assessment.attempt_answer").query(String.class).single())
          .isEqualTo(Fixtures.CORRECT_OPTION.toString());
    }
  }

  @Test
  void aStartedAttemptMayOnlyMoveToSubmitted() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      Fixtures.seedPinnedAttempt(owner);
      assertRejected(owner, "UPDATE assessment.attempt SET question_count = 2", AssessmentSchema.SQLSTATE_IMMUTABLE, "identity column change");
      assertRejected(owner, "UPDATE assessment.attempt SET status = 'SUBMITTED'", CHECK_VIOLATION, "SUBMITTED without submitted_at");
      assertRejected(owner, "UPDATE assessment.attempt SET status = 'ABANDONED'", CHECK_VIOLATION, "unknown status");
    }
  }

  // ---- results ------------------------------------------------------------------------------------------------

  @Test
  void aSpringAttemptResultAndItsSectionsAreImmutableAndABaselineDeleteCascades() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      Fixtures.seedPinnedAttempt(owner);
      owner.sql(Fixtures.submitAttempt(Fixtures.ATTEMPT)).update();
      // the submit writes the result row and its sections in ONE transaction (the only way an attempt section lands)
      AssessmentProvisioning.inOneTransaction(
          p.ownerDataSource,
          Fixtures.insertAttemptResult(Fixtures.ATTEMPT_RESULT, Fixtures.ATTEMPT, Fixtures.USER),
          Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "matematik", "NOT_APPLICABLE"));
      owner.sql(Fixtures.insertBaselineResult(Fixtures.BASELINE_RESULT, Fixtures.USER)).update();
      owner.sql(Fixtures.insertSection(Fixtures.BASELINE_RESULT, "legacy-subject", "UNMAPPED")).update();
      owner.sql(Fixtures.insertTopic(Fixtures.BASELINE_RESULT, "legacy-topic")).update();

      String immutable = AssessmentSchema.SQLSTATE_ATTEMPT_RESULT_IMMUTABLE;
      assertRejected(owner, "UPDATE assessment.assessment_result SET name = 'x' WHERE origin = 'SPRING_ATTEMPT'", immutable, "attempt result update");
      assertRejected(owner, "DELETE FROM assessment.assessment_result WHERE origin = 'SPRING_ATTEMPT'", immutable, "attempt result delete");
      assertRejected(owner, "UPDATE assessment.result_section SET net = 0 WHERE result_id = '" + Fixtures.ATTEMPT_RESULT + "'", immutable, "attempt section update");
      assertRejected(owner, "DELETE FROM assessment.result_section WHERE result_id = '" + Fixtures.ATTEMPT_RESULT + "'", immutable, "attempt section delete");
      assertRejected(
          owner,
          "UPDATE assessment.result_section SET result_id = '" + Fixtures.ATTEMPT_RESULT + "', section_key = 'moved' WHERE result_id = '"
              + Fixtures.BASELINE_RESULT + "'",
          immutable,
          "re-parenting a section onto an attempt result");
      assertRejected(
          owner,
          "UPDATE assessment.assessment_result SET origin = 'SPRING_ATTEMPT' WHERE id = '" + Fixtures.BASELINE_RESULT + "'",
          immutable,
          "turning a baseline row into an attempt result");
      // the section set is closed once the result row is written: no later transaction (not even the owner's) adds one
      assertRejected(
          owner,
          Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "fabricated", "NOT_APPLICABLE"),
          immutable,
          "a section appended to an already written attempt result");
      assertThatThrownBy(
              () -> AssessmentProvisioning.inOneTransaction(
                  p.ownerDataSource,
                  Fixtures.insertSection(Fixtures.BASELINE_RESULT, "legacy-2", "UNMAPPED"),
                  Fixtures.insertSection(Fixtures.ATTEMPT_RESULT, "fabricated", "NOT_APPLICABLE")))
          .as("an attempt section from a later multi-statement transaction")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));
      assertThat(count(owner, "SELECT count(*)::int FROM assessment.result_section WHERE section_key IN ('fabricated', 'legacy-2')"))
          .as("the refused transaction rolled back whole")
          .isZero();
      // a section inserted under a SAVEPOINT-written result is refused too (fail closed: the parent xmin is a subxact)
      assertThatThrownBy(
              () -> AssessmentProvisioning.inOneTransaction(
                  p.ownerDataSource,
                  "SAVEPOINT s1",
                  "INSERT INTO assessment.attempt (id, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash,"
                      + " status, question_count, started_at, submitted_at) SELECT gen_random_uuid(), user_id, preparation_id, exam_version_id,"
                      + " scoring_policy_id, scoring_policy_hash, 'STARTED', 1, started_at, NULL FROM assessment.attempt WHERE id = '"
                      + Fixtures.ATTEMPT + "'",
                  "INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date,"
                      + " name, total_questions, scoring_policy_id) SELECT gen_random_uuid(), 'SPRING_ATTEMPT', a.id, a.user_id, a.preparation_id,"
                      + " a.exam_version_id, DATE '2026-09-07', 'n', 1, a.scoring_policy_id FROM assessment.attempt a WHERE a.id <> '"
                      + Fixtures.ATTEMPT + "'",
                  "INSERT INTO assessment.result_section (result_id, section_key, curriculum_subject_id, mapping_status, correct, wrong, blank,"
                      + " net) SELECT r.id, 'sp', NULL, 'NOT_APPLICABLE', 1, 0, 0, 1.00 FROM assessment.assessment_result r"
                      + " WHERE r.origin = 'SPRING_ATTEMPT' AND r.id <> '" + Fixtures.ATTEMPT_RESULT + "'"))
          .as("an attempt section under a savepoint-written result")
          .satisfies(e -> assertThat(AssessmentProvisioning.sqlState(e)).isEqualTo(immutable));
      assertRejected(owner, Fixtures.insertTopic(Fixtures.ATTEMPT_RESULT, "t"), AssessmentSchema.SQLSTATE_TOPIC_BASELINE_ONLY, "topic on an attempt result");
      assertRejected(owner, "TRUNCATE assessment.assessment_result CASCADE", AssessmentSchema.SQLSTATE_IMMUTABLE, "result truncate");

      // a baseline result may be replaced: its delete cascades to its sections and topics
      assertThat(owner.sql("DELETE FROM assessment.assessment_result WHERE user_id = ? AND origin = 'MIGRATION_BASELINE'").param(Fixtures.USER).update())
          .isEqualTo(1);
      assertThat(count(owner, "SELECT count(*)::int FROM assessment.result_section WHERE result_id = '" + Fixtures.BASELINE_RESULT + "'")).isZero();
      assertThat(count(owner, "SELECT count(*)::int FROM assessment.result_topic")).isZero();
      assertThat(count(owner, "SELECT count(*)::int FROM assessment.result_section WHERE result_id = '" + Fixtures.ATTEMPT_RESULT + "'"))
          .as("the attempt result's section is untouched")
          .isEqualTo(1);
    }
  }

  @Test
  void theOutboxKeepsTheFoundationEnvelopeCap() {
    try (AssessmentProvisioning p = AssessmentProvisioning.migrated()) {
      JdbcClient owner = p.owner();
      String insert =
          "INSERT INTO assessment.platform_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
              + " VALUES (gen_random_uuid(), 'assessment.attempt.completed', '1', 'assessment_attempt', 'a', jsonb_build_object('p', %s))";
      assertThatCode(() -> owner.sql(String.format(insert, "'small'")).update()).doesNotThrowAnyException();
      // incompressible payload well above 16384 bytes
      assertRejected(
          owner,
          String.format(insert, "(SELECT string_agg(md5(i::text), '') FROM generate_series(1, 2000) i)"),
          CHECK_VIOLATION,
          "an envelope above the 16384-byte cap");
    }
  }
}
