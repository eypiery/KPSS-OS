package dev.kpssos.platform.assessment.backfill;

import static dev.kpssos.platform.assessment.backfill.W9hPages.ATTRIBUTION;
import static dev.kpssos.platform.assessment.backfill.W9hPages.KNOWN_SUBJECT;
import static dev.kpssos.platform.assessment.backfill.W9hPages.KNOWN_SUBJECT_CURRICULUM;
import static dev.kpssos.platform.assessment.backfill.W9hPages.KNOWN_TOPIC;
import static dev.kpssos.platform.assessment.backfill.W9hPages.KNOWN_TOPIC_CURRICULUM;
import static dev.kpssos.platform.assessment.backfill.W9hPages.UNKNOWN_SUBJECT;
import static dev.kpssos.platform.assessment.backfill.W9hPages.UNKNOWN_TOPIC;
import static dev.kpssos.platform.assessment.backfill.W9hPages.baselineUser;
import static dev.kpssos.platform.assessment.backfill.W9hPages.eligibility;
import static dev.kpssos.platform.assessment.backfill.W9hPages.exam;
import static dev.kpssos.platform.assessment.backfill.W9hPages.mapping;
import static dev.kpssos.platform.assessment.backfill.W9hPages.user;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * W9-H {@code HistoricalBackfillIT} (WAVE9_EXECUTION_BRIEF §4 W9-H) on real PostgreSQL 17 with the committed migrations
 * (V021 = W9-A's {@code assessment} schema), writing ONLY through the import-only {@code kpss_assessment_backfill} role:
 *
 * <ul>
 *   <li>ids = legacy ids; {@code origin = MIGRATION_BASELINE}, {@code attempt_id} NULL, {@code migrated_at} set; KPSS v1
 *       attribution; verbatim nullable strings ({@code ""} ≠ NULL); microsecond timestamps; nets as recorded;
 *   <li>re-run at unchanged watermarks → 0 data writes; a kill after page 1 resumes from the checkpoint, no duplicates;
 *   <li>a completed run key re-run restarts from the first user: under the SAME key a later legacy deletion disappears,
 *       an all-deleted user ends empty and a newly established user is imported;
 *   <li>an ineligible user is skipped and counted; a legacy deletion at a higher watermark disappears; an all-deleted
 *       user ({@code exams: []}) ends with ZERO baseline rows, including rows imported at an earlier watermark;
 *   <li>an unknown subject / topic is {@code UNMAPPED}, a known one {@code MAPPED}; topics are imported;
 *   <li>a failure inside a user's transaction leaves that user's earlier rows and the checkpoint unchanged.
 * </ul>
 *
 * The HTTP route itself is exercised by {@code app.assessment.backfill} (stub server) and, against real exams-api, by
 * W9-X.
 */
class HistoricalBackfillIT {

  private static final Instant NOW = Instant.parse("2026-11-20T06:00:00.123456Z");

  private W9hBackfillDatabase db;
  private DataSource backfill;

  @BeforeEach
  void provision() {
    db = new W9hBackfillDatabase();
    backfill = db.backfillPool().dataSource();
  }

  @AfterEach
  void drop() {
    if (db != null) db.close();
  }

  private HistoricalBackfillService service(HistoricalBaselineSource source, Map<UUID, BackfillEligibility.Answer> refusals, LegacyCurriculumMapping mapping) {
    return new HistoricalBackfillService(
        source, eligibility(refusals), mapping, ATTRIBUTION, new JdbcHistoricalBackfillStore(backfill), Clock.fixed(NOW, ZoneOffset.UTC), 2);
  }

  private HistoricalBackfillService service(List<HistoricalBaselinePage.User> users) {
    return service(new W9hPages.ListSource(users), Map.of(), mapping());
  }

  private long baselineRows(UUID userId) {
    return db.count("SELECT count(*) FROM assessment.assessment_result WHERE user_id = ? AND origin = 'MIGRATION_BASELINE'", userId);
  }

  private long allDataRows() {
    return db.count(
        "SELECT (SELECT count(*) FROM assessment.assessment_result) + (SELECT count(*) FROM assessment.result_section)"
            + " + (SELECT count(*) FROM assessment.result_topic)");
  }

  private static List<HistoricalBaselinePage.User> dataset() {
    return List.of(
        baselineUser(user(1), 7, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "Yayınevi A", null), exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "", "")),
        baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", null, "Süre yetmedi.")),
        baselineUser(user(3), 9),
        baselineUser(user(4), 0, exam(user(4), W9hPages.exam(4, 1), "2026-04-01", "B", null)),
        baselineUser(user(5), 2, exam(user(5), W9hPages.exam(5, 1), "2026-03-01", "C", null)));
  }

  @Test
  void imports_legacy_ids_with_provenance_verbatim_values_and_microseconds() {
    BackfillSummary s = service(dataset()).run("w9h-first");
    assertThat(s.imported()).isEqualTo(5);
    assertThat(s.resultsWritten()).isEqualTo(5);

    UUID id = W9hPages.exam(1, 2);
    Map<String, Object> row =
        db.owner()
            .sql(
                "SELECT origin, attempt_id, user_id, preparation_id, exam_version_id, result_date::text AS d, name, publisher, legacy_type,"
                    + " duration_min, total_questions, note, scoring_policy_id, legacy_created_at, legacy_updated_at, source_watermark, migrated_at"
                    + " FROM assessment.assessment_result WHERE id = ?")
            .param(id)
            .query()
            .singleRow();
    assertThat(row.get("origin")).isEqualTo("MIGRATION_BASELINE");
    assertThat(row.get("attempt_id")).isNull();
    assertThat(row.get("scoring_policy_id")).isNull();
    assertThat(row.get("user_id")).isEqualTo(user(1));
    assertThat(row.get("preparation_id")).isEqualTo(ATTRIBUTION.preparationId(user(1)));
    assertThat(row.get("exam_version_id")).isEqualTo(W9hPages.EXAM_VERSION);
    assertThat(row.get("d")).isEqualTo("2026-06-21");
    assertThat(row.get("name")).isEqualTo("Genel Deneme 2026-06-21");
    assertThat(row.get("publisher")).isEqualTo("");
    assertThat(row.get("note")).isEqualTo("");
    assertThat(row.get("legacy_type")).isEqualTo("genel_deneme");
    assertThat(((Number) row.get("duration_min")).intValue()).isEqualTo(130);
    assertThat(((Number) row.get("total_questions")).intValue()).isEqualTo(120);
    assertThat(((Number) row.get("source_watermark")).longValue()).isEqualTo(7);
    assertThat(row.get("migrated_at")).isNotNull();

    String micros =
        db.owner()
            .sql(
                "SELECT to_char(legacy_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') || '|' ||"
                    + " to_char(legacy_updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"') FROM assessment.assessment_result WHERE id = ?")
            .param(id)
            .query(String.class)
            .single();
    assertThat(micros).isEqualTo("2026-06-21T08:00:00.250125Z|2026-06-21T09:30:00.987654Z");

    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ? AND publisher IS NULL AND note = 'Süre yetmedi.'", W9hPages.exam(2, 1))).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE origin <> 'MIGRATION_BASELINE' OR attempt_id IS NOT NULL OR migrated_at IS NULL")).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result")).isEqualTo(5);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id IN (?, ?, ?, ?, ?)",
        W9hPages.exam(1, 1), W9hPages.exam(1, 2), W9hPages.exam(2, 1), W9hPages.exam(4, 1), W9hPages.exam(5, 1))).isEqualTo(5);
  }

  @Test
  void sections_keep_the_legacy_subject_key_and_nets_as_recorded_with_mapped_and_unmapped_status_and_topics_are_imported() {
    service(dataset()).run("w9h-sections");
    UUID id = W9hPages.exam(1, 1);
    Map<String, Object> known =
        db.owner().sql("SELECT curriculum_subject_id, mapping_status, correct, wrong, blank, net FROM assessment.result_section WHERE result_id = ? AND section_key = ?")
            .param(id).param(KNOWN_SUBJECT).query().singleRow();
    assertThat(known.get("curriculum_subject_id")).isEqualTo(KNOWN_SUBJECT_CURRICULUM);
    assertThat(known.get("mapping_status")).isEqualTo("MAPPED");
    assertThat(((Number) known.get("correct")).intValue()).isEqualTo(20);
    assertThat(((Number) known.get("wrong")).intValue()).isEqualTo(6);
    assertThat(((Number) known.get("blank")).intValue()).isEqualTo(4);
    assertThat((BigDecimal) known.get("net")).isEqualByComparingTo("18.50");
    Map<String, Object> unknown =
        db.owner().sql("SELECT curriculum_subject_id, mapping_status, net::text AS net FROM assessment.result_section WHERE result_id = ? AND section_key = ?")
            .param(id).param(UNKNOWN_SUBJECT).query().singleRow();
    assertThat(unknown.get("curriculum_subject_id")).isNull();
    assertThat(unknown.get("mapping_status")).isEqualTo("UNMAPPED");
    assertThat(unknown.get("net")).isEqualTo("1.75");

    assertThat(db.count("SELECT count(*) FROM assessment.result_topic WHERE result_id = ? AND legacy_topic_id = ? AND curriculum_topic_id = ? AND mapping_status = 'MAPPED'"
        + " AND correct = 8 AND wrong = 1 AND blank = 1", id, KNOWN_TOPIC, KNOWN_TOPIC_CURRICULUM)).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.result_topic WHERE result_id = ? AND legacy_topic_id = ? AND curriculum_topic_id IS NULL AND mapping_status = 'UNMAPPED'"
        + " AND correct = 2 AND wrong = 0 AND blank = 3", id, UNKNOWN_TOPIC)).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.result_section")).isEqualTo(10);
    assertThat(db.count("SELECT count(*) FROM assessment.result_topic")).isEqualTo(10);
  }

  @Test
  void a_rerun_at_unchanged_watermarks_writes_nothing() {
    service(dataset()).run("w9h-a");
    long rows = allDataRows();
    String importedAt = db.owner().sql("SELECT string_agg(user_id::text || '@' || imported_at::text, ',' ORDER BY user_id) FROM assessment.backfill_user_watermark").query(String.class).single();
    String migratedAt = db.owner().sql("SELECT string_agg(id::text || '@' || migrated_at::text, ',' ORDER BY id) FROM assessment.assessment_result").query(String.class).single();

    BackfillSummary again =
        new HistoricalBackfillService(
                new W9hPages.ListSource(dataset()), eligibility(Map.of()), mapping(), ATTRIBUTION, new JdbcHistoricalBackfillStore(backfill),
                Clock.fixed(NOW.plusSeconds(3600), ZoneOffset.UTC), 2)
            .run("w9h-b");
    assertThat(again.wroteNoData()).isTrue();
    assertThat(again.unchanged()).isEqualTo(5);
    assertThat(allDataRows()).isEqualTo(rows);
    assertThat(db.owner().sql("SELECT string_agg(user_id::text || '@' || imported_at::text, ',' ORDER BY user_id) FROM assessment.backfill_user_watermark").query(String.class).single())
        .isEqualTo(importedAt);
    assertThat(db.owner().sql("SELECT string_agg(id::text || '@' || migrated_at::text, ',' ORDER BY id) FROM assessment.assessment_result").query(String.class).single())
        .isEqualTo(migratedAt);
  }

  @Test
  void a_kill_after_page_one_resumes_from_the_checkpoint_without_duplicates() {
    W9hPages.ListSource source = new W9hPages.ListSource(dataset());
    source.failOnFetch = 2;
    HistoricalBackfillService service = service(source, Map.of(), mapping());
    assertThatThrownBy(() -> service.run("w9h-kill")).hasMessageContaining("simulated source outage");
    assertThat(db.owner().sql("SELECT after_user_id FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-kill'").query(UUID.class).single()).isEqualTo(user(2));
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result")).isEqualTo(3);

    source.failOnFetch = -1;
    source.cursors.clear();
    BackfillSummary resumed = service.run("w9h-kill");
    assertThat(source.cursors.get(0)).isEqualTo(user(2));
    assertThat(resumed.usersSeen()).isEqualTo(3);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result")).isEqualTo(5);
    assertThat(db.count("SELECT count(*) FROM (SELECT id FROM assessment.assessment_result GROUP BY id HAVING count(*) > 1) d")).isZero();
    Map<String, Object> cp = db.owner().sql("SELECT after_user_id, pages, imported, skipped_ineligible FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-kill'").query().singleRow();
    assertThat(cp.get("after_user_id")).isNull(); // the resumed pass reached the end: the key is marked completed
    assertThat(((Number) cp.get("pages")).longValue()).isEqualTo(3);
    assertThat(((Number) cp.get("imported")).longValue()).isEqualTo(5);
    assertThat(((Number) cp.get("skipped_ineligible")).longValue()).isZero();
  }

  @Test
  void an_ineligible_user_is_skipped_and_counted_and_nothing_of_theirs_is_written() {
    BackfillSummary s =
        service(new W9hPages.ListSource(dataset()), Map.of(user(2), BackfillEligibility.Answer.INELIGIBLE, user(5), BackfillEligibility.Answer.NOT_ESTABLISHED), mapping())
            .run("w9h-elig");
    assertThat(s.skippedIneligible()).isEqualTo(1);
    assertThat(s.skippedNotEstablished()).isEqualTo(1);
    assertThat(baselineRows(user(2))).isZero();
    assertThat(baselineRows(user(5))).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.backfill_user_watermark WHERE user_id IN (?, ?)", user(2), user(5))).isZero();
    assertThat(db.count("SELECT skipped_ineligible FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-elig'")).isEqualTo(2);
  }

  @Test
  void a_legacy_deletion_at_a_higher_watermark_disappears() {
    service(List.of(baselineUser(user(1), 5, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "A", null), exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null))))
        .run("w9h-del-1");
    assertThat(baselineRows(user(1))).isEqualTo(2);

    BackfillSummary s = service(List.of(baselineUser(user(1), 6, exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null)))).run("w9h-del-2");
    assertThat(s.resultsDeleted()).isEqualTo(2);
    assertThat(s.resultsWritten()).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ?", W9hPages.exam(1, 1))).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.result_section WHERE result_id = ?", W9hPages.exam(1, 1))).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.result_topic WHERE result_id = ?", W9hPages.exam(1, 1))).isZero();
    assertThat(baselineRows(user(1))).isEqualTo(1);
    assertThat(db.count("SELECT source_watermark FROM assessment.backfill_user_watermark WHERE user_id = ?", user(1))).isEqualTo(6);
  }

  @Test
  void a_rerun_of_the_same_completed_run_key_picks_up_legacy_deletions_and_a_newly_established_user() {
    service(
            new W9hPages.ListSource(
                List.of(
                    baselineUser(user(1), 5, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "A", null), exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null)),
                    baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", "B", null)),
                    baselineUser(user(3), 4, exam(user(3), W9hPages.exam(3, 1), "2026-04-01", null, null)))),
            Map.of(user(2), BackfillEligibility.Answer.NOT_ESTABLISHED),
            mapping())
        .run("w9h-same");
    assertThat(baselineRows(user(1))).isEqualTo(2);
    assertThat(baselineRows(user(2))).isZero();
    assertThat(baselineRows(user(3))).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-same' AND after_user_id IS NULL")).isEqualTo(1);

    // legacy: exam (1,1) deleted (5 -> 6), all of user 3's exams deleted (4 -> 7), user 2 now established; SAME run key
    List<HistoricalBaselinePage.User> changed =
        List.of(
            baselineUser(user(1), 6, exam(user(1), W9hPages.exam(1, 2), "2026-06-21", "A", null)),
            baselineUser(user(2), 3, exam(user(2), W9hPages.exam(2, 1), "2026-05-10", "B", null)),
            baselineUser(user(3), 7));
    BackfillSummary s = service(changed).run("w9h-same");
    assertThat(s.usersSeen()).isEqualTo(3);
    assertThat(s.imported()).isEqualTo(3);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ?", W9hPages.exam(1, 1))).isZero();
    assertThat(baselineRows(user(1))).isEqualTo(1);
    assertThat(baselineRows(user(2))).isEqualTo(1);
    assertThat(baselineRows(user(3))).isZero();

    // a third run of the same key at unchanged watermarks writes no data
    long rows = allDataRows();
    BackfillSummary again = service(changed).run("w9h-same");
    assertThat(again.wroteNoData()).isTrue();
    assertThat(again.unchanged()).isEqualTo(3);
    assertThat(allDataRows()).isEqualTo(rows);
  }

  @Test
  void a_user_whose_exams_were_all_deleted_ends_with_zero_baseline_rows() {
    service(List.of(baselineUser(user(3), 4, exam(user(3), W9hPages.exam(3, 1), "2026-04-01", null, null), exam(user(3), W9hPages.exam(3, 2), "2026-04-15", null, null))))
        .run("w9h-all-1");
    assertThat(baselineRows(user(3))).isEqualTo(2);

    BackfillSummary s = service(List.of(baselineUser(user(3), 6))).run("w9h-all-2");
    assertThat(s.imported()).isEqualTo(1);
    assertThat(baselineRows(user(3))).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.result_section")).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.result_topic")).isZero();
    assertThat(db.count("SELECT source_watermark FROM assessment.backfill_user_watermark WHERE user_id = ?", user(3))).isEqualTo(6);
  }

  @Test
  void a_failure_inside_a_users_transaction_leaves_their_earlier_rows_and_the_checkpoint_unchanged() {
    service(List.of(baselineUser(user(1), 1, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "A", null)))).run("w9h-tx");
    LegacyCurriculumMapping failing =
        new LegacyCurriculumMapping() {
          @Override
          public Optional<UUID> curriculumSubjectId(String legacySubjectId) {
            if (UNKNOWN_SUBJECT.equals(legacySubjectId)) throw new IllegalStateException("curriculum lookup failed mid-user");
            return mapping().curriculumSubjectId(legacySubjectId);
          }

          @Override
          public Optional<UUID> curriculumTopicId(String legacyTopicId) {
            return mapping().curriculumTopicId(legacyTopicId);
          }
        };
    HistoricalBackfillService broken =
        service(new W9hPages.ListSource(List.of(baselineUser(user(1), 2, exam(user(1), W9hPages.exam(1, 9), "2026-07-01", "A", null)))), Map.of(), failing);
    assertThatThrownBy(() -> broken.run("w9h-tx-2")).hasMessageContaining("curriculum lookup failed mid-user");
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ?", W9hPages.exam(1, 1))).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.result_section WHERE result_id = ?", W9hPages.exam(1, 1))).isEqualTo(2);
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ?", W9hPages.exam(1, 9))).isZero();
    assertThat(db.count("SELECT source_watermark FROM assessment.backfill_user_watermark WHERE user_id = ?", user(1))).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-tx-2'")).isZero();
    assertThat(db.count("SELECT imported FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-tx'")).isEqualTo(1);
  }

  @Test
  void a_source_watermark_that_moves_backwards_is_refused_and_nothing_changes() {
    service(List.of(baselineUser(user(1), 5, exam(user(1), W9hPages.exam(1, 1), "2026-06-07", "A", null)))).run("w9h-back-1");
    assertThatThrownBy(() -> service(List.of(baselineUser(user(1), 4))).run("w9h-back-2")).hasMessageContaining("backwards");
    assertThat(baselineRows(user(1))).isEqualTo(1);
  }

  @Test
  void the_set_replace_never_touches_a_spring_attempt_result_of_the_same_user() {
    UUID attempt = UUID.fromString("a7000000-0000-4000-8000-000000000001");
    UUID result = UUID.fromString("a8000000-0000-4000-8000-000000000001");
    UUID policy = UUID.fromString("a9000000-0000-4000-8000-000000000001");
    db.owner()
        .sql(
            "INSERT INTO assessment.attempt (id, user_id, preparation_id, exam_version_id, scoring_policy_id, scoring_policy_hash, status, question_count,"
                + " started_at, submitted_at) VALUES (?, ?, ?, ?, ?, repeat('a', 64), 'SUBMITTED', 1, now(), now())")
        .param(attempt).param(user(3)).param(ATTRIBUTION.preparationId(user(3))).param(W9hPages.EXAM_VERSION).param(policy)
        .update();
    // V021 closes a SPRING_ATTEMPT result's section set after the inserting transaction commits (xmin check),
    // so the test fixture inserts the result row and its section in a single statement/transaction.
    db.owner()
        .sql(
            "WITH ins AS ("
                + " INSERT INTO assessment.assessment_result (id, origin, attempt_id, user_id, preparation_id, exam_version_id, result_date, name, total_questions,"
                + " scoring_policy_id) VALUES (?, 'SPRING_ATTEMPT', ?, ?, ?, ?, CURRENT_DATE, 'attempt', 1, ?) RETURNING id)"
                + " INSERT INTO assessment.result_section (result_id, section_key, mapping_status, correct, wrong, blank, net)"
                + " SELECT id, 'TARIH', 'NOT_APPLICABLE', 1, 0, 0, 1.00 FROM ins")
        .param(result).param(attempt).param(user(3)).param(ATTRIBUTION.preparationId(user(3))).param(W9hPages.EXAM_VERSION).param(policy)
        .update();

    service(List.of(baselineUser(user(3), 1, exam(user(3), W9hPages.exam(3, 1), "2026-04-01", null, null)))).run("w9h-attempt-1");
    service(List.of(baselineUser(user(3), 2))).run("w9h-attempt-2");

    assertThat(baselineRows(user(3))).isZero();
    assertThat(db.count("SELECT count(*) FROM assessment.assessment_result WHERE id = ? AND origin = 'SPRING_ATTEMPT'", result)).isEqualTo(1);
    assertThat(db.count("SELECT count(*) FROM assessment.result_section WHERE result_id = ?", result)).isEqualTo(1);
  }

  @Test
  void timestamps_round_trip_at_microsecond_precision() {
    service(dataset()).run("w9h-ts");
    OffsetDateTime created =
        db.owner().sql("SELECT legacy_created_at FROM assessment.assessment_result WHERE id = ?").param(W9hPages.exam(4, 1)).query(OffsetDateTime.class).single();
    assertThat(created.toInstant()).isEqualTo(Instant.parse("2026-04-01T08:00:00.250125Z"));
  }
}
