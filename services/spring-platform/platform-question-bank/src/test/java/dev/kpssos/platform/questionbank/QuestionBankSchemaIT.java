package dev.kpssos.platform.questionbank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.testsupport.MigrationInventory;
import dev.kpssos.platform.questionbank.QuestionBankProvisioning.Fixtures;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Question Bank schema shape (V017) and its database-level invariants
 * (MIGRATION_ROADMAP §M15.3, Wave 5 W5-K). Everything here is driven as the schema OWNER, so it
 * proves the DATABASE enforces the invariant (four-eyes, provenance, T7, T9, append-only), not merely
 * the runtime role's missing grants.
 */
class QuestionBankSchemaIT {

  /** The closed V017 column set, table by table, in declaration order. */
  private static final Map<String, List<String>> COLUMNS = columns();

  private static Map<String, List<String>> columns() {
    Map<String, List<String>> m = new LinkedHashMap<>();
    m.put(
        "question",
        List.of("id", "subject", "status", "origin", "created_by", "unit_owner_id", "domain_owner_id", "created_at", "updated_at"));
    m.put("question_draft_revision", List.of("question_id", "revision", "body", "created_by", "created_at"));
    m.put(
        "question_review",
        List.of("id", "question_id", "revision", "revision_author_id", "reviewer_id", "outcome", "note", "created_at"));
    m.put(
        "question_version",
        List.of(
            "id", "question_id", "publish_sequence", "previous_publish_sequence", "origin", "source_revision", "stem", "options", "difficulty", "concept_ids",
            "rationale_release_policy", "released_rationale", "content_hash", "published_at", "published_by"));
    m.put("question_version_secret", List.of("question_version_id", "answer_key", "rubric", "unreleased_rationale", "created_at"));
    m.put("question_exam_mapping", List.of("question_version_id", "exam_version_id", "curriculum_subject_id", "created_at"));
    m.put("question_bank_role_grant", List.of("user_id", "role", "action", "recorded_at", "recorded_by", "reason"));
    m.put(
        "legacy_item_map",
        List.of(
            "legacy_source", "legacy_item_id", "source_revision", "disposition", "question_id", "question_version_id", "reason",
            "recorded_at"));
    m.put(
        "platform_outbox",
        List.of(
            "event_id", "event_type", "contract_version", "aggregate_type", "aggregate_id", "envelope", "created_at", "processed_at",
            "attempt_count", "last_error"));
    return m;
  }

  // ---- ownership -----------------------------------------------------------------------------

