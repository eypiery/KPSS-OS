package dev.kpssos.platform.learning;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.sql.SQLException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.output.MigrateResult;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Test-only provisioning of a disposable Learning datastore on the shared real PostgreSQL 17 container: a fresh database,
 * a dedicated migration-owner role, the context's two non-privileged roles (runtime {@value #RUNTIME_ROLE}, backfill
 * {@value #BACKFILL_ROLE}) and the REAL committed migrations ({@code classpath:db/migration}, V001 -> head). Mirrors
 * {@code QuestionBankProvisioning}. Shared root test helper of platform-learning (R2 hand-off owner: W7-E).
 */
public final class LearningProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = LearningSchema.RUNTIME_ROLE;
  public static final String BACKFILL_ROLE = LearningSchema.BACKFILL_ROLE;
  public static final String SCHEMA = LearningSchema.CANONICAL;
  public static final String RUNTIME_PW = "syn_learning_rt_pw"; // synthetic — never a real secret
  public static final String BACKFILL_PW = "syn_learning_bf_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private LearningProvisioning(boolean withContextRoles) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "lrn_" + suffix;
    this.ownerRole = "lrn_owner_" + suffix;
    this.ownerPw = "syn_lrn_owner_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE);
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + ownerRole + " LOGIN PASSWORD '" + ownerPw + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + ownerRole));
    if (withContextRoles) {
      PostgresSupport.execAdmin("CREATE ROLE " + RUNTIME_ROLE + " LOGIN PASSWORD '" + RUNTIME_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + RUNTIME_ROLE));
      PostgresSupport.execAdmin("CREATE ROLE " + BACKFILL_ROLE + " LOGIN PASSWORD '" + BACKFILL_PW + "'");
      cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + BACKFILL_ROLE));
    }

    this.adminUrl = PostgresSupport.createDatabase(database);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(database));

    PostgresSupport.execAdminOn(adminUrl, "GRANT ALL ON SCHEMA public TO " + ownerRole);
    PostgresSupport.execAdminOn(adminUrl, "GRANT CREATE ON DATABASE " + database + " TO " + ownerRole);

    this.ownerDataSource = PostgresSupport.dataSource(adminUrl, ownerRole, ownerPw);
    cleanups.push(ownerDataSource::close);
  }

  /** Provision + run every committed migration as the migration owner; both context roles are auto-granted. */
  public static LearningProvisioning migrated() {
    LearningProvisioning p = new LearningProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO context role present (proves the grant block is a safe no-op). */
  public static LearningProvisioning migratedWithoutContextRoles() {
    LearningProvisioning p = new LearningProvisioning(false);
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

  public HikariDataSource ownerConnection() {
    return ownerDataSource;
  }

  public JdbcClient owner() {
    return JdbcClient.create(ownerDataSource);
  }

  public HikariDataSource poolAs(String role, String password) {
    HikariDataSource ds = PostgresSupport.dataSource(adminUrl, role, password);
    cleanups.push(ds::close);
    return ds;
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the runtime role. Caller closes it. */
  public ContextBoundDataSource newRuntimeDataSource() {
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec(LearningModule.CONTEXT_NAME, adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the backfill role. Caller closes it. */
  public ContextBoundDataSource newBackfillDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(LearningModule.BACKFILL_CONTEXT_NAME, adminUrl, SCHEMA, BACKFILL_ROLE, BACKFILL_PW, 2));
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
   * Synthetic rows for every V019 table: one valid row per table built from SQL literals, any column overridable. Fixed
   * ids, synthetic values only — no real learner data. Rows that need a parent ({@code sr_merge_contributor}, {@code
   * learning_backfill_checkpoint}, {@code learning_shadow_receipt}) reference the parents {@link #seedParents} writes.
   */
  public static final class Fixtures {

    public static final UUID USER = UUID.fromString("00000000-0000-4000-8000-000000000a01");
    public static final UUID CONCEPT = UUID.fromString("00000000-0000-4000-8000-000000000c01");
    public static final UUID TOPIC = UUID.fromString("00000000-0000-4000-8000-000000000e01");
    public static final UUID MAPPING = UUID.fromString("00000000-0000-4000-8000-000000000d01");
    public static final UUID CURRICULUM_VERSION = UUID.fromString("00000000-0000-4000-8000-000000000f01");
    public static final UUID AUDIT = UUID.fromString("00000000-0000-4000-8000-0000000000a1");
    public static final String RUN = "run-fixture";
    public static final String CONSUMER = "learning-shadow";
    public static final String TS = "'2026-01-01T00:00:00.000000Z'";
    public static final String WATERMARK = "'{\"studySessionStream\":0,\"reviewItemStream\":0,\"learningFactStream\":0}'::jsonb";

    private static final String U = "'" + USER + "'::uuid";
    private static final String C = "'" + CONCEPT + "'::uuid";
    private static final String T = "'" + TOPIC + "'::uuid";
    private static final String M = "'" + MAPPING + "'::uuid";
    private static final String V = "'" + CURRICULUM_VERSION + "'::uuid";
    private static final String SHA = "repeat('a', 64)";
    private static final String NEW = "gen_random_uuid()";

    private Fixtures() {}

    private static Map<String, String> m(String... kv) {
      Map<String, String> map = new LinkedHashMap<>();
      for (int i = 0; i < kv.length; i += 2) {
        map.put(kv[i], kv[i + 1]);
      }
      return map;
    }

    private static Map<String, String> mirrorMeta() {
      return m("row_sha256", SHA, "source_position", "0", "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "mirrored_at", "now()");
    }

    /** One valid row per V019 table, as column -> SQL literal, in declaration order. */
    public static Map<String, String> defaults(String table) {
      Map<String, String> row;
      switch (table) {
        case "learning_evidence" ->
            row = m("evidence_id", NEW, "user_id", U, "preparation_id", NEW, "evidence_kind", "'study_session'", "source_ref", NEW + "::text",
                "source_revision", "1", "revision_kind", "'recorded'", "legacy_topic_key", "'turev'", "curriculum_topic_id", T, "concept_ids",
                "NULL", "occurred_at", "now()", "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "provenance", "'{}'::jsonb", "payload",
                "'{}'::jsonb", "payload_sha256", SHA, "recorded_at", "now()");
        case "legacy_study_session" -> {
          row = m("id", NEW, "user_id", U, "date", "'2026-01-01'", "subject_id", "'matematik'", "topic_id", "'turev'", "task_id", "NULL",
              "question_count", "10", "correct", "5", "wrong", "3", "blank", "2", "duration_min", "NULL", "source", "NULL", "source_sha256",
              "NULL", "source_length", "NULL", "created_at", TS);
          row.putAll(mirrorMeta());
        }
        case "legacy_wrong_answer" -> {
          row = m("id", NEW, "user_id", U, "subject_id", "'matematik'", "topic_id", "'turev'", "has_photo", "false", "source", "NULL",
              "source_sha256", "NULL", "source_length", "NULL", "difficulty", "'orta'", "mistake_reason", "'dikkat'", "correct_reasoning",
              "NULL", "correct_reasoning_sha256", SHA, "correct_reasoning_length", "0", "tags", "NULL", "tags_sha256", SHA, "tags_count",
              "0", "status", "'acik'", "consecutive_correct", "0", "exam_id", "NULL", "created_at", TS, "updated_at", TS);
          row.putAll(mirrorMeta());
        }
        case "legacy_sr_item" -> {
          row = m("id", NEW, "user_id", U, "ref_type", "'konu'", "topic_id", "'turev'", "wrong_answer_id", "NULL", "current_step", "1",
              "next_review_date", "'2026-01-02'", "status", "'aktif'", "lapse_count", "0", "created_at", TS, "updated_at", TS);
          row.putAll(mirrorMeta());
        }
        case "legacy_sr_review" -> {
          row = m("id", NEW, "user_id", U, "sr_item_id", NEW, "reviewed_at", TS, "result", "'hatirladim'", "step_before", "1",
              "step_after", "3");
          row.putAll(mirrorMeta());
        }
        case "legacy_topic_progress" -> {
          row = m("user_id", NEW, "topic_key", "'turev'", "is_completed", "false", "mastery_score", "0", "mastery_components", "NULL",
              "mastery_components_sha256", "NULL", "mastery_components_length", "NULL", "mastery_calculated", "false",
              "mastery_calculated_at", "NULL", "mastery_cause", "NULL", "mastery_position", "NULL", "created_at", TS);
          row.putAll(mirrorMeta());
        }
        case "global_learner_knowledge" ->
            row = m("user_id", NEW, "concept_id", C, "mastery_score", "50", "mastery_components", "NULL", "origin", "'LIVE_TAIL'",
                "migrated_at", "NULL", "provenance", "'observed'", "confidence", "'observed'", "rule_id", "'glk-baseline-v1'", "mapping_id",
                M, "curriculum_version_id", V, "source_watermark", "'{}'::jsonb", "derivation_id", NEW, "updated_at", "now()");
        case "glk_contributor" ->
            row = m("derivation_id", NEW, "user_id", U, "concept_id", C, "legacy_topic_key", "'turev'", "curriculum_topic_id", T,
                "computed", "true", "contributor_mastery_score", "50", "fan_out", "1", "rule_id", "'glk-baseline-v1'", "mapping_id", M,
                "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "recorded_at", "now()");
        case "global_sr_state" ->
            row = m("user_id", NEW, "concept_id", C, "schedule_status", "'ACTIVE'", "current_step", "1", "next_review_date",
                "DATE '2026-01-02'", "lapse_count", "0", "scheduler_model", "'ladder-v1'", "origin", "'LIVE_TAIL'", "migrated_at", "NULL",
                "merge_policy_id", "'sr-merge-v1-earliest-due-anchor'", "mapping_id", M, "curriculum_version_id", V, "source_watermark",
                "'{}'::jsonb", "updated_at", "now()");
        case "sr_merge_audit" ->
            row = m("audit_id", NEW, "user_id", U, "concept_id", C, "merge_policy_id", "'sr-merge-v1-earliest-due-anchor'", "mapping_id",
                M, "curriculum_version_id", V, "source_watermark", "'{}'::jsonb", "origin", "'LIVE_TAIL'", "migrated_at", "NULL",
                "recorded_at", "now()");
        case "sr_merge_contributor" ->
            row = m("audit_id", "'" + AUDIT + "'::uuid", "sr_item_id", NEW, "ref_type", "'konu'", "disposition", "'ANCHOR'",
                "recorded_at", "now()");
        case "preparation_progress" ->
            row = m("preparation_id", NEW, "curriculum_topic_id", T, "user_id", U, "legacy_topic_key", "'turev'", "is_completed", "false",
                "completed_at", "NULL", "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "provenance", "'observed'", "updated_at", "now()");
        case "preparation_concept_progress" ->
            row = m("preparation_id", NEW, "concept_id", C, "user_id", U, "is_completed", "false", "contributing_topic_ids",
                "ARRAY[" + T + "]", "rule_id", "'prep-concept-progress-v1'", "mapping_id", M, "origin", "'LIVE_TAIL'", "migrated_at",
                "NULL", "updated_at", "now()");
        case "learning_unmapped" ->
            row = m("unmapped_id", NEW, "run_key", "'" + RUN + "'", "user_id", U, "dataset", "'study_session'", "legacy_ref", "'ref-1'",
                "outcome", "'UNKNOWN_TOPIC_KEY'", "recorded_at", "now()");
        case "learning_backfill_run" ->
            row = m("run_key", NEW + "::text", "status", "'in_progress'", "imported_count", "0", "rejected_count", "0", "started_at",
                "now()", "updated_at", "now()", "completed_at", "NULL");
        case "learning_backfill_checkpoint" ->
            row = m("run_key", "'" + RUN + "'", "user_id", NEW, "status", "'in_progress'", "rejection_reason", "NULL", "watermark",
                WATERMARK, "started_at", "now()", "updated_at", "now()", "completed_at", "NULL");
        case "learning_parity_incident" ->
            row = m("id", NEW, "consumer_name", "'" + CONSUMER + "'", "stream_key", "'" + USER + "'", "user_id", U, "kind",
                "'SEQUENCE_GAP'", "stream_position", "NULL", "event_id", "NULL", "event_type", "NULL", "detail", "'synthetic'", "refs",
                "'{}'::text[]", "payload_digest", "NULL", "recorded_at", "now()");
        case "learning_apply_cursor" ->
            row = m("consumer_name", "'" + CONSUMER + "'", "stream_key", "'" + USER + "'", "user_id", U, "base_run_key", "'" + RUN + "'",
                "base_watermark", "0", "applied_sequence", "0", "last_event_id", "NULL", "status", "'OPEN'", "holding_since", "NULL",
                "hold_passes", "0", "halted_incident_id", "NULL", "applied_count", "0", "rebase_count", "0", "opened_at", "now()",
                "updated_at", "now()");
        case "learning_shadow_receipt" ->
            row = m("consumer_name", "'" + CONSUMER + "'", "event_id", NEW, "stream_key", "'" + USER + "'", "user_id", U,
                "stream_position", "1", "event_type", "'topic.progress.changed'", "payload_digest", SHA, "affected_topic_keys",
                "'{}'::text[]", "occurred_at", "now()", "consumed_at", "now()");
        case "learning_parity_report" ->
            row = m("id", NEW, "verdict", "'CLEAN'", "compared_count", "1", "not_compared_count", "0", "drift_count", "0", "summary",
                "'{}'::jsonb", "artifact_sha256", "NULL", "recorded_at", "now()");
        case "learning_consumer_incident" ->
            row = m("id", NEW, "consumer_name", "'" + CONSUMER + "'", "kind", "'INVALID_ENVELOPE'", "backbone_event_id", NEW,
                "backbone_append_xid", "1000", "event_type", "NULL", "detail", "'synthetic'", "payload_digest", "NULL", "recorded_at",
                "now()");
        default -> throw new IllegalArgumentException("not a V019 table: " + table);
      }
      return row;
    }

    /** The INSERT statement of one row of {@code table}, with {@code overrides} (column -> SQL literal) applied. */
    public static String insertSql(String table, Map<String, String> overrides) {
      Map<String, String> row = defaults(table);
      for (String column : overrides.keySet()) {
        if (!row.containsKey(column)) {
          throw new IllegalArgumentException(table + " has no fixture column " + column);
        }
      }
      row.putAll(overrides);
      return "INSERT INTO learning." + table + " (" + String.join(", ", row.keySet()) + ") VALUES ("
          + row.values().stream().collect(Collectors.joining(", ")) + ")";
    }

    public static void insert(JdbcClient jdbc, String table, Map<String, String> overrides) {
      jdbc.sql(insertSql(table, overrides)).update();
    }

    public static void insert(JdbcClient jdbc, String table) {
      insert(jdbc, table, Map.of());
    }

    /**
     * The parents the child fixtures reference: the backfill run {@value #RUN}, the merge audit {@link #AUDIT} and the
     * cursor of ({@value #CONSUMER}, {@link #USER}). Owner only (the cursor has no raw INSERT grant).
     */
    public static void seedParents(JdbcClient owner) {
      insert(owner, "learning_backfill_run", Map.of("run_key", "'" + RUN + "'"));
      insert(owner, "sr_merge_audit", Map.of("audit_id", "'" + AUDIT + "'::uuid"));
      insert(owner, "learning_apply_cursor");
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
