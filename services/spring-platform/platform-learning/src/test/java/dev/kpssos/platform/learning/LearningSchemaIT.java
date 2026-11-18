package dev.kpssos.platform.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.learning.LearningProvisioning.Fixtures;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 ({@code postgres:17-alpine}) — the Learning schema shape (V019) and its database-level invariants
 * (WAVE7_EXECUTION_BRIEF §2 T2, §4 W7-A). Everything here is driven as the schema OWNER, so it proves the DATABASE
 * enforces the invariant (append-only, one clock per (user, concept), the §M32 provenance CHECK, every enum CHECK), not
 * merely the runtime role's missing grants. Column checks are "contains" (V019 is W7-E's to extend in R2); the table set
 * is exact (T2: "exact list, nothing else").
 */
class LearningSchemaIT {

  private static final String CHECK_VIOLATION = "23514";
  private static final String UNIQUE_VIOLATION = "23505";
  private static final String NOT_NULL_VIOLATION = "23502";

  /** The T2 columns every table must carry. */
  private static final Map<String, List<String>> REQUIRED_COLUMNS = requiredColumns();

  private static Map<String, List<String>> requiredColumns() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put(
        "learning_evidence",
        List.of(
            "evidence_id", "user_id", "preparation_id", "evidence_kind", "source_ref", "source_revision", "revision_kind", "legacy_topic_key",
            "curriculum_topic_id", "concept_ids", "occurred_at", "origin", "migrated_at", "provenance", "payload", "payload_sha256", "recorded_at"));
    List<String> mirror = List.of("user_id", "row_sha256", "source_position", "origin", "migrated_at");
    m.put("legacy_study_session", concat(mirror, "id", "date", "subject_id", "topic_id", "task_id", "question_count", "correct", "wrong", "blank",
        "duration_min", "source", "source_sha256", "source_length", "created_at"));
    m.put("legacy_wrong_answer", concat(mirror, "id", "subject_id", "topic_id", "has_photo", "source", "source_sha256", "source_length",
        "difficulty", "mistake_reason", "correct_reasoning", "correct_reasoning_sha256", "correct_reasoning_length", "tags", "tags_sha256",
        "tags_count", "status", "consecutive_correct", "exam_id", "created_at", "updated_at"));
    m.put("legacy_sr_item", concat(mirror, "id", "ref_type", "topic_id", "wrong_answer_id", "current_step", "next_review_date", "status",
        "lapse_count", "created_at", "updated_at"));
    m.put("legacy_sr_review", concat(mirror, "id", "sr_item_id", "reviewed_at", "result", "step_before", "step_after"));
    m.put("legacy_topic_progress", concat(mirror, "topic_key", "is_completed", "mastery_score", "mastery_components", "mastery_components_sha256",
        "mastery_components_length", "mastery_calculated", "created_at"));
    m.put("global_learner_knowledge", List.of("user_id", "concept_id", "mastery_score", "mastery_components", "origin", "migrated_at",
        "provenance", "confidence", "rule_id", "mapping_id", "curriculum_version_id", "source_watermark", "derivation_id"));
    m.put("glk_contributor", List.of("derivation_id", "user_id", "concept_id", "legacy_topic_key", "curriculum_topic_id", "computed",
        "contributor_mastery_score", "fan_out", "rule_id", "mapping_id", "origin", "migrated_at", "recorded_at"));
    m.put("global_sr_state", List.of("user_id", "concept_id", "schedule_status", "current_step", "next_review_date", "lapse_count",
        "scheduler_model", "origin", "migrated_at", "merge_policy_id", "mapping_id", "curriculum_version_id", "source_watermark"));
    m.put("sr_merge_audit", List.of("audit_id", "user_id", "concept_id", "merge_policy_id", "mapping_id"));
    m.put("sr_merge_contributor", List.of("audit_id", "sr_item_id", "ref_type", "disposition"));
    m.put("preparation_progress", List.of("preparation_id", "curriculum_topic_id", "user_id", "is_completed", "completed_at", "origin",
        "migrated_at", "provenance"));
    m.put("preparation_concept_progress", List.of("preparation_id", "concept_id", "user_id", "is_completed", "contributing_topic_ids",
        "rule_id", "mapping_id", "origin", "migrated_at"));
    m.put("learning_unmapped", List.of("run_key", "user_id", "dataset", "legacy_ref", "outcome"));
    m.put("learning_backfill_run", List.of("run_key", "status"));
    m.put("learning_backfill_checkpoint", List.of("run_key", "user_id", "status", "rejection_reason", "watermark"));
    m.put("learning_parity_incident", List.of("id", "consumer_name", "stream_key", "kind", "detail"));
    m.put("learning_apply_cursor", List.of("consumer_name", "stream_key", "base_run_key", "base_watermark", "applied_sequence", "status",
        "holding_since"));
    m.put("learning_shadow_receipt", List.of("consumer_name", "event_id", "stream_key", "stream_position", "event_type", "payload_digest",
        "affected_topic_keys"));
    m.put("learning_parity_report", List.of("id", "verdict", "summary"));
    m.put("learning_consumer_incident", List.of("id", "consumer_name", "kind", "backbone_event_id", "backbone_append_xid", "event_type", "detail",
        "payload_digest", "recorded_at"));
    return m;
  }

  private static List<String> concat(List<String> base, String... more) {
    List<String> all = new ArrayList<>(base);
    all.addAll(List.of(more));
    return all;
  }

  private static List<String> columns(JdbcClient jdbc, String table) {
    return jdbc.sql("SELECT column_name FROM information_schema.columns WHERE table_schema = 'learning' AND table_name = ? ORDER BY ordinal_position")
        .param(table)
        .query(String.class)
        .list();
  }

  private static void assertRejected(JdbcClient jdbc, String sql, String sqlState, String why) {
    assertThatThrownBy(() -> jdbc.sql(sql).update())
        .as(why)
        .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).as("%s — SQLSTATE", why).isEqualTo(sqlState));
  }

  // ---- ownership and shape -----------------------------------------------------------------------------------

  @Test
  void freshMigrationAppliesV001ToV019AndCreatesExactlyTheT2TablesAndFunctions() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();

      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
              .query(String.class)
              .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "018", "019");

      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'learning' ORDER BY table_name").query(String.class).list();
      assertThat(tables).containsExactlyInAnyOrderElementsOf(LearningSchema.TABLES);
      assertThat(REQUIRED_COLUMNS.keySet()).containsExactlyElementsOf(LearningSchema.TABLES);
      for (Map.Entry<String, List<String>> table : REQUIRED_COLUMNS.entrySet()) {
        assertThat(columns(jdbc, table.getKey())).as("columns of %s", table.getKey()).containsAll(table.getValue());
      }
      assertThat(columns(jdbc, "global_learner_knowledge")).as("no aggregate_version (C36)").doesNotContain("aggregate_version", "preparation_id");
      assertThat(columns(jdbc, "global_sr_state")).as("no aggregate_version (C36), no Preparation key (T8)").doesNotContain("aggregate_version", "preparation_id");
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'learning' AND table_name = 'platform_outbox'")
              .query(Integer.class)
              .single())
          .as("no learning.platform_outbox: the shadow never emits")
          .isZero();

      for (String function : LearningSchema.RUNTIME_FUNCTIONS) {
        assertThat(jdbc.sql("SELECT to_regprocedure(?) IS NOT NULL").param(function).query(Boolean.class).single()).as(function).isTrue();
        assertThat(jdbc.sql("SELECT p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure(?)").param(function).query(Boolean.class).single())
            .as("%s is SECURITY DEFINER", function)
            .isTrue();
      }
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.columns WHERE table_schema = 'learning' AND column_default IS NOT NULL")
              .query(Integer.class)
              .single())
          .as("no business column invents a value through a default")
          .isZero();
    }
  }

  @Test
  void aSecondMigrateIsANoOp() {
    try (LearningProvisioning p = LearningProvisioning.migrated()) {
      assertThat(p.migrate(p.ownerConnection()).migrationsExecuted).isZero();
    }
  }

  @Test
  void noForeignKeyLeavesOrEntersTheLearningSchema() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM pg_constraint k JOIN pg_class src ON src.oid = k.conrelid JOIN pg_namespace sn ON sn.oid = src.relnamespace"
                          + " JOIN pg_class dst ON dst.oid = k.confrelid JOIN pg_namespace dn ON dn.oid = dst.relnamespace"
                          + " WHERE k.contype = 'f' AND (sn.nspname = 'learning') <> (dn.nspname = 'learning')")
                  .query(Integer.class)
                  .single())
          .isZero();
      assertThat(
              jdbc.sql(
                      "SELECT string_agg(src.relname || '->' || dst.relname, ',' ORDER BY src.relname) FROM pg_constraint k"
                          + " JOIN pg_class src ON src.oid = k.conrelid JOIN pg_namespace sn ON sn.oid = src.relnamespace"
                          + " JOIN pg_class dst ON dst.oid = k.confrelid WHERE k.contype = 'f' AND sn.nspname = 'learning'")
                  .query(String.class)
                  .single())
          .as("exactly the four internal links")
          .isEqualTo(
              "learning_apply_cursor->learning_parity_incident,learning_backfill_checkpoint->learning_backfill_run,"
                  + "learning_shadow_receipt->learning_apply_cursor,sr_merge_contributor->sr_merge_audit");
    }
  }

  // ---- append-only -------------------------------------------------------------------------------------------

  @Test
  void everyAppendOnlyTableRejectsUpdateDeleteAndTruncateEvenForTheOwner() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      Fixtures.seedParents(jdbc);
      for (String table : LearningSchema.APPEND_ONLY_TABLES) {
        if (!table.equals("sr_merge_audit")) {
          Fixtures.insert(jdbc, table);
        }
        String column = Fixtures.defaults(table).keySet().iterator().next();
        for (String mutation :
            List.of("UPDATE learning." + table + " SET " + column + " = " + column, "DELETE FROM learning." + table, "TRUNCATE learning." + table + " CASCADE")) {
          assertThatThrownBy(() -> jdbc.sql(mutation).update())
              .as(mutation)
              .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("LS000"));
        }
      }
      assertThat(LearningSchema.APPEND_ONLY_TABLES).contains("learning_evidence", "glk_contributor", "sr_merge_audit", "sr_merge_contributor");
    }
  }

  // ---- keys -------------------------------------------------------------------------------------------------

  @Test
  void oneForgettingClockPerUserAndConceptAndOneContributorPerDerivationAndTopic() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String user = "'" + Fixtures.USER + "'::uuid";
      Fixtures.insert(jdbc, "global_sr_state", Map.of("user_id", user));
      assertRejected(jdbc, Fixtures.insertSql("global_sr_state", Map.of("user_id", user, "schedule_status", "'GRADUATED'", "current_step", "30",
          "next_review_date", "NULL")), UNIQUE_VIOLATION, "a second clock for one (user, concept)");

      String derivation = "'00000000-0000-4000-8000-0000000000d7'::uuid";
      Fixtures.insert(jdbc, "glk_contributor", Map.of("derivation_id", derivation));
      assertRejected(jdbc, Fixtures.insertSql("glk_contributor", Map.of("derivation_id", derivation, "computed", "false",
          "contributor_mastery_score", "NULL")), UNIQUE_VIOLATION, "a second contributor row for one (derivation_id, legacy_topic_key)");
      assertThatCode(() -> Fixtures.insert(jdbc, "glk_contributor", Map.of("derivation_id", derivation, "legacy_topic_key", "'integral'")))
          .doesNotThrowAnyException();

      Fixtures.insert(jdbc, "global_learner_knowledge", Map.of("derivation_id", derivation));
      assertRejected(jdbc, Fixtures.insertSql("global_learner_knowledge", Map.of("derivation_id", derivation)), UNIQUE_VIOLATION,
          "a derivation id names one GLK row");

      Fixtures.insert(jdbc, "learning_evidence", Map.of("source_ref", "'ref-x'"));
      assertRejected(jdbc, Fixtures.insertSql("learning_evidence", Map.of("source_ref", "'ref-x'")), UNIQUE_VIOLATION,
          "UNIQUE (evidence_kind, source_ref, source_revision)");
      assertThatCode(() -> Fixtures.insert(jdbc, "learning_evidence", Map.of("source_ref", "'ref-x'", "source_revision", "2",
          "revision_kind", "'retracted'"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "learning_evidence", Map.of("source_ref", "'ref-x'", "source_revision", "3",
          "revision_kind", "'recorded'"))).as("re-creation after a retraction records at the NEXT revision (T7)").doesNotThrowAnyException();
    }
  }

  // ---- CHECKs ------------------------------------------------------------------------------------------------

  /** (table, overrides, why) — every one must be refused by a CHECK constraint. */
  private static List<Object[]> checkCases() {
    List<Object[]> cases = new ArrayList<>();
    cases.add(c("learning_evidence", Map.of("evidence_kind", "'quiz'"), "evidence_kind enum"));
    cases.add(c("learning_evidence", Map.of("revision_kind", "'edited'"), "revision_kind enum"));
    cases.add(c("learning_evidence", Map.of("source_revision", "0"), "revisions start at 1"));
    cases.add(c("learning_evidence", Map.of("revision_kind", "'superseded'"), "revision 1 is always recorded"));
    cases.add(c("learning_evidence", Map.of("payload_sha256", "'xyz'"), "payload digest shape"));
    cases.add(c("learning_evidence", Map.of("payload", "'[]'::jsonb"), "payload is an object"));
    // every table holding a migrated row: the origin enum CHECK bites on its own (an 'IMPORTED' row also satisfies the
    // §M32 CHECK, so only the enum CHECK can refuse it)
    for (String table : LearningSchema.PROVENANCE_TABLES) {
      cases.add(c(table, Map.of("origin", "'IMPORTED'", "migrated_at", "now()"), table + " origin enum"));
    }
    for (String mirror : LearningSchema.MIRROR_TABLES) {
      cases.add(c(mirror, Map.of("row_sha256", "'abc'"), mirror + " row digest shape"));
      cases.add(c(mirror, Map.of("source_position", "-1"), mirror + " position >= 0"));
      String timestamp = mirror.equals("legacy_sr_review") ? "reviewed_at" : "created_at";
      cases.add(c(mirror, Map.of(timestamp, "'2026-01-01T00:00:00.000Z'"), mirror + " timestamp token needs microseconds"));
    }
    cases.add(c("legacy_study_session", Map.of("date", "'2026-1-1'"), "date token shape"));
    cases.add(c("legacy_study_session", Map.of("source", "'raw'"), "raw text without its digest"));
    cases.add(c("legacy_study_session", Map.of("source_sha256", "repeat('a', 64)"), "digest without its length"));
    cases.add(c("legacy_sr_item", Map.of("next_review_date", "'10000-01-01'"), "five-digit year is not a date token"));
    cases.add(c("legacy_sr_item", Map.of("ref_type", "repeat('x', 25)"), "VARCHAR(24) codes stay <= 24 code points"));
    cases.add(c("legacy_wrong_answer", Map.of("tags_count", "-1"), "tags count >= 0"));
    cases.add(c("legacy_topic_progress", Map.of("mastery_cause", "'guess'", "mastery_position", "1"), "mastery cause enum"));
    cases.add(c("legacy_topic_progress", Map.of("mastery_cause", "'cron_mastery'"), "cause and position travel together"));
    cases.add(c("legacy_topic_progress", Map.of("mastery_calculated_at", "'2026-01-01T00:00:00.000000Z'"), "calculated-at implies calculated"));
    cases.add(c("global_learner_knowledge", Map.of("provenance", "'guess'"), "GLK provenance enum"));
    cases.add(c("global_learner_knowledge", Map.of("confidence", "'high'"), "GLK confidence enum"));
    cases.add(c("glk_contributor", Map.of("contributor_mastery_score", "NULL"), "a computed contributor has a score"));
    cases.add(c("glk_contributor", Map.of("computed", "false"), "an uncomputed contributor has no score"));
    cases.add(c("glk_contributor", Map.of("fan_out", "0"), "fan_out >= 1"));
    cases.add(c("global_sr_state", Map.of("schedule_status", "'PAUSED'"), "schedule status enum"));
    cases.add(c("global_sr_state", Map.of("scheduler_model", "'sm2'"), "scheduler model is ladder-v1"));
    cases.add(c("global_sr_state", Map.of("current_step", "2"), "current step on the ladder"));
    cases.add(c("global_sr_state", Map.of("next_review_date", "NULL"), "ACTIVE needs a due date"));
    cases.add(c("global_sr_state", Map.of("schedule_status", "'GRADUATED'", "current_step", "30"), "only ACTIVE has a due date"));
    cases.add(c("global_sr_state", Map.of("schedule_status", "'HISTORICAL_ONLY'", "next_review_date", "NULL"), "HISTORICAL_ONLY has no step"));
    cases.add(c("sr_merge_contributor", Map.of("disposition", "'DROPPED'"), "merge disposition enum"));
    cases.add(c("preparation_progress", Map.of("provenance", "'guess'"), "progress provenance enum"));
    cases.add(c("preparation_progress", Map.of("completed_at", "now()"), "completed_at implies is_completed"));
    cases.add(c("preparation_concept_progress", Map.of("contributing_topic_ids", "'{}'::uuid[]"), "an empty contributing topic list"));
    cases.add(c("learning_unmapped", Map.of("dataset", "'exam'"), "quarantine dataset enum"));
    cases.add(c("learning_unmapped", Map.of("outcome", "'lower_case'"), "quarantine outcome is an upper-snake token"));
    cases.add(c("learning_backfill_run", Map.of("status", "'failed'"), "run status enum"));
    cases.add(c("learning_backfill_run", Map.of("status", "'completed'"), "a completed run has completed_at"));
    cases.add(c("learning_backfill_checkpoint", Map.of("status", "'skipped'"), "checkpoint status enum"));
    cases.add(c("learning_backfill_checkpoint", Map.of("status", "'rejected'"), "a rejected checkpoint names its reason"));
    cases.add(c("learning_backfill_checkpoint", Map.of("status", "'rejected'", "rejection_reason", "'NOPE'"), "rejection reason enum"));
    cases.add(c("learning_backfill_checkpoint", Map.of("rejection_reason", "'NO_BASELINE'"), "only a rejected checkpoint has a reason"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark", "'{\"studySessionStream\":0,\"reviewItemStream\":0}'::jsonb"), "watermark misses a stream"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark",
        "'{\"studySessionStream\":0,\"reviewItemStream\":0,\"learningFactStream\":0,\"x\":1}'::jsonb"), "watermark has an extra key"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark",
        "'{\"studySessionStream\":-1,\"reviewItemStream\":0,\"learningFactStream\":0}'::jsonb"), "negative watermark position"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark",
        "'{\"studySessionStream\":0,\"reviewItemStream\":0.5,\"learningFactStream\":0}'::jsonb"), "fractional watermark position"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark",
        "'{\"studySessionStream\":0,\"reviewItemStream\":0,\"learningFactStream\":\"7\"}'::jsonb"), "string watermark position"));
    cases.add(c("learning_backfill_checkpoint", Map.of("watermark", "'5'::jsonb"), "scalar watermark"));
    cases.add(c("learning_parity_incident", Map.of("kind", "'OOPS'"), "incident kind enum"));
    cases.add(c("learning_parity_incident", Map.of("event_type", "'review.item.changed'"), "incident event type is a learning fact type"));
    cases.add(c("learning_parity_incident", Map.of("stream_key", "'someone-else'"), "incident stream key is the learner id"));
    cases.add(c("learning_apply_cursor", Map.of("status", "'RUNNING'", "consumer_name", "'other-consumer'"), "cursor status enum"));
    cases.add(c("learning_apply_cursor", Map.of("status", "'HOLDING'", "consumer_name", "'other-consumer'"), "HOLDING needs holding_since"));
    cases.add(c("learning_apply_cursor", Map.of("hold_passes", "3", "consumer_name", "'other-consumer'"), "only HOLDING counts passes"));
    cases.add(c("learning_apply_cursor", Map.of("status", "'HALTED'", "consumer_name", "'other-consumer'"), "HALTED names its incident"));
    cases.add(c("learning_apply_cursor", Map.of("applied_sequence", "-1", "consumer_name", "'other-consumer'"), "applied >= base watermark"));
    cases.add(c("learning_shadow_receipt", Map.of("event_type", "'study.session.changed'"), "receipt event type is a learning fact type"));
    cases.add(c("learning_shadow_receipt", Map.of("affected_topic_keys", "ARRAY['a', 'b', 'c']"), "at most pre- and post-image topics"));
    cases.add(c("learning_parity_report", Map.of("verdict", "'GREEN'"), "report verdict enum"));
    cases.add(c("learning_parity_report", Map.of("compared_count", "0"), "never CLEAN over zero compared learners"));
    cases.add(c("learning_parity_report", Map.of("verdict", "'DRIFT'"), "DRIFT needs a drift"));
    cases.add(c("learning_parity_report", Map.of("drift_count", "2"), "CLEAN has no drift"));
    cases.add(c("learning_consumer_incident", Map.of("kind", "'INVALID_FACT'"), "a consumer incident is an INVALID_ENVELOPE"));
    cases.add(c("learning_consumer_incident", Map.of("event_type", "'study.session.changed'"), "consumer incident event type is a learning fact type"));
    cases.add(c("learning_consumer_incident", Map.of("backbone_append_xid", "0"), "consumer incident names a real backbone transaction"));
    cases.add(c("learning_consumer_incident", Map.of("detail", "''"), "consumer incident detail is never empty"));
    cases.add(c("learning_consumer_incident", Map.of("payload_digest", "'xyz'"), "consumer incident digest is a sha256"));
    cases.add(c("learning_consumer_incident", Map.of("consumer_name", "'X'"), "consumer incident consumer name shape"));
    return cases;
  }

  private static Object[] c(String table, Map<String, String> overrides, String why) {
    return new Object[] {table, overrides, why};
  }

  @Test
  @SuppressWarnings("unchecked")
  void everyEnumAndShapeCheckBites() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      Fixtures.seedParents(jdbc);
      // every default fixture row is itself valid (so each refusal below is caused by its override alone)
      for (String table : LearningSchema.TABLES) {
        if (!List.of("learning_apply_cursor").contains(table)) {
          assertThatCode(() -> Fixtures.insert(jdbc, table, table.equals("learning_shadow_receipt") ? Map.of("stream_position", "2") : Map.of()))
              .as("the %s fixture row is valid", table)
              .doesNotThrowAnyException();
        }
      }
      List<String> missed = new ArrayList<>();
      for (Object[] test : checkCases()) {
        String table = (String) test[0];
        Map<String, String> overrides = new LinkedHashMap<>((Map<String, String>) test[1]);
        if (table.equals("learning_shadow_receipt")) {
          overrides.putIfAbsent("stream_position", "3");
        }
        try {
          Fixtures.insert(jdbc, table, overrides);
          missed.add(test[2] + " (accepted)");
        } catch (RuntimeException refused) {
          String state = LearningProvisioning.sqlState(refused);
          if (!CHECK_VIOLATION.equals(state)) {
            missed.add(test[2] + " (SQLSTATE " + state + ")");
          }
        }
      }
      assertThat(missed).as("CHECK cases that did not bite as a check violation").isEmpty();
    }
  }

  @Test
  void theM32ProvenanceCheckBitesOnEveryTableHoldingAMigratedRow() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      for (String table : LearningSchema.PROVENANCE_TABLES) {
        assertThat(columns(jdbc, table)).as("%s carries origin + migrated_at", table).contains("origin", "migrated_at");
        assertRejected(jdbc, Fixtures.insertSql(table, Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "NULL")), CHECK_VIOLATION,
            table + ": a MIGRATION_BASELINE row without migrated_at");
        assertThatCode(() -> Fixtures.insert(jdbc, table, Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()")))
            .as("%s: a MIGRATION_BASELINE row with migrated_at", table)
            .doesNotThrowAnyException();
      }
      assertThat(LearningSchema.PROVENANCE_TABLES)
          .contains("learning_evidence", "legacy_study_session", "legacy_wrong_answer", "legacy_sr_item", "legacy_sr_review", "legacy_topic_progress",
              "global_learner_knowledge", "global_sr_state", "preparation_progress", "preparation_concept_progress");
    }
  }

  @Test
  void lossyOrMissingValuesAreRefusedAndLosslessLegacyValuesAreAccepted() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      // T22: unknown / empty codes, off-ladder and negative SMALLINTs and UNREPRESENTABLE dates are mirrored exactly
      assertThatCode(() -> Fixtures.insert(jdbc, "legacy_sr_item", Map.of("ref_type", "''", "status", "'weird'", "current_step", "2",
          "lapse_count", "-5", "next_review_date", "'UNREPRESENTABLE'", "created_at", "'UNREPRESENTABLE'"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "legacy_wrong_answer", Map.of("difficulty", "''", "consecutive_correct", "-1",
          "correct_reasoning", "'raw reasoning'", "tags", "ARRAY[NULL, 'x']::text[]", "tags_count", "2"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "learning_evidence", Map.of("occurred_at", "NULL", "provenance",
          "'{\"occurredAt\":\"UNREPRESENTABLE\"}'::jsonb"))).as("an UNREPRESENTABLE source date leaves occurred_at NULL (T22 d)").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "legacy_topic_progress", Map.of("mastery_score", "101", "mastery_calculated", "true",
          "mastery_cause", "'import_backup'", "mastery_position", "7"))).as("no CHECK range assumed on a SMALLINT").doesNotThrowAnyException();
      assertRejected(jdbc, Fixtures.insertSql("legacy_wrong_answer", Map.of("correct_reasoning_sha256", "NULL")), NOT_NULL_VIOLATION,
          "a NOT NULL free-text column always keeps its digest");
    }
  }

  // ---- the SECURITY DEFINER write paths ------------------------------------------------------------------------

  private static void completedCheckpoint(JdbcClient jdbc, String runKey, long learningFactStream) {
    Fixtures.insert(jdbc, "learning_backfill_run", Map.of("run_key", "'" + runKey + "'"));
    Fixtures.insert(jdbc, "learning_backfill_checkpoint", Map.of("run_key", "'" + runKey + "'", "user_id", "'" + Fixtures.USER + "'::uuid",
        "status", "'completed'", "completed_at", "now()", "watermark",
        "'{\"studySessionStream\":3,\"reviewItemStream\":2,\"learningFactStream\":" + learningFactStream + "}'::jsonb"));
  }

  private static String state(JdbcClient jdbc, String sql, Object... params) {
    try {
      jdbc.sql(sql).params(params).query().singleRow();
      return "OK";
    } catch (RuntimeException e) {
      return LearningProvisioning.sqlState(e);
    }
  }

  @Test
  void theShadowWritePathsOpenAdvanceHoldHaltAndRebaseALearnerStream() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String user = Fixtures.USER.toString();
      String c = Fixtures.CONSUMER;
      String open = "SELECT * FROM learning.learning_shadow_open_cursor(?, ?::uuid)";
      String applied =
          "SELECT learning.learning_shadow_record_applied(?, ?::uuid, ?, gen_random_uuid(), 'study.session.state.changed', repeat('f', 64),"
              + " ARRAY['turev'], now())";

      assertThat(state(jdbc, open, c, user)).as("no completed backfill for the learner").isEqualTo("LS001");
      completedCheckpoint(jdbc, "run-a", 5);
      Map<String, Object> cursor = jdbc.sql(open).params(c, user).query().singleRow();
      assertThat(cursor).containsEntry("status", "OPEN").containsEntry("base_watermark", 5L).containsEntry("applied_sequence", 5L);

      assertThat(state(jdbc, applied, c, user, 7L)).as("a gap is never receipted").isEqualTo("LS005");
      assertThat(jdbc.sql("SELECT learning.learning_shadow_record_hold(?, ?::uuid)").params(c, user).query(Integer.class).single()).isEqualTo(1);
      assertThat(jdbc.sql("SELECT learning.learning_shadow_record_hold(?, ?::uuid)").params(c, user).query(Integer.class).single()).isEqualTo(2);
      assertThat(jdbc.sql("SELECT status FROM learning.learning_apply_cursor").query(String.class).single()).isEqualTo("HOLDING");
      assertThat(state(jdbc, applied, c, user, 6L)).isEqualTo("OK");
      assertThat(jdbc.sql("SELECT status || ':' || applied_sequence || ':' || hold_passes FROM learning.learning_apply_cursor").query(String.class).single())
          .as("the gap closed: OPEN again, passes reset")
          .isEqualTo("OPEN:6:0");
      assertThat(state(jdbc, applied, c, user, 7L)).isEqualTo("OK");
      assertThat(state(jdbc, applied, c, user, 8L)).isEqualTo("OK");
      assertThat(jdbc.sql("SELECT affected_topic_keys[1] FROM learning.learning_shadow_receipt WHERE stream_position = 6").query(String.class).single())
          .isEqualTo("turev");
      assertThat(state(jdbc, "SELECT * FROM learning.learning_shadow_claim_cursor(?, ?::uuid)", c, user)).isEqualTo("OK");

      jdbc.sql("SELECT learning.learning_shadow_record_incident(?, ?::uuid, 'SEQUENCE_GAP', 10, NULL, NULL, 'gap held too long', ARRAY['10'], NULL)")
          .params(c, user)
          .query()
          .singleRow();
      assertThat(jdbc.sql("SELECT status FROM learning.learning_apply_cursor").query(String.class).single()).isEqualTo("HALTED");
      assertThat(state(jdbc, applied, c, user, 9L)).as("a halted stream applies nothing").isEqualTo("LS004");
      assertThat(state(jdbc, "SELECT learning.learning_shadow_record_hold(?, ?::uuid)", c, user)).isEqualTo("LS004");

      // a completed checkpoint below the current base never becomes the learner's latest (the HIGHEST
      // learningFactStream wins: run-a, 5), so re-opening keeps the base and the halt
      completedCheckpoint(jdbc, "run-b", 4);
      assertThat(state(jdbc, open, c, user)).isEqualTo("OK");
      assertThat(jdbc.sql("SELECT base_run_key || ':' || status || ':' || applied_sequence FROM learning.learning_apply_cursor").query(String.class).single())
          .isEqualTo("run-a:HALTED:8");
      // a NEWER latest checkpoint (7 > base 5) that is still below the applied sequence (8) may never move the stream
      // back: LS002, and the cursor is untouched (position 8 is never re-receipted)
      completedCheckpoint(jdbc, "run-b2", 7);
      assertThat(state(jdbc, open, c, user)).as("a rebase below the applied sequence").isEqualTo("LS002");
      assertThat(jdbc.sql("SELECT base_run_key || ':' || status || ':' || applied_sequence || ':' || rebase_count FROM learning.learning_apply_cursor")
              .query(String.class)
              .single())
          .isEqualTo("run-a:HALTED:8:0");
      // a newer re-baseline at or above the applied sequence rebases the halted stream (recovery = re-baseline + rebase)
      completedCheckpoint(jdbc, "run-c", 9);
      assertThat(state(jdbc, "SELECT * FROM learning.learning_shadow_claim_cursor(?, ?::uuid)", c, user))
          .as("a cursor not based on the latest completed run must be re-opened")
          .isEqualTo("LS001");
      Map<String, Object> rebased = jdbc.sql(open).params(c, user).query().singleRow();
      assertThat(rebased).containsEntry("status", "OPEN").containsEntry("base_run_key", "run-c").containsEntry("applied_sequence", 9L)
          .containsEntry("rebase_count", 1);
      assertThat(rebased.get("halted_incident_id")).isNull();

      // an in-progress checkpoint of the learner blocks the stream
      Fixtures.insert(jdbc, "learning_backfill_run", Map.of("run_key", "'run-d'"));
      Fixtures.insert(jdbc, "learning_backfill_checkpoint", Map.of("run_key", "'run-d'", "user_id", "'" + user + "'::uuid"));
      assertThat(state(jdbc, applied, c, user, 10L)).isEqualTo("LS001");
      assertThat(state(jdbc, "SELECT learning.learning_shadow_claim_cursor(?, ?::uuid)", "unknown-consumer", user)).isEqualTo("LS003");
      assertThat(state(jdbc, open, "X", user)).as("invalid consumer name").isEqualTo("LS009");
    }
  }

  /**
   * D-W7-F-incident-2: an invalid envelope that names no learner is stored durably, keyed by its backbone row, without a
   * learner stream or cursor; a re-read of the same row records nothing new.
   */
  @Test
  void theConsumerIncidentWritePathRecordsAnInvalidEnvelopeNamingNoLearnerOncePerBackboneRow() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String sql = "SELECT learning.learning_shadow_record_consumer_incident(?, 'INVALID_ENVELOPE', ?::uuid, ?, 'study.session.state.changed',"
          + " 'INVALID_ENVELOPE: no learner', repeat('d', 64))";
      String row = "11111111-2222-4333-8444-555555555555";
      String first = jdbc.sql(sql).params(Fixtures.CONSUMER, row, 77L).query(String.class).single();
      String again = jdbc.sql(sql).params(Fixtures.CONSUMER, row, 77L).query(String.class).single();
      assertThat(again).as("a re-read of the same backbone row returns the first incident").isEqualTo(first);
      assertThat(jdbc.sql("SELECT count(*)::int FROM learning.learning_consumer_incident").query(Integer.class).single()).isEqualTo(1);
      assertThat(jdbc.sql("SELECT kind || '|' || backbone_append_xid || '|' || event_type FROM learning.learning_consumer_incident WHERE id = ?::uuid")
              .param(first)
              .query(String.class)
              .single())
          .isEqualTo("INVALID_ENVELOPE|77|study.session.state.changed");
      // another backbone row, and the same row seen by another consumer, are separate incidents
      assertThat(jdbc.sql(sql).params(Fixtures.CONSUMER, "11111111-2222-4333-8444-666666666666", 78L).query(String.class).single()).isNotEqualTo(first);
      assertThat(jdbc.sql(sql).params("other-consumer", row, 77L).query(String.class).single()).isNotEqualTo(first);
      assertThat(jdbc.sql("SELECT count(*)::int FROM learning.learning_consumer_incident").query(Integer.class).single()).isEqualTo(3);
      // no learner stream is needed, opened or halted
      assertThat(jdbc.sql("SELECT count(*)::int FROM learning.learning_apply_cursor").query(Integer.class).single()).isZero();
      assertThat(state(jdbc, "SELECT learning.learning_shadow_record_consumer_incident(?, 'INVALID_ENVELOPE', NULL, 1, NULL, 'x', NULL)",
              Fixtures.CONSUMER))
          .as("keyed by its backbone event id")
          .isEqualTo("LS009");
      assertThat(state(jdbc, "SELECT learning.learning_shadow_record_consumer_incident(?, 'INVALID_FACT', gen_random_uuid(), 1, NULL, 'x', NULL)",
              Fixtures.CONSUMER))
          .isEqualTo(CHECK_VIOLATION);
      assertRejected(jdbc, Fixtures.insertSql("learning_consumer_incident", Map.of("backbone_event_id", "'" + row + "'::uuid")), UNIQUE_VIOLATION,
          "one incident per (consumer, backbone row)");
      assertThatThrownBy(() -> jdbc.sql("UPDATE learning.learning_consumer_incident SET detail = 'rewritten'").update())
          .as("append-only even for the owner")
          .satisfies(e -> assertThat(LearningProvisioning.sqlState(e)).isEqualTo("LS000"));
    }
  }

  @Test
  void theParityReportWritePathNeverRecordsCleanOverZeroComparedLearners() {
    try (LearningProvisioning p = LearningProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String sql = "SELECT learning.learning_record_parity_report(?, ?, ?, ?, '{}'::jsonb, NULL)";
      assertThat(state(jdbc, sql, "CLEAN", 3, 1, 0)).isEqualTo("OK");
      assertThat(state(jdbc, sql, "NO_COMPARABLE_LEARNERS", 0, 4, 0)).isEqualTo("OK");
      assertThat(state(jdbc, sql, "CLEAN", 0, 4, 0)).isEqualTo(CHECK_VIOLATION);
      assertThat(state(jdbc, sql, "DRIFT", 3, 0, 0)).isEqualTo(CHECK_VIOLATION);
      assertThat(jdbc.sql("SELECT count(*)::int FROM learning.learning_parity_report").query(Integer.class).single()).isEqualTo(2);
    }
  }
}