  @Test
  void freshMigrationCreatesTheQuestionBankSchemaWithExactlyItsOwnTablesAndColumns() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());

      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'question_bank'").query(Integer.class).single())
          .isEqualTo(1);
      List<String> tables =
          jdbc.sql("SELECT table_name FROM information_schema.tables WHERE table_schema = 'question_bank' ORDER BY table_name").query(String.class).list();
      assertThat(tables).containsExactlyInAnyOrderElementsOf(QuestionBankSchema.TABLES);
      assertThat(COLUMNS.keySet()).containsExactlyElementsOf(QuestionBankSchema.TABLES);

      for (Map.Entry<String, List<String>> table : COLUMNS.entrySet()) {
        assertThat(
                jdbc.sql(
                        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'question_bank' AND table_name = ?"
                            + " ORDER BY ordinal_position")
                    .param(table.getKey())
                    .query(String.class)
                    .list())
            .as("columns of %s", table.getKey())
            .containsExactlyElementsOf(table.getValue());
      }
      assertThat(
              jdbc.sql(
                      "SELECT data_type || ':' || udt_name FROM information_schema.columns WHERE table_schema = 'question_bank'"
                          + " AND table_name = 'question_version' AND column_name = 'concept_ids'")
                  .query(String.class)
                  .single())
          .as("concept ids are a plain uuid[] — ID-only references")
          .isEqualTo("ARRAY:_uuid");

      // verified against the REAL committed migration set, never a hardcoded count or list
      List<String> expected = MigrationInventory.versionNumbers().stream().map(v -> String.format("%03d", v)).toList();
      assertThat(
              jdbc.sql("SELECT version FROM flyway_schema_history WHERE version IS NOT NULL AND success ORDER BY installed_rank")
                  .query(String.class)
                  .list())
          .containsExactlyElementsOf(expected);
      assertThat(expected).contains("001", "016", "017");
    }
  }

  @Test
  void noBusinessColumnInventsAValueThroughADefault() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<String> defaulted =
          jdbc.sql(
                  "SELECT table_name || '.' || column_name FROM information_schema.columns WHERE table_schema = 'question_bank'"
                      + " AND column_default IS NOT NULL ORDER BY 1")
              .query(String.class)
              .list();
      assertThat(defaulted)
          .as("only the shared outbox shape carries defaults")
          .containsExactlyInAnyOrder("platform_outbox.attempt_count", "platform_outbox.created_at");
      assertThatThrownBy(
              () ->
                  jdbc.sql("INSERT INTO question_bank.question (subject, status, origin, created_at, updated_at) VALUES ('tarih', 'draft', 'MIGRATION_BASELINE', now(), now())")
                      .update())
          .as("no generated id: the application mints every id")
          .hasStackTraceContaining("null value in column \"id\"");
    }
  }

  @Test
  void noForeignKeyCrossesTheSchemaBoundaryInEitherDirection() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String fkBetweenSchemas =
          "SELECT count(*)::bigint FROM pg_constraint c"
              + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
              + " JOIN pg_class r ON r.oid = c.confrelid JOIN pg_namespace rn ON rn.oid = r.relnamespace"
              + " WHERE c.contype = 'f' AND ";

      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname = 'question_bank' AND rn.nspname <> 'question_bank'").query(Long.class).single())
          .as("no FK from the Question Bank into any other schema (concept / exam / curriculum ids are plain UUIDs)")
          .isZero();
      assertThat(jdbc.sql(fkBetweenSchemas + "tn.nspname <> 'question_bank' AND rn.nspname = 'question_bank'").query(Long.class).single())
          .as("no FK from any other schema into the Question Bank")
          .isZero();
      List<String> internal =
          jdbc.sql(
                  "SELECT t.relname || '->' || r.relname FROM pg_constraint c"
                      + " JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace tn ON tn.oid = t.relnamespace"
                      + " JOIN pg_class r ON r.oid = c.confrelid"
                      + " WHERE c.contype = 'f' AND tn.nspname = 'question_bank' ORDER BY 1")
              .query(String.class)
              .list();
      assertThat(internal)
          .containsExactlyInAnyOrder(
              "question_draft_revision->question",
              "question_review->question_draft_revision",
              "question_version->question",
              "question_version->question_draft_revision",
              "question_version->question_version",
              "question_version_secret->question_version",
              "question_exam_mapping->question_version",
              "legacy_item_map->question_version");
    }
  }

  // ---- append-only enforcement ----------------------------------------------------------------------

  @Test
  void theAppendOnlyTriggerExistsOnExactlyTheVersionHistoryAndEvidenceTables() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      List<String> guarded =
          jdbc.sql(
                  "SELECT DISTINCT c.relname FROM pg_trigger tg JOIN pg_class c ON c.oid = tg.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace"
                      + " JOIN pg_proc f ON f.oid = tg.tgfoid"
                      + " WHERE n.nspname = 'question_bank' AND f.proname = 'reject_mutation' AND NOT tg.tgisinternal")
              .query(String.class)
              .list();
      assertThat(guarded).containsExactlyInAnyOrderElementsOf(QuestionBankSchema.APPEND_ONLY_TABLES);
      assertThat(QuestionBankSchema.APPEND_ONLY_TABLES).doesNotContain("question", "platform_outbox");
    }
  }

  @Test
  void everyAppendOnlyTableRejectsUpdateDeleteAndTruncateEvenForTheOwner() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.appendOnlyRows(jdbc);

      for (String table : QuestionBankSchema.APPEND_ONLY_TABLES) {
        assertThat(jdbc.sql("SELECT count(*)::int FROM question_bank." + table).query(Integer.class).single()).as("%s seeded", table).isEqualTo(1);
        String firstColumn = COLUMNS.get(table).get(0);
        assertThatThrownBy(() -> jdbc.sql("UPDATE question_bank." + table + " SET " + firstColumn + " = " + firstColumn).update())
            .as("UPDATE on %s", table)
            .hasStackTraceContaining("is append-only");
        assertThatThrownBy(() -> jdbc.sql("DELETE FROM question_bank." + table).update()).as("DELETE on %s", table).hasStackTraceContaining("is append-only");
        assertThatThrownBy(() -> jdbc.sql("TRUNCATE question_bank." + table + " CASCADE").update())
            .as("TRUNCATE on %s", table)
            .hasStackTraceContaining("is append-only");
        assertThat(jdbc.sql("SELECT count(*)::int FROM question_bank." + table).query(Integer.class).single()).as("%s unchanged", table).isEqualTo(1);
      }
    }
  }

  @Test
  void theQuestionHeaderStaysUpdatableForTheOwnerBecauseOnlyHistoryIsFrozen() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      assertThat(
              jdbc.sql("UPDATE question_bank.question SET status = 'review', updated_at = now() WHERE id = ?::uuid AND status = 'draft'")
                  .param(Fixtures.QUESTION.toString())
                  .update())
          .isEqualTo(1);
      assertThatThrownBy(() -> jdbc.sql("UPDATE question_bank.question SET status = 'retired'").update()).hasStackTraceContaining("chk_question_status");
      assertThatThrownBy(() -> jdbc.sql("UPDATE question_bank.question SET updated_at = created_at - interval '1 day'").update())
          .hasStackTraceContaining("chk_question_clock");
    }
  }

  // ---- authoring invariants ----------------------------------------------------------------------------

  @Test
  void anAuthoredQuestionNamesItsAuthorAndUsesTheClosedVocabularies() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String insert =
          "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id, created_at, updated_at)"
              + " VALUES (gen_random_uuid(), ?, ?, ?, ?::uuid, ?::uuid, ?::uuid, now(), now())";
      String author = Fixtures.AUTHOR.toString();
      String unit = Fixtures.UNIT_OWNER.toString();
      String domain = Fixtures.DOMAIN_OWNER.toString();
      assertThatThrownBy(() -> jdbc.sql(insert).params("tarih", "draft", "AUTHORED", null, unit, domain).update()).hasStackTraceContaining("chk_question_author");
      assertThatThrownBy(() -> jdbc.sql(insert).params("fizik", "draft", "AUTHORED", author, unit, domain).update()).hasStackTraceContaining("chk_question_subject");
      assertThatThrownBy(() -> jdbc.sql(insert).params("tarih", "draft", "LEGACY", author, unit, domain).update()).hasStackTraceContaining("chk_question_origin");
      for (String status : List.of("draft", "review", "approved", "published", "rejected", "deprecated", "archived")) {
        jdbc.sql(insert).params("tarih", status, "AUTHORED", author, unit, domain).update();
      }
      jdbc.sql(insert).params("matematik", "published", "MIGRATION_BASELINE", null, null, null).update();
    }
  }

  @Test
  void anAuthoredQuestionNamesBothOwnersAndOwnersComeInPairs() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String insert =
          "INSERT INTO question_bank.question (id, subject, status, origin, created_by, unit_owner_id, domain_owner_id, created_at, updated_at)"
              + " VALUES (gen_random_uuid(), 'tarih', 'draft', ?, ?::uuid, ?::uuid, ?::uuid, now(), now())";
      String author = Fixtures.AUTHOR.toString();
      String unit = Fixtures.UNIT_OWNER.toString();
      String domain = Fixtures.DOMAIN_OWNER.toString();
      assertThatThrownBy(() -> jdbc.sql(insert).params("AUTHORED", author, null, null).update())
          .as("an authored question names its owners (plan §2.4)")
          .hasStackTraceContaining("chk_question_owners");
      assertThatThrownBy(() -> jdbc.sql(insert).params("AUTHORED", author, unit, null).update()).hasStackTraceContaining("chk_question_owners");
      assertThatThrownBy(() -> jdbc.sql(insert).params("AUTHORED", author, null, domain).update()).hasStackTraceContaining("chk_question_owners");
      assertThatThrownBy(() -> jdbc.sql(insert).params("MIGRATION_BASELINE", null, unit, null).update())
          .as("owners come in pairs, baseline included")
          .hasStackTraceContaining("chk_question_owners");
      jdbc.sql(insert).params("AUTHORED", author, unit, domain).update();
      jdbc.sql(insert).params("MIGRATION_BASELINE", null, null, null).update();
      jdbc.sql(insert).params("MIGRATION_BASELINE", null, unit, domain).update();
    }
  }

  @Test
  void fourEyesIsADatabaseFactAReviewerCanNeverReviewTheirOwnRevision() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.question(jdbc, Fixtures.QUESTION, "review", "AUTHORED", Fixtures.AUTHOR);
      Fixtures.draft(jdbc, Fixtures.QUESTION, 1, Fixtures.AUTHOR);

      assertThatThrownBy(() -> Fixtures.review(jdbc, Fixtures.QUESTION, 1, Fixtures.AUTHOR, Fixtures.AUTHOR, "approve"))
          .as("reviewer = the revision's author")
          .hasStackTraceContaining("chk_question_review_four_eyes");
      assertThatThrownBy(() -> Fixtures.review(jdbc, Fixtures.QUESTION, 1, Fixtures.REVIEWER, Fixtures.AUTHOR, "approve"))
          .as("the author reviewing their own revision while claiming someone else wrote it")
          .hasStackTraceContaining("fk_question_review_revision");
      assertThatThrownBy(() -> Fixtures.review(jdbc, Fixtures.QUESTION, 2, Fixtures.AUTHOR, Fixtures.REVIEWER, "approve"))
          .as("an unknown revision")
          .hasStackTraceContaining("fk_question_review_revision");
      assertThatThrownBy(() -> Fixtures.review(jdbc, Fixtures.QUESTION, 1, Fixtures.AUTHOR, Fixtures.REVIEWER, "accept"))
          .hasStackTraceContaining("chk_question_review_outcome");
      for (String outcome : List.of("approve", "rework", "reject")) {
        Fixtures.review(jdbc, Fixtures.QUESTION, 1, Fixtures.AUTHOR, Fixtures.REVIEWER, outcome);
      }

      assertThatThrownBy(() -> Fixtures.draft(jdbc, Fixtures.QUESTION, 1, Fixtures.REVIEWER)).as("one row per revision").isInstanceOf(RuntimeException.class);
      assertThatThrownBy(() -> Fixtures.draft(jdbc, Fixtures.QUESTION, 0, Fixtures.AUTHOR)).hasStackTraceContaining("chk_question_draft_revision_revision");
      assertThatThrownBy(
              () ->
                  jdbc.sql(
                          "INSERT INTO question_bank.question_draft_revision (question_id, revision, body, created_by, created_at)"
                              + " VALUES (?::uuid, 9, '[]'::jsonb, ?::uuid, now())")
                      .params(Fixtures.QUESTION.toString(), Fixtures.AUTHOR.toString())
                      .update())
          .hasStackTraceContaining("chk_question_draft_revision_body");
    }
  }

  // ---- publication invariants -----------------------------------------------------------------------------

  private static final String VERSION_INSERT =
      "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, origin, source_revision, stem, options,"
          + " difficulty, concept_ids, rationale_release_policy, released_rationale, content_hash, published_at, published_by)"
          + " VALUES (gen_random_uuid(), ?::uuid, ?, ?, ?, 'stem', ?::jsonb, ?, ?::uuid[], ?, ?, ?, now(), ?::uuid)";

  @Test
  void versionProvenanceSequenceAndHashAreEnforcedByTheDatabase() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      Fixtures.question(jdbc, Fixtures.BASELINE_QUESTION, "published", "MIGRATION_BASELINE", null);
      String q = Fixtures.QUESTION.toString();
      String b = Fixtures.BASELINE_QUESTION.toString();
      String opts = Fixtures.options(UUID.randomUUID(), 5);
      String concepts = "{" + Fixtures.CONCEPT + "}";
      String publisher = Fixtures.REVIEWER.toString();
      String hash = Fixtures.HASH;

      Fixtures.authoredVersion(jdbc, Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, concepts, "NEVER", null, hash, publisher).update())
          .as("one version per (question, sequence) — the gapless publish guard")
          .hasStackTraceContaining("uq_question_version_sequence");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", null, opts, null, concepts, "NEVER", null, hash, publisher).update())
          .as("an authored version names its source revision")
          .hasStackTraceContaining("chk_question_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, null, concepts, "NEVER", null, hash, null).update())
          .as("an authored version names its publisher")
          .hasStackTraceContaining("chk_question_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 7, opts, null, concepts, "NEVER", null, hash, publisher).update())
          .as("the source revision must exist for THIS question")
          .hasStackTraceContaining("fk_question_version_source_revision");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(b, 2, "MIGRATION_BASELINE", null, opts, null, "{}", "NEVER", null, hash, null).update())
          .as("a baseline is always sequence 1")
          .hasStackTraceContaining("chk_question_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(b, 1, "MIGRATION_BASELINE", null, opts, null, "{}", "NEVER", null, hash, publisher).update())
          .as("a baseline has no publisher")
          .hasStackTraceContaining("chk_question_version_provenance");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, null, concepts, "NEVER", null, "ABC", publisher).update())
          .hasStackTraceContaining("chk_question_version_content_hash");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 0, "AUTHORED", 1, opts, null, concepts, "NEVER", null, hash, publisher).update())
          .hasStackTraceContaining("chk_question_version_publish_sequence");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, "expert", concepts, "NEVER", null, hash, publisher).update())
          .hasStackTraceContaining("chk_question_version_difficulty");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, "[{\"id\":\"x\"}]", null, concepts, "NEVER", null, hash, publisher).update())
          .as("at least two options")
          .hasStackTraceContaining("chk_question_version_options");
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, "{}", null, concepts, "NEVER", null, hash, publisher).update())
          .hasStackTraceContaining("chk_question_version_options");

      Fixtures.baselineVersion(jdbc, Fixtures.BASELINE_VERSION, Fixtures.BASELINE_QUESTION);
      jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, "zor", concepts, "NEVER", null, hash, publisher).update();
    }
  }

  @Test
  void aVersionInheritsItsQuestionsOriginSoBaselineExemptionsCannotBeClaimedByAnAuthoredQuestion() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      Fixtures.question(jdbc, Fixtures.BASELINE_QUESTION, "published", "MIGRATION_BASELINE", null);
      Fixtures.draft(jdbc, Fixtures.BASELINE_QUESTION, 1, Fixtures.AUTHOR);
      String opts = Fixtures.options(UUID.randomUUID(), 4);
      String concepts = "{" + Fixtures.CONCEPT + "}";
      assertThatThrownBy(
              () ->
                  jdbc.sql(VERSION_INSERT)
                      .params(Fixtures.QUESTION.toString(), 1, "MIGRATION_BASELINE", null, opts, null, "{}", "NEVER", null, Fixtures.HASH, null)
                      .update())
          .as("an AUTHORED question cannot receive a baseline version (no revision, no publisher, no concepts)")
          .hasStackTraceContaining("fk_question_version_question");
      assertThatThrownBy(
              () ->
                  jdbc.sql(VERSION_INSERT)
                      .params(
                          Fixtures.BASELINE_QUESTION.toString(), 1, "AUTHORED", 1, opts, null, concepts, "NEVER", null, Fixtures.HASH,
                          Fixtures.REVIEWER.toString())
                      .update())
          .as("a baseline question cannot receive an authored version, even with a draft revision to point at")
          .hasStackTraceContaining("fk_question_version_question");
      Fixtures.baselineVersion(jdbc, Fixtures.BASELINE_VERSION, Fixtures.BASELINE_QUESTION);
      Fixtures.authoredVersion(jdbc, Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      assertThatThrownBy(
              () -> jdbc.sql("UPDATE question_bank.question SET origin = 'MIGRATION_BASELINE' WHERE id = ?::uuid").param(Fixtures.QUESTION.toString()).update())
          .as("once a version exists, its question's origin is pinned even for the owner")
          .hasStackTraceContaining("fk_question_version_question");
    }
  }

  @Test
  void publishSequencesAreGaplessByTheDatabase() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      String q = Fixtures.QUESTION.toString();
      String opts = Fixtures.options(UUID.randomUUID(), 4);
      String concepts = "{" + Fixtures.CONCEPT + "}";
      String publisher = Fixtures.REVIEWER.toString();
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, null, concepts, "NEVER", null, Fixtures.HASH, publisher).update())
          .as("sequence 2 without sequence 1")
          .hasStackTraceContaining("fk_question_version_previous_sequence");
      Fixtures.authoredVersion(jdbc, Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 3, "AUTHORED", 1, opts, null, concepts, "NEVER", null, Fixtures.HASH, publisher).update())
          .as("sequence 3 skipping sequence 2")
          .hasStackTraceContaining("fk_question_version_previous_sequence");
      jdbc.sql(VERSION_INSERT).params(q, 2, "AUTHORED", 1, opts, null, concepts, "NEVER", null, Fixtures.HASH, publisher).update();
      jdbc.sql(VERSION_INSERT).params(q, 3, "AUTHORED", 1, opts, null, concepts, "NEVER", null, Fixtures.HASH, publisher).update();
      assertThat(
              jdbc.sql(
                      "SELECT string_agg(publish_sequence || ':' || COALESCE(previous_publish_sequence::text, '-'), ',' ORDER BY publish_sequence)"
                          + " FROM question_bank.question_version WHERE question_id = ?::uuid")
                  .param(q)
                  .query(String.class)
                  .single())
          .isEqualTo("1:-,2:1,3:2");
      assertThatThrownBy(
              () ->
                  jdbc.sql(
                          "INSERT INTO question_bank.question_version (id, question_id, publish_sequence, previous_publish_sequence, origin,"
                              + " source_revision, stem, options, concept_ids, rationale_release_policy, content_hash, published_at, published_by)"
                              + " VALUES (gen_random_uuid(), ?::uuid, 4, 1, 'AUTHORED', 1, 's', ?::jsonb, ?::uuid[], 'NEVER', ?, now(), ?::uuid)")
                      .params(q, opts, concepts, Fixtures.HASH, publisher)
                      .update())
          .as("the predecessor link is generated, never supplied")
          .hasStackTraceContaining("previous_publish_sequence");
    }
  }

  @Test
  void optionsAreExactlyIdAndTextObjectsSoNoCorrectnessMarkerCanBeStored() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      String q = Fixtures.QUESTION.toString();
      String concepts = "{" + Fixtures.CONCEPT + "}";
      String publisher = Fixtures.REVIEWER.toString();
      String a = UUID.randomUUID().toString();
      String b = UUID.randomUUID().toString();
      String first = "{\"id\":\"" + a + "\",\"text\":\"A\"}";
      List<String> refused =
          List.of(
              "[{\"id\":\"" + a + "\",\"text\":\"A\",\"correct\":true},{\"id\":\"" + b + "\",\"text\":\"B\"}]",
              "[" + first + ",{\"id\":\"" + b + "\"}]",
              "[" + first + ",{}]",
              "[" + first + ",\"B\"]",
              "[" + first + ",{\"id\":\"" + b + "\",\"text\":\"\"}]",
              "[" + first + ",{\"id\":\"" + b + "\",\"text\":7}]",
              "[" + first + ",{\"id\":\"not-a-uuid\",\"text\":\"B\"}]",
              "[" + first + ",{\"id\":\"" + b.toUpperCase(java.util.Locale.ROOT) + "\",\"text\":\"B\"}]",
              "[" + first + ",{\"id\":\"" + a + "\",\"text\":\"B\"}]",
              "[" + first + "]",
              Fixtures.options(UUID.randomUUID(), 12),
              "{}",
              "\"A\"");
      for (String options : refused) {
        assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, options, null, concepts, "NEVER", null, Fixtures.HASH, publisher).update())
            .as("options %s", options)
            .hasStackTraceContaining("chk_question_version_options");
      }
      jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, Fixtures.options(UUID.randomUUID(), 11), null, concepts, "NEVER", null, Fixtures.HASH, publisher).update();
      jdbc.sql(VERSION_INSERT)
          .params(
              q, 2, "AUTHORED", 1, "[{\"text\":\"A\",\"id\":\"" + a + "\"},{\"id\":\"" + b + "\",\"text\":\"B\"}]", null, concepts, "NEVER", null,
              Fixtures.HASH, publisher)
          .update();
    }
  }

  @Test
  void conceptIdsMayBeEmptyOnlyForTheMigrationBaselineT9() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      String q = Fixtures.QUESTION.toString();
      String opts = Fixtures.options(UUID.randomUUID(), 5);
      String publisher = Fixtures.REVIEWER.toString();

      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, "{}", "NEVER", null, Fixtures.HASH, publisher).update())
          .as("an authored version needs at least one concept")
          .hasStackTraceContaining("chk_question_version_concepts");
      assertThatThrownBy(
              () -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, "{" + Fixtures.CONCEPT + ",NULL}", "NEVER", null, Fixtures.HASH, publisher).update())
          .as("no NULL concept id")
          .hasStackTraceContaining("chk_question_version_concepts_shape");
      assertThatThrownBy(
              () ->
                  jdbc.sql(VERSION_INSERT)
                      .params(q, 1, "AUTHORED", 1, opts, null, "{{" + Fixtures.CONCEPT + "}}", "NEVER", null, Fixtures.HASH, publisher)
                      .update())
          .as("a flat list only")
          .hasStackTraceContaining("chk_question_version_concepts_shape");

      Fixtures.question(jdbc, Fixtures.BASELINE_QUESTION, "published", "MIGRATION_BASELINE", null);
      Fixtures.baselineVersion(jdbc, Fixtures.BASELINE_VERSION, Fixtures.BASELINE_QUESTION);
      assertThat(
              jdbc.sql("SELECT cardinality(concept_ids) FROM question_bank.question_version WHERE id = ?::uuid")
                  .param(Fixtures.BASELINE_VERSION.toString())
                  .query(Integer.class)
                  .single())
          .isZero();
    }
  }

  @Test
  void aRationaleIsReleasedWithTheQuestionOnlyUnderTheAlwaysPolicyT7() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      String q = Fixtures.QUESTION.toString();
      String opts = Fixtures.options(UUID.randomUUID(), 5);
      String concepts = "{" + Fixtures.CONCEPT + "}";
      String publisher = Fixtures.REVIEWER.toString();

      for (String policy : List.of("AFTER_ANSWER", "NEVER")) {
        assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, concepts, policy, "why", Fixtures.HASH, publisher).update())
            .as("policy %s keeps the rationale in the secret table", policy)
            .hasStackTraceContaining("chk_question_version_released_rationale");
      }
      assertThatThrownBy(() -> jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, concepts, "SOMETIMES", null, Fixtures.HASH, publisher).update())
          .hasStackTraceContaining("chk_question_version_release_policy");
      jdbc.sql(VERSION_INSERT).params(q, 1, "AUTHORED", 1, opts, null, concepts, "ALWAYS", "released rationale", Fixtures.HASH, publisher).update();
    }
  }

  @Test
  void theSecretBelongsToExactlyOneExistingVersionAndHoldsAnObjectKey() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.authoredChain(jdbc);
      Fixtures.authoredVersion(jdbc, Fixtures.VERSION, Fixtures.QUESTION, 1, 1);
      String insert =
          "INSERT INTO question_bank.question_version_secret (question_version_id, answer_key, rubric, unreleased_rationale, created_at)"
              + " VALUES (?::uuid, ?::jsonb, ?::jsonb, NULL, now())";
      assertThatThrownBy(() -> jdbc.sql(insert).params(UUID.randomUUID().toString(), "{}", null).update()).hasStackTraceContaining("question_version_secret_question_version_id_fkey");
      assertThatThrownBy(() -> jdbc.sql(insert).params(Fixtures.VERSION.toString(), "\"B\"", null).update())
          .hasStackTraceContaining("chk_question_version_secret_answer_key");
      assertThatThrownBy(() -> jdbc.sql(insert).params(Fixtures.VERSION.toString(), "{}", "[]").update())
          .hasStackTraceContaining("chk_question_version_secret_rubric");
      Fixtures.secret(jdbc, Fixtures.VERSION);
      assertThatThrownBy(() -> Fixtures.secret(jdbc, Fixtures.VERSION)).as("one secret per version").isInstanceOf(RuntimeException.class);
    }
  }

  @Test
  void theExamMappingIsIdOnlyAndOneRowPerVersionExamAndSubject() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.appendOnlyRows(jdbc);
      String insert =
          "INSERT INTO question_bank.question_exam_mapping (question_version_id, exam_version_id, curriculum_subject_id, created_at)"
              + " VALUES (?::uuid, ?::uuid, ?::uuid, now())";
      assertThatThrownBy(() -> jdbc.sql(insert).params(Fixtures.VERSION.toString(), Fixtures.EXAM_VERSION.toString(), Fixtures.CURRICULUM_SUBJECT.toString()).update())
          .hasStackTraceContaining("question_exam_mapping_pk");
      // any exam / subject UUID is accepted at the database: they are validated through published queries, never FKs
      jdbc.sql(insert).params(Fixtures.VERSION.toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString()).update();
      assertThatThrownBy(() -> jdbc.sql(insert).params(UUID.randomUUID().toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString()).update())
          .hasStackTraceContaining("question_exam_mapping_question_version_id_fkey");
    }
  }

  @Test
  void theRoleLogIsAClosedGrantRevokeVocabulary() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String insert =
          "INSERT INTO question_bank.question_bank_role_grant (user_id, role, action, recorded_at, recorded_by, reason)"
              + " VALUES (?::uuid, ?, ?, now(), ?::uuid, NULL)";
      String user = Fixtures.AUTHOR.toString();
      String by = Fixtures.REVIEWER.toString();
      assertThatThrownBy(() -> jdbc.sql(insert).params(user, "governance_board", "GRANT", by).update())
          .as("decision D4: the Question Bank's own four roles, not the Knowledge Engine's")
          .hasStackTraceContaining("chk_question_bank_role_grant_role");
      assertThatThrownBy(() -> jdbc.sql(insert).params(user, "author", "SUSPEND", by).update()).hasStackTraceContaining("chk_question_bank_role_grant_action");
      for (String role : List.of("author", "reviewer", "domain_owner", "release_manager")) {
        jdbc.sql(insert).params(user, role, "GRANT", by).update();
      }
    }
  }

  @Test
  void theLegacyMapLinksOnlyToAConsistentVersionAndRecordsWhyWhenItIsNotAnImport() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      Fixtures.question(jdbc, Fixtures.BASELINE_QUESTION, "published", "MIGRATION_BASELINE", null);
      Fixtures.baselineVersion(jdbc, Fixtures.BASELINE_VERSION, Fixtures.BASELINE_QUESTION);
      String insert =
          "INSERT INTO question_bank.legacy_item_map (legacy_source, legacy_item_id, source_revision, disposition, question_id,"
              + " question_version_id, reason, recorded_at) VALUES ('pool', ?, ?, ?, ?::uuid, ?::uuid, ?, now())";
      String q = Fixtures.BASELINE_QUESTION.toString();
      String v = Fixtures.BASELINE_VERSION.toString();

      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "QUESTION_VERSION", UUID.randomUUID().toString(), v, null).update())
          .as("question_id must be the version's own question")
          .hasStackTraceContaining("fk_legacy_item_map_question_version");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "QUESTION_VERSION", null, null, null).update()).hasStackTraceContaining("chk_legacy_item_map_link");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "NOT_IMPORTED", q, v, "x").update()).hasStackTraceContaining("chk_legacy_item_map_link");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "QUESTION_VERSION", null, v, null).update()).hasStackTraceContaining("chk_legacy_item_map_question");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "NOT_IMPORTED", null, null, null).update())
          .as("a non-import records its reason")
          .hasStackTraceContaining("chk_legacy_item_map_reason");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "DUPLICATE", q, v, null).update()).hasStackTraceContaining("chk_legacy_item_map_reason");
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "RENAMED", q, v, "x").update()).hasStackTraceContaining("chk_legacy_item_map_disposition");
      assertThatThrownBy(() -> jdbc.sql(insert).params("", "r1", "NOT_IMPORTED", null, null, "x").update()).hasStackTraceContaining("chk_legacy_item_map_item");

      jdbc.sql(insert).params("a", "r1", "QUESTION_VERSION", q, v, null).update();
      jdbc.sql(insert).params("b", "r1", "DUPLICATE", q, v, "same text as a").update();
      jdbc.sql(insert).params("c", "r1", "NOT_IMPORTED", null, null, "not a pool item").update();
      jdbc.sql(insert).params("a", "r2", "QUESTION_VERSION", q, v, null).update(); // a new revision only appends
      assertThatThrownBy(() -> jdbc.sql(insert).params("a", "r1", "QUESTION_VERSION", q, v, null).update())
          .as("one row per (source, legacy id, revision)")
          .hasStackTraceContaining("legacy_item_map_pk");
    }
  }

  @Test
  void theOutboxKeepsTheSharedShapeAndTheSixteenKilobyteCap() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(
              jdbc.sql(
                      "SELECT c.conname FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace"
                          + " WHERE n.nspname = 'question_bank' AND t.relname = 'platform_outbox' AND c.contype = 'c' ORDER BY 1")
                  .query(String.class)
                  .list())
          .containsExactly(
              "chk_question_bank_outbox_attempt_count", "chk_question_bank_outbox_envelope_size", "chk_question_bank_outbox_last_error_len");
      assertThat(
              jdbc.sql("SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c WHERE c.conname = 'chk_question_bank_outbox_envelope_size'")
                  .query(String.class)
                  .single())
          .contains("16384");
    }
  }

  // ---- local rollback semantics -------------------------------------------------------------------------

  @Test
  void droppingTheQuestionBankSchemaAloneLeavesEveryOtherSchemaUntouched() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      String snapshotSql =
          "SELECT table_schema || '.' || table_name FROM information_schema.tables"
              + " WHERE table_schema NOT IN ('question_bank', 'pg_catalog', 'information_schema') ORDER BY 1";
      List<String> before = jdbc.sql(snapshotSql).query(String.class).list();
      Set<String> schemas = before.stream().map(s -> s.substring(0, s.indexOf('.'))).collect(Collectors.toCollection(LinkedHashSet::new));
      assertThat(schemas).contains("account_lifecycle", "curriculum_registry", "exam_catalog", "preparation", "knowledge_engine", "public");

      jdbc.sql("DROP SCHEMA question_bank CASCADE").update(); // would fail loudly if anything outside depended on it

      assertThat(jdbc.sql(snapshotSql).query(String.class).list()).isEqualTo(before);
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'question_bank'").query(Integer.class).single()).isZero();
    }
  }

  @Test
  void aDatabaseWithNoContextRolesStillMigratesCleanlyBecauseTheGrantBlocksAreASafeNoOp() {
    try (QuestionBankProvisioning p = QuestionBankProvisioning.migratedWithoutContextRoles()) {
      JdbcClient jdbc = JdbcClient.create(p.ownerConnection());
      assertThat(jdbc.sql("SELECT count(*)::int FROM pg_roles WHERE rolname LIKE 'kpss_question_bank_%'").query(Integer.class).single()).isZero();
      assertThat(
              jdbc.sql(
                      "SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace"
                          + " WHERE n.nspname = 'question_bank' AND c.relkind = 'r' AND c.relacl IS NOT NULL")
                  .query(Integer.class)
                  .single())
          .as("no table carries any grant")
          .isZero();
      assertThat(jdbc.sql("SELECT count(*)::int FROM information_schema.schemata WHERE schema_name = 'question_bank'").query(Integer.class).single()).isEqualTo(1);
    }
  }
}
