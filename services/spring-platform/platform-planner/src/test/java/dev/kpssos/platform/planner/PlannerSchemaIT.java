package dev.kpssos.platform.planner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.planner.PlannerProvisioning.Fixtures;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 ({@code postgres:17-alpine}) — the Planner schema shape (V020) and its database-level invariants
 * (WAVE8_EXECUTION_BRIEF §2 T2, §4 W8-A). Everything here is driven as the schema OWNER, so it proves the DATABASE
 * enforces the invariant (append-only sealed records and post-seal log, one sealed record per legacy day, one day per
 * (Preparation, date), the §M32 provenance CHECK, the rejection-reason CHECK, lossless legacy values), not merely the
 * runtime role's missing grants. Column checks are "contains" (V020 is W8-F's to extend in R2); the table set is exact
 * (T2: "exact list").
 */
class PlannerSchemaIT {

  private static final String CHECK_VIOLATION = "23514";
  private static final String UNIQUE_VIOLATION = "23505";

  /** The T2 columns every table must carry. */
  private static final Map<String, List<String>> REQUIRED_COLUMNS = requiredColumns();

  private static Map<String, List<String>> requiredColumns() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put(
        "planner_program_day",
        List.of(
            "legacy_day_id", "user_id", "preparation_id", "day_date_token", "day_date", "day_number", "phase", "is_buffer", "is_exam_day",
            "is_rest_day", "note", "note_sha256", "note_length", "edit_note", "edit_note_sha256", "edit_note_length", "edited_at",
            "closed_at", "created_at", "updated_at", "row_sha256", "source_position", "origin", "migrated_at"));
    m.put(
        "planner_task",
        List.of(
            "legacy_task_id", "user_id", "preparation_id", "legacy_day_id", "subject_key", "topic_key", "topic_key_oversize_sha256",
            "topic_key_oversize_length", "curriculum_topic_id", "type", "title", "title_sha256", "title_length", "target_questions",
            "status", "carried_from_task_id", "carry_count", "sort_order", "completed_at", "created_at", "updated_at", "cancel_note",
            "cancel_note_sha256", "cancel_note_length", "row_sha256", "source_position", "origin", "migrated_at"));
    m.put(
        "planner_sealed_day",
        List.of(
            "sealed_record_id", "legacy_day_id", "user_id", "preparation_id", "day_date_token", "closed_at_token", "seal_origin",
            "day_row_sha256", "task_set_sha256", "task_count", "source_position", "recorded_at", "origin", "migrated_at"));
    m.put(
        "planner_post_seal_change",
        List.of("legacy_day_id", "legacy_task_id", "source_position", "cause", "row_sha256_before", "row_sha256_after", "origin", "migrated_at"));
    m.put("planner_unmapped", List.of("run_key", "user_id", "legacy_task_id", "topic_key_sha256", "outcome"));
    m.put("planner_backfill_run", List.of("run_key", "status"));
    m.put("planner_backfill_checkpoint", List.of("run_key", "user_id", "status", "rejection_reason", "watermark"));
    m.put("planner_parity_incident", List.of("id", "consumer_name", "stream_key", "kind", "detail"));
    m.put("planner_apply_cursor", List.of("consumer_name", "stream_key", "base_run_key", "base_watermark", "applied_sequence", "status",
        "holding_since"));
    m.put("planner_shadow_receipt", List.of("consumer_name", "event_id", "stream_key", "stream_position", "event_type", "payload_digest"));
    m.put("planner_parity_report", List.of("id", "verdict", "summary"));
    return m;
  }

  private static List<String> columns(JdbcClient jdbc, String table) {
    return jdbc.sql("SELECT column_name FROM information_schema.columns WHERE table_schema = 'planner' AND table_name = ? ORDER BY ordinal_position")
        .param(table)
        .query(String.class)
        .list();
  }

  private static void assertRejected(JdbcClient jdbc, String sql, String sqlState, String why) {
    assertThatThrownBy(() -> jdbc.sql(sql).update())
        .as(why)
        .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).as("%s — SQLSTATE", why).isEqualTo(sqlState));
  }

  private static String state(JdbcClient jdbc, String sql, Object... params) {
    try {
      jdbc.sql(sql).params(params).query().listOfRows();
      return "OK";
    } catch (RuntimeException e) {
      return PlannerProvisioning.sqlState(e);
    }
  }

  // ---- ownership and shape -----------------------------------------------------------------------------------

  @Test
  void freshMigrationAppliesV001ToV020AndCreatesExactlyTheT2TablesAndFunctions() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();

      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
              .query(String.class)
              .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "019", "020");

      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'planner' ORDER BY table_name").query(String.class).list();
      assertThat(tables).containsExactlyInAnyOrderElementsOf(PlannerSchema.TABLES);
      assertThat(REQUIRED_COLUMNS.keySet()).containsExactlyElementsOf(PlannerSchema.TABLES);
      for (Map.Entry<String, List<String>> table : REQUIRED_COLUMNS.entrySet()) {
        assertThat(columns(jdbc, table.getKey())).as("columns of %s", table.getKey()).containsAll(table.getValue());
      }
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'planner' AND table_name = 'platform_outbox'")
              .query(Integer.class)
              .single())
          .as("no planner.platform_outbox: the shadow never emits (T2)")
          .isZero();

      for (String function : PlannerSchema.RUNTIME_FUNCTIONS) {
        assertThat(jdbc.sql("SELECT to_regprocedure(?) IS NOT NULL").param(function).query(Boolean.class).single()).as(function).isTrue();
        assertThat(jdbc.sql("SELECT p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure(?)").param(function).query(Boolean.class).single())
            .as("%s is SECURITY DEFINER", function)
            .isTrue();
      }
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.columns WHERE table_schema = 'planner' AND column_default IS NOT NULL")
              .query(Integer.class)
              .single())
          .as("no business column invents a value through a default")
          .isZero();
      assertThat(jdbc.sql("SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'planner' AND c.relkind = 'S'")
              .query(Integer.class)
              .single())
          .as("no sequence: every id is supplied by the application")
          .isZero();
    }
  }

  @Test
  void aSecondMigrateIsANoOp() {
    try (PlannerProvisioning p = PlannerProvisioning.migrated()) {
      assertThat(p.migrate(p.ownerConnection()).migrationsExecuted).isZero();
    }
  }

  @Test
  void noForeignKeyLeavesOrEntersThePlannerSchemaAndNoTaskReferencesADay() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM pg_constraint k JOIN pg_class src ON src.oid = k.conrelid JOIN pg_namespace sn ON sn.oid = src.relnamespace"
                          + " JOIN pg_class dst ON dst.oid = k.confrelid JOIN pg_namespace dn ON dn.oid = dst.relnamespace"
                          + " WHERE k.contype = 'f' AND (sn.nspname = 'planner') <> (dn.nspname = 'planner')")
                  .query(Integer.class)
                  .single())
          .isZero();
      assertThat(
              jdbc.sql(
                      "SELECT string_agg(src.relname || '->' || dst.relname, ',' ORDER BY src.relname) FROM pg_constraint k"
                          + " JOIN pg_class src ON src.oid = k.conrelid JOIN pg_namespace sn ON sn.oid = src.relnamespace"
                          + " JOIN pg_class dst ON dst.oid = k.confrelid WHERE k.contype = 'f' AND sn.nspname = 'planner'")
                  .query(String.class)
                  .single())
          .as("exactly the three internal shadow / backfill links (no task -> day FK, T4)")
          .isEqualTo(
              "planner_apply_cursor->planner_parity_incident,planner_backfill_checkpoint->planner_backfill_run,"
                  + "planner_shadow_receipt->planner_apply_cursor");
      // T4: a task row may be mirrored before its day row
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_task", Map.of("legacy_day_id", "gen_random_uuid()"))).doesNotThrowAnyException();
    }
  }

  // ---- append-only -------------------------------------------------------------------------------------------

  @Test
  void everyAppendOnlyTableRejectsUpdateDeleteAndTruncateEvenForTheOwner() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      Fixtures.seedParents(jdbc);
      for (String table : PlannerSchema.APPEND_ONLY_TABLES) {
        Fixtures.insert(jdbc, table, table.equals("planner_shadow_receipt") ? Map.of("stream_position", "1") : Map.of());
        String column = Fixtures.defaults(table).keySet().iterator().next();
        for (String mutation :
            List.of("UPDATE planner." + table + " SET " + column + " = " + column, "DELETE FROM planner." + table, "TRUNCATE planner." + table + " CASCADE")) {
          assertThatThrownBy(() -> jdbc.sql(mutation).update())
              .as(mutation)
              .satisfies(e -> assertThat(PlannerProvisioning.sqlState(e)).isEqualTo("PS000"));
        }
      }
      assertThat(PlannerSchema.APPEND_ONLY_TABLES).contains("planner_sealed_day", "planner_post_seal_change", "planner_unmapped");
    }
  }

  @Test
  void aSealedRecordIsNeverUpdatedAndAPostSealChangeNeverRewritten() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String day = "'" + Fixtures.DAY + "'::uuid";
      Fixtures.insert(jdbc, "planner_sealed_day", Map.of("legacy_day_id", day));
      Fixtures.insert(jdbc, "planner_post_seal_change", Map.of("legacy_day_id", day, "source_position", "8"));
      for (String mutation :
          List.of(
              "UPDATE planner.planner_sealed_day SET task_count = task_count + 1",
              "UPDATE planner.planner_sealed_day SET task_set_sha256 = repeat('c', 64)",
              "DELETE FROM planner.planner_sealed_day WHERE legacy_day_id = " + day,
              "UPDATE planner.planner_post_seal_change SET row_sha256_after = repeat('c', 64)",
              "DELETE FROM planner.planner_post_seal_change")) {
        assertThat(state(jdbc, mutation)).as(mutation).isEqualTo("PS000");
      }
      assertThat(jdbc.sql("SELECT task_count FROM planner.planner_sealed_day").query(Integer.class).single()).isEqualTo(5);
    }
  }

  // ---- keys -------------------------------------------------------------------------------------------------

  @Test
  void aDuplicateSealedRecordIsRejectedAndOneDayPerPreparationAndDateBites() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String day = "'" + Fixtures.DAY + "'::uuid";
      Fixtures.insert(jdbc, "planner_sealed_day", Map.of("legacy_day_id", day));
      assertRejected(jdbc, Fixtures.insertSql("planner_sealed_day", Map.of("legacy_day_id", day, "seal_origin", "'IMPORTED_SEALED'")),
          UNIQUE_VIOLATION, "one sealed record per legacy day (T7)");

      String prep = "'" + Fixtures.PREPARATION + "'::uuid";
      Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", prep));
      assertRejected(jdbc, Fixtures.insertSql("planner_program_day", Map.of("preparation_id", prep)), UNIQUE_VIOLATION,
          "UNIQUE (preparation_id, day_date) where both are non-null");
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", prep, "day_date_token", "'2026-07-16'",
          "day_date", "DATE '2026-07-16'"))).as("another date of the same Preparation").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", "NULL")))
          .as("a NULL Preparation is not keyed").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", "NULL")))
          .as("two unattributed days of one date are not keyed").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", prep, "day_date_token", "'UNREPRESENTABLE'",
          "day_date", "NULL"))).as("an UNREPRESENTABLE date is not keyed").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("preparation_id", prep, "day_date_token", "'UNREPRESENTABLE'",
          "day_date", "NULL"))).doesNotThrowAnyException();

      Fixtures.insert(jdbc, "planner_post_seal_change", Map.of("legacy_day_id", day, "source_position", "9"));
      assertRejected(jdbc, Fixtures.insertSql("planner_post_seal_change", Map.of("legacy_day_id", day, "source_position", "9")),
          UNIQUE_VIOLATION, "one post-seal row per (day, fact position)");
    }
  }

  /**
   * D-W8-A-15: the post-seal log has one key per origin. A re-baseline writes every changed row of a sealed day at the
   * same position (the re-baseline watermark: baseline rows carry no position of their own), so a MIGRATION_BASELINE row
   * is keyed by (day, task or the day row, watermark); a LIVE_TAIL row stays one per (day, fact position).
   */
  @Test
  void aPostSealChangeIsKeyedPerOriginSoOneReBaselineLogsEveryChangedRowAtItsWatermark() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String day = "'" + Fixtures.DAY + "'::uuid";
      String taskA = "'50000000-0000-4000-8000-0000000000a1'::uuid";
      String taskB = "'50000000-0000-4000-8000-0000000000b1'::uuid";

      // one re-baseline at watermark 20 that changed the day row and two tasks of the same sealed day
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_post_seal_change", rebaselined(day, taskA, "20")))
          .as("a re-baselined task row at the watermark").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_post_seal_change", rebaselined(day, taskB, "20")))
          .as("another task of the same day at the same watermark (different legacy_task_id)").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_post_seal_change", rebaselined(day, "NULL", "20")))
          .as("the day row itself at the same watermark").doesNotThrowAnyException();

      assertRejected(jdbc, Fixtures.insertSql("planner_post_seal_change", rebaselined(day, taskA, "20")), UNIQUE_VIOLATION,
          "a duplicate re-baselined task row (same day, task, watermark)");
      assertRejected(jdbc, Fixtures.insertSql("planner_post_seal_change", rebaselined(day, "NULL", "20")), UNIQUE_VIOLATION,
          "a duplicate re-baselined day row (the NULL task is keyed as the nil uuid)");
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_post_seal_change", rebaselined(day, taskA, "21")))
          .as("the same row at a later re-baseline watermark").doesNotThrowAnyException();

      // the shadow's key is independent of the backfill's, and still one row per (day, fact position)
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_post_seal_change", Map.of("legacy_day_id", day, "legacy_task_id", taskA,
          "source_position", "20"))).as("a LIVE_TAIL fact row at the watermark position").doesNotThrowAnyException();
      assertRejected(jdbc, Fixtures.insertSql("planner_post_seal_change", Map.of("legacy_day_id", day, "legacy_task_id", taskB,
          "source_position", "20")), UNIQUE_VIOLATION, "a LIVE_TAIL duplicate position, even for another task");
      assertRejected(jdbc, Fixtures.insertSql("planner_post_seal_change", Map.of("legacy_day_id", day, "legacy_task_id", "NULL",
          "source_position", "20")), UNIQUE_VIOLATION, "a LIVE_TAIL duplicate position for the day row");

      assertThat(jdbc.sql("SELECT count(*)::int FROM planner.planner_post_seal_change WHERE legacy_day_id = " + day)
              .query(Integer.class).single())
          .isEqualTo(5);
      assertThat(jdbc.sql("SELECT count(*)::int FROM pg_constraint WHERE conname = 'uq_planner_post_seal_change_position'")
              .query(Integer.class).single())
          .as("the single (day, position) UNIQUE is gone").isZero();
      assertThat(jdbc.sql("SELECT indexname || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'planner'"
                  + " AND tablename = 'planner_post_seal_change' AND indexdef LIKE 'CREATE UNIQUE INDEX%'"
                  + " AND indexname <> 'planner_post_seal_change_pkey' ORDER BY indexname")
              .query(String.class).list())
          .satisfiesExactly(
              liveTail -> assertThat(liveTail).startsWith("uq_planner_post_seal_change_live_tail_position ")
                  .contains("(legacy_day_id, source_position)").contains("WHERE (origin = 'LIVE_TAIL'::text)"),
              rebaseline -> assertThat(rebaseline).startsWith("uq_planner_post_seal_change_rebaseline_row_position ")
                  .contains("COALESCE(legacy_task_id, '00000000-0000-0000-0000-000000000000'::uuid)")
                  .contains("WHERE (origin = 'MIGRATION_BASELINE'::text)"));
    }
  }

  /** A MIGRATION_BASELINE {@code 'rebaselined'} post-seal row (the backfill's shape) for the given day, task and position. */
  private static Map<String, String> rebaselined(String day, String task, String position) {
    Map<String, String> row = new LinkedHashMap<>();
    row.put("legacy_day_id", day);
    row.put("legacy_task_id", task);
    row.put("source_position", position);
    row.put("cause", "'rebaselined'");
    row.put("origin", "'MIGRATION_BASELINE'");
    row.put("migrated_at", "now()");
    return row;
  }

  // ---- CHECKs ------------------------------------------------------------------------------------------------

  /** (table, overrides, why) — every one must be refused by a CHECK constraint. */
  private static List<Object[]> checkCases() {
    List<Object[]> cases = new ArrayList<>();
    for (String table : PlannerSchema.PROVENANCE_TABLES) {
      cases.add(c(table, Map.of("origin", "'IMPORTED'", "migrated_at", "now()"), table + " origin enum"));
    }
    for (String mirror : PlannerSchema.MIRROR_TABLES) {
      cases.add(c(mirror, Map.of("row_sha256", "'abc'"), mirror + " row digest shape"));
      cases.add(c(mirror, Map.of("source_position", "-1"), mirror + " position >= 0"));
      cases.add(c(mirror, Map.of("created_at", "'2026-07-15T06:00:00.000Z'"), mirror + " timestamp token needs microseconds"));
      cases.add(c(mirror, Map.of("updated_at", "'infinity'"), mirror + " infinity is stored as UNREPRESENTABLE, never raw"));
    }
    cases.add(c("planner_program_day", Map.of("day_date_token", "'2026-7-15'", "day_date", "NULL"), "date token shape"));
    cases.add(c("planner_program_day", Map.of("day_date_token", "'10000-01-01'", "day_date", "NULL"), "a five-digit year is UNREPRESENTABLE"));
    cases.add(c("planner_program_day", Map.of("day_date_token", "'UNREPRESENTABLE'"), "an UNREPRESENTABLE token has no typed date"));
    cases.add(c("planner_program_day", Map.of("day_date", "NULL"), "a representable token always has its typed date"));
    cases.add(c("planner_program_day", Map.of("day_date", "DATE '2026-07-16'"), "the typed date names exactly the token's date"));
    cases.add(c("planner_program_day", Map.of("phase", "repeat('x', 33)"), "VARCHAR(32) phase stays <= 32 code points"));
    cases.add(c("planner_program_day", Map.of("note", "'raw note'"), "raw note without its digest"));
    cases.add(c("planner_program_day", Map.of("note_sha256", "repeat('a', 64)"), "note digest without its length"));
    cases.add(c("planner_program_day", Map.of("edit_note", "'raw'"), "raw edit note without its digest"));
    cases.add(c("planner_program_day", Map.of("closed_at", "'yesterday'"), "closed_at token shape"));
    cases.add(c("planner_program_day", Map.of("edited_at", "'2026-07-15'"), "edited_at is a timestamp token"));
    cases.add(c("planner_task", Map.of("topic_key", "repeat('k', 129)"), "a raw topic key stays <= 128 code points"));
    cases.add(c("planner_task", Map.of("subject_key", "repeat('s', 129)"), "a raw subject key stays <= 128 code points"));
    cases.add(c("planner_task", Map.of("topic_key_oversize_sha256", "repeat('a', 64)", "topic_key_oversize_length", "300"),
        "an oversize digest never travels with a raw key"));
    cases.add(c("planner_task", Map.of("topic_key", "NULL", "topic_key_oversize_sha256", "repeat('a', 64)", "topic_key_oversize_length", "100"),
        "an oversize key is longer than 128"));
    cases.add(c("planner_task", Map.of("topic_key", "NULL", "topic_key_oversize_sha256", "repeat('a', 64)"), "oversize digest without its length"));
    cases.add(c("planner_task", Map.of("type", "repeat('t', 33)"), "VARCHAR(32) type stays <= 32 code points"));
    cases.add(c("planner_task", Map.of("status", "repeat('s', 33)"), "VARCHAR(32) status stays <= 32 code points"));
    cases.add(c("planner_task", Map.of("title_sha256", "'xyz'"), "title digest shape"));
    cases.add(c("planner_task", Map.of("title_length", "-1"), "title length >= 0"));
    cases.add(c("planner_task", Map.of("cancel_note", "'raw'"), "raw cancel note without its digest"));
    cases.add(c("planner_task", Map.of("completed_at", "'2026-07-15'"), "completed_at is a timestamp token"));
    cases.add(c("planner_sealed_day", Map.of("seal_origin", "'BACKFILL'"), "seal origin enum"));
    cases.add(c("planner_sealed_day", Map.of("seal_origin", "'MIGRATION_BASELINE'"), "a backfill record is a MIGRATION_BASELINE row"));
    cases.add(c("planner_sealed_day", Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()"), "a fact record is a LIVE_TAIL row"));
    cases.add(c("planner_sealed_day", Map.of("closed_at_token", "'2026-07-16'"), "closed_at token is a timestamp token"));
    cases.add(c("planner_sealed_day", Map.of("task_count", "-1"), "task count >= 0"));
    cases.add(c("planner_sealed_day", Map.of("task_set_sha256", "'abc'"), "task set digest shape"));
    cases.add(c("planner_post_seal_change", Map.of("cause", "'edited'"), "post-seal cause is a PlannerFactCause"));
    cases.add(c("planner_post_seal_change", Map.of("source_position", "0"), "a post-seal change is at a fact position"));
    cases.add(c("planner_post_seal_change", Map.of("cause", "'rebaselined'"), "a fact (LIVE_TAIL) row is never rebaselined"));
    cases.add(c("planner_post_seal_change", Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()"),
        "a backfill (MIGRATION_BASELINE) row never carries a fact cause"));
    cases.add(c("planner_post_seal_change", Map.of("row_sha256_after", "'abc'"), "post-seal digest shape"));
    cases.add(c("planner_unmapped", Map.of("outcome", "'RESOLVED'"), "a resolved key is never quarantined"));
    cases.add(c("planner_unmapped", Map.of("topic_key_sha256", "'abc'"), "quarantine digest shape"));
    cases.add(c("planner_unmapped", Map.of("run_key", "''"), "quarantine run key is never empty"));
    cases.add(c("planner_backfill_run", Map.of("status", "'failed'"), "run status enum"));
    cases.add(c("planner_backfill_run", Map.of("status", "'completed'"), "a completed run has completed_at"));
    cases.add(c("planner_backfill_checkpoint", Map.of("status", "'skipped'"), "checkpoint status enum"));
    cases.add(c("planner_backfill_checkpoint", Map.of("status", "'rejected'"), "a rejected checkpoint names its reason"));
    cases.add(c("planner_backfill_checkpoint", Map.of("status", "'rejected'", "rejection_reason", "'NOPE'"), "rejection reason enum"));
    cases.add(c("planner_backfill_checkpoint", Map.of("rejection_reason", "'NO_BASELINE'"), "only a rejected checkpoint has a reason"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'{\"plannerStream\":0}'::jsonb"), "watermark misses a stream"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'{\"plannerStream\":0,\"plannerFactStream\":0,\"x\":1}'::jsonb"),
        "watermark has an extra key"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'{\"plannerStream\":-1,\"plannerFactStream\":0}'::jsonb"),
        "negative watermark position"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'{\"plannerStream\":0,\"plannerFactStream\":0.5}'::jsonb"),
        "fractional watermark position"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'{\"plannerStream\":0,\"plannerFactStream\":\"7\"}'::jsonb"),
        "string watermark position"));
    cases.add(c("planner_backfill_checkpoint", Map.of("watermark", "'5'::jsonb"), "scalar watermark"));
    cases.add(c("planner_parity_incident", Map.of("kind", "'OOPS'"), "incident kind enum"));
    cases.add(c("planner_parity_incident", Map.of("event_type", "'planner.day.changed'"), "incident event type is a planner fact type"));
    cases.add(c("planner_parity_incident", Map.of("stream_key", "'someone-else'"), "incident stream key is the learner id"));
    cases.add(c("planner_apply_cursor", Map.of("status", "'RUNNING'", "consumer_name", "'other-consumer'"), "cursor status enum"));
    cases.add(c("planner_apply_cursor", Map.of("status", "'HOLDING'", "consumer_name", "'other-consumer'"), "HOLDING needs holding_since"));
    cases.add(c("planner_apply_cursor", Map.of("hold_passes", "3", "consumer_name", "'other-consumer'"), "only HOLDING counts passes"));
    cases.add(c("planner_apply_cursor", Map.of("status", "'HALTED'", "consumer_name", "'other-consumer'"), "HALTED names its incident"));
    cases.add(c("planner_apply_cursor", Map.of("applied_sequence", "-1", "consumer_name", "'other-consumer'"), "applied >= base watermark"));
    cases.add(c("planner_shadow_receipt", Map.of("event_type", "'planner.day.changed'"), "receipt event type is a planner fact type"));
    cases.add(c("planner_parity_report", Map.of("verdict", "'GREEN'"), "report verdict enum"));
    cases.add(c("planner_parity_report", Map.of("compared_count", "0"), "never CLEAN over zero compared learners"));
    cases.add(c("planner_parity_report", Map.of("verdict", "'DRIFT'"), "DRIFT needs a drift"));
    cases.add(c("planner_parity_report", Map.of("drift_count", "2"), "CLEAN has no drift"));
    return cases;
  }

  private static Object[] c(String table, Map<String, String> overrides, String why) {
    return new Object[] {table, overrides, why};
  }

  @Test
  @SuppressWarnings("unchecked")
  void everyEnumShapeMigratedAtAndRejectionCheckBites() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      Fixtures.seedParents(jdbc);
      // every default fixture row is itself valid (so each refusal below is caused by its override alone)
      for (String table : PlannerSchema.TABLES) {
        if (!table.equals("planner_apply_cursor")) {
          assertThatCode(() -> Fixtures.insert(jdbc, table, table.equals("planner_shadow_receipt") ? Map.of("stream_position", "2") : Map.of()))
              .as("the %s fixture row is valid", table)
              .doesNotThrowAnyException();
        }
      }
      List<String> missed = new ArrayList<>();
      for (Object[] test : checkCases()) {
        String table = (String) test[0];
        Map<String, String> overrides = new LinkedHashMap<>((Map<String, String>) test[1]);
        if (table.equals("planner_shadow_receipt")) {
          overrides.putIfAbsent("stream_position", "3");
        }
        try {
          Fixtures.insert(jdbc, table, overrides);
          missed.add(test[2] + " (accepted)");
        } catch (RuntimeException refused) {
          String state = PlannerProvisioning.sqlState(refused);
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
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      for (String table : PlannerSchema.PROVENANCE_TABLES) {
        Map<String, String> baseline = new LinkedHashMap<>(Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "NULL"));
        Map<String, String> baselineOk = new LinkedHashMap<>(Map.of("origin", "'MIGRATION_BASELINE'", "migrated_at", "now()"));
        if (table.equals("planner_sealed_day")) {
          baseline.put("seal_origin", "'MIGRATION_BASELINE'");
          baselineOk.put("seal_origin", "'MIGRATION_BASELINE'");
        }
        if (table.equals("planner_post_seal_change")) {
          baseline.put("cause", "'rebaselined'");
          baselineOk.put("cause", "'rebaselined'");
        }
        assertThat(columns(jdbc, table)).as("%s carries origin + migrated_at", table).contains("origin", "migrated_at");
        assertRejected(jdbc, Fixtures.insertSql(table, baseline), CHECK_VIOLATION, table + ": a MIGRATION_BASELINE row without migrated_at");
        assertThatCode(() -> Fixtures.insert(jdbc, table, baselineOk)).as("%s: a MIGRATION_BASELINE row with migrated_at", table).doesNotThrowAnyException();
      }
      assertThat(PlannerSchema.PROVENANCE_TABLES).containsExactly("planner_program_day", "planner_task", "planner_sealed_day", "planner_post_seal_change");
    }
  }

  @Test
  void losslessLegacyValuesAreAcceptedIncludingDayNumber83() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      // C4 / T2: no 1..82 CHECK — a legacy day 83, a negative day number and an open phase are mirrored exactly
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("day_number", "83"))).as("day_number = 83").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("day_number", "-5", "phase", "''"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("phase", "'legacy'", "day_date_token", "'UNREPRESENTABLE'",
          "day_date", "NULL", "created_at", "'UNREPRESENTABLE'", "edited_at", "'UNREPRESENTABLE'", "note", "repeat('n', 65536)", "note_sha256",
          "repeat('a', 64)", "note_length", "65536"))).as("T22 tokens + a 64 KiB raw note").doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_program_day", Map.of("note", "NULL", "note_sha256", "repeat('a', 64)", "note_length",
          "12"))).as("a tail row keeps the digest without the raw text (T19)").doesNotThrowAnyException();
      // T22 tasks: open type / status, oversize topic key as digest only, off-range SMALLINTs, UNREPRESENTABLE timestamps
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_task", Map.of("type", "'legacy_type'", "status", "''", "topic_key", "NULL",
          "topic_key_oversize_sha256", "repeat('a', 64)", "topic_key_oversize_length", "300", "carry_count", "7", "target_questions", "-3",
          "sort_order", "-32768", "created_at", "'UNREPRESENTABLE'", "subject_key", "NULL"))).doesNotThrowAnyException();
      assertThatCode(() -> Fixtures.insert(jdbc, "planner_task", Map.of("topic_key", "NULL", "target_questions", "NULL", "title", "NULL")))
          .as("a NULL topic key, NULL target, digest-only title").doesNotThrowAnyException();
      assertThat(jdbc.sql("SELECT count(*)::int FROM planner.planner_program_day WHERE day_number = 83").query(Integer.class).single()).isEqualTo(1);
    }
  }

  // ---- the SECURITY DEFINER write paths ------------------------------------------------------------------------

  private static void completedCheckpoint(JdbcClient jdbc, String runKey, long plannerFactStream) {
    Fixtures.insert(jdbc, "planner_backfill_run", Map.of("run_key", "'" + runKey + "'"));
    Fixtures.insert(jdbc, "planner_backfill_checkpoint", Map.of("run_key", "'" + runKey + "'", "user_id", "'" + Fixtures.USER + "'::uuid",
        "status", "'completed'", "completed_at", "now()", "watermark",
        "'{\"plannerStream\":3,\"plannerFactStream\":" + plannerFactStream + "}'::jsonb"));
  }

  @Test
  void theShadowWritePathsOpenAdvanceHoldHaltAndRebaseALearnerStream() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String user = Fixtures.USER.toString();
      String c = Fixtures.CONSUMER;
      String open = "SELECT * FROM planner.planner_shadow_open_cursor(?, ?::uuid)";
      String applied =
          "SELECT planner.planner_shadow_record_applied(?, ?::uuid, ?, gen_random_uuid(), 'planner.task.state.changed', repeat('f', 64), now())";

      assertThat(state(jdbc, open, c, user)).as("no completed backfill for the learner").isEqualTo("PS001");
      completedCheckpoint(jdbc, "run-a", 5);
      Map<String, Object> cursor = jdbc.sql(open).params(c, user).query().singleRow();
      assertThat(cursor).containsEntry("status", "OPEN").containsEntry("base_watermark", 5L).containsEntry("applied_sequence", 5L);

      assertThat(state(jdbc, applied, c, user, 7L)).as("a gap is never receipted").isEqualTo("PS005");
      assertThat(jdbc.sql("SELECT planner.planner_shadow_record_hold(?, ?::uuid)").params(c, user).query(Integer.class).single()).isEqualTo(1);
      assertThat(jdbc.sql("SELECT planner.planner_shadow_record_hold(?, ?::uuid)").params(c, user).query(Integer.class).single()).isEqualTo(2);
      assertThat(jdbc.sql("SELECT status FROM planner.planner_apply_cursor").query(String.class).single()).isEqualTo("HOLDING");
      assertThat(state(jdbc, applied, c, user, 6L)).isEqualTo("OK");
      assertThat(jdbc.sql("SELECT status || ':' || applied_sequence || ':' || hold_passes FROM planner.planner_apply_cursor").query(String.class).single())
          .as("the gap closed: OPEN again, passes reset")
          .isEqualTo("OPEN:6:0");
      assertThat(state(jdbc, applied, c, user, 7L)).isEqualTo("OK");
      assertThat(state(jdbc, "SELECT * FROM planner.planner_shadow_claim_cursor(?, ?::uuid)", c, user)).isEqualTo("OK");

      jdbc.sql("SELECT planner.planner_shadow_record_incident(?, ?::uuid, 'SEQUENCE_GAP', 9, NULL, NULL, 'gap held too long', ARRAY['9'], NULL)")
          .params(c, user)
          .query()
          .singleRow();
      assertThat(jdbc.sql("SELECT status FROM planner.planner_apply_cursor").query(String.class).single()).isEqualTo("HALTED");
      assertThat(state(jdbc, applied, c, user, 8L)).as("a halted stream applies nothing").isEqualTo("PS004");
      assertThat(state(jdbc, "SELECT planner.planner_shadow_record_hold(?, ?::uuid)", c, user)).isEqualTo("PS004");

      completedCheckpoint(jdbc, "run-b", 6);
      assertThat(state(jdbc, open, c, user)).as("a rebase below the applied sequence").isEqualTo("PS002");
      completedCheckpoint(jdbc, "run-c", 9);
      assertThat(state(jdbc, "SELECT * FROM planner.planner_shadow_claim_cursor(?, ?::uuid)", c, user))
          .as("a cursor not based on the latest completed run must be re-opened")
          .isEqualTo("PS001");
      Map<String, Object> rebased = jdbc.sql(open).params(c, user).query().singleRow();
      assertThat(rebased).containsEntry("status", "OPEN").containsEntry("base_run_key", "run-c").containsEntry("applied_sequence", 9L)
          .containsEntry("rebase_count", 1);
      assertThat(rebased.get("halted_incident_id")).isNull();

      Fixtures.insert(jdbc, "planner_backfill_run", Map.of("run_key", "'run-d'"));
      Fixtures.insert(jdbc, "planner_backfill_checkpoint", Map.of("run_key", "'run-d'", "user_id", "'" + user + "'::uuid"));
      assertThat(state(jdbc, applied, c, user, 10L)).as("an in-progress backfill blocks the stream").isEqualTo("PS001");
      assertThat(state(jdbc, "SELECT planner.planner_shadow_claim_cursor(?, ?::uuid)", "unknown-consumer", user)).isEqualTo("PS003");
      assertThat(state(jdbc, open, "X", user)).as("invalid consumer name").isEqualTo("PS009");
      assertThat(jdbc.sql("SELECT count(*)::int FROM planner.planner_shadow_receipt").query(Integer.class).single()).isEqualTo(2);
    }
  }

  @Test
  void theParityReportWritePathNeverRecordsCleanOverZeroComparedLearners() {
    try (PlannerProvisioning p = PlannerProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = p.owner();
      String sql = "SELECT planner.planner_record_parity_report(?, ?, ?, ?, '{}'::jsonb, NULL)";
      assertThat(state(jdbc, sql, "CLEAN", 3, 1, 0)).isEqualTo("OK");
      assertThat(state(jdbc, sql, "NO_COMPARABLE_LEARNERS", 0, 4, 0)).isEqualTo("OK");
      assertThat(state(jdbc, sql, "CLEAN", 0, 4, 0)).isEqualTo(CHECK_VIOLATION);
      assertThat(state(jdbc, sql, "DRIFT", 3, 0, 0)).isEqualTo(CHECK_VIOLATION);
      assertThat(jdbc.sql("SELECT count(*)::int FROM planner.planner_parity_report").query(Integer.class).single()).isEqualTo(2);
    }
  }
}
