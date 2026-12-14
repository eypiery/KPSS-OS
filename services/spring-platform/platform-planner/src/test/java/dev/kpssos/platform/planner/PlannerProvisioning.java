package dev.kpssos.platform.planner;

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
 * Test-only provisioning of a disposable Planner datastore on the shared real PostgreSQL 17 container: a fresh database, a
 * dedicated migration-owner role, the context's two non-privileged roles (runtime {@value #RUNTIME_ROLE}, backfill
 * {@value #BACKFILL_ROLE}) and the REAL committed migrations ({@code classpath:db/migration}, V001 -> head). Mirrors
 * {@code LearningProvisioning}. Shared root test helper of platform-planner (R2 hand-off owner: W8-F).
 */
public final class PlannerProvisioning implements AutoCloseable {

  public static final String RUNTIME_ROLE = PlannerSchema.RUNTIME_ROLE;
  public static final String BACKFILL_ROLE = PlannerSchema.BACKFILL_ROLE;
  public static final String SCHEMA = PlannerSchema.CANONICAL;
  public static final String RUNTIME_PW = "syn_planner_rt_pw"; // synthetic — never a real secret
  public static final String BACKFILL_PW = "syn_planner_bf_pw"; // synthetic — never a real secret

  public final String database;
  public final String adminUrl;
  public final String ownerRole;
  public final String ownerPw;
  public final HikariDataSource ownerDataSource;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private PlannerProvisioning(boolean withContextRoles) {
    String suffix = Long.toHexString(System.nanoTime());
    this.database = "pln_" + suffix;
    this.ownerRole = "pln_owner_" + suffix;
    this.ownerPw = "syn_pln_owner_" + suffix;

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
  public static PlannerProvisioning migrated() {
    PlannerProvisioning p = new PlannerProvisioning(true);
    p.migrate(p.ownerDataSource);
    return p;
  }

  /** Provision + migrate with NO context role present (proves the grant block is a safe no-op). */
  public static PlannerProvisioning migratedWithoutContextRoles() {
    PlannerProvisioning p = new PlannerProvisioning(false);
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
    return ContextBoundDataSource.create(new ContextBoundDataSource.Spec(PlannerModule.CONTEXT_NAME, adminUrl, SCHEMA, RUNTIME_ROLE, RUNTIME_PW, 4));
  }

  /** A NEW schema-bound {@link ContextBoundDataSource} as the backfill role. Caller closes it. */
  public ContextBoundDataSource newBackfillDataSource() {
    return ContextBoundDataSource.create(
        new ContextBoundDataSource.Spec(PlannerModule.BACKFILL_CONTEXT_NAME, adminUrl, SCHEMA, BACKFILL_ROLE, BACKFILL_PW, 2));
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
   * Synthetic rows for every V020 table: one valid row per table built from SQL literals, any column overridable. Fixed
   * ids, synthetic values only — no real learner data. Rows that need a parent ({@code planner_backfill_checkpoint},
   * {@code planner_shadow_receipt}) reference the parents {@link #seedParents} writes.
   */
  public static final class Fixtures {

    public static final UUID USER = UUID.fromString("00000000-0000-4000-8000-000000000b01");
    public static final UUID PREPARATION = UUID.fromString("00000000-0000-4000-8000-000000000b02");
    public static final UUID DAY = UUID.fromString("00000000-0000-4000-8000-000000000b03");
    public static final String RUN = "run-fixture";
    public static final String CONSUMER = "planner-shadow";
    public static final String TS = "'2026-07-15T06:00:00.000000Z'";
    public static final String WATERMARK = "'{\"plannerStream\":0,\"plannerFactStream\":0}'::jsonb";

    private static final String U = "'" + USER + "'::uuid";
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

    /** One valid row per V020 table, as column -> SQL literal, in declaration order. */
    public static Map<String, String> defaults(String table) {
      Map<String, String> row;
      switch (table) {
        case "planner_program_day" ->
            row = m("legacy_day_id", NEW, "user_id", U, "preparation_id", "NULL", "day_date_token", "'2026-07-15'", "day_date",
                "DATE '2026-07-15'", "day_number", "1", "phase", "'temel'", "is_buffer", "false", "is_exam_day", "false", "is_rest_day",
                "false", "note", "NULL", "note_sha256", "NULL", "note_length", "NULL", "edit_note", "NULL", "edit_note_sha256", "NULL",
                "edit_note_length", "NULL", "edited_at", "NULL", "closed_at", "NULL", "created_at", TS, "updated_at", TS, "row_sha256", SHA,
                "source_position", "0", "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "mirrored_at", "now()");
        case "planner_task" ->
            row = m("legacy_task_id", NEW, "user_id", U, "preparation_id", "NULL", "legacy_day_id", "'" + DAY + "'::uuid", "subject_key",
                "'matematik'", "topic_key", "'turev'", "topic_key_oversize_sha256", "NULL", "topic_key_oversize_length", "NULL",
                "curriculum_topic_id", "NULL", "type", "'soru_cozumu'", "title", "'Synthetic task'", "title_sha256", SHA, "title_length",
                "14", "target_questions", "40", "status", "'bekliyor'", "carried_from_task_id", "NULL", "carry_count", "0", "sort_order",
                "0", "completed_at", "NULL", "created_at", TS, "updated_at", TS, "cancel_note", "NULL", "cancel_note_sha256", "NULL",
                "cancel_note_length", "NULL", "row_sha256", SHA, "source_position", "0", "origin", "'LIVE_TAIL'", "migrated_at", "NULL",
                "mirrored_at", "now()");
        case "planner_sealed_day" ->
            row = m("sealed_record_id", NEW, "legacy_day_id", NEW, "user_id", U, "preparation_id", "'" + PREPARATION + "'::uuid",
                "day_date_token", "'2026-07-15'", "closed_at_token", "'2026-07-16T00:05:00.000000Z'", "seal_origin", "'LIVE_TAIL'",
                "day_row_sha256", SHA, "task_set_sha256", SHA, "task_count", "5", "source_position", "7", "origin", "'LIVE_TAIL'",
                "migrated_at", "NULL", "recorded_at", "now()");
        case "planner_post_seal_change" ->
            row = m("post_seal_change_id", NEW, "legacy_day_id", "'" + DAY + "'::uuid", "legacy_task_id", NEW, "source_position",
                "(floor(random() * 1000000000)::bigint + 1)", "cause", "'task_status_set'", "row_sha256_before", SHA, "row_sha256_after",
                "repeat('b', 64)", "origin", "'LIVE_TAIL'", "migrated_at", "NULL", "recorded_at", "now()");
        case "planner_unmapped" ->
            row = m("unmapped_id", NEW, "run_key", "'" + RUN + "'", "user_id", U, "legacy_task_id", NEW, "topic_key_sha256", SHA, "outcome",
                "'UNKNOWN_KEY'", "recorded_at", "now()");
        case "planner_backfill_run" ->
            row = m("run_key", NEW + "::text", "status", "'in_progress'", "imported_count", "0", "rejected_count", "0", "started_at",
                "now()", "updated_at", "now()", "completed_at", "NULL");
        case "planner_backfill_checkpoint" ->
            row = m("run_key", "'" + RUN + "'", "user_id", NEW, "status", "'in_progress'", "rejection_reason", "NULL", "watermark",
                WATERMARK, "started_at", "now()", "updated_at", "now()", "completed_at", "NULL");
        case "planner_parity_incident" ->
            row = m("id", NEW, "consumer_name", "'" + CONSUMER + "'", "stream_key", "'" + USER + "'", "user_id", U, "kind",
                "'SEQUENCE_GAP'", "stream_position", "NULL", "event_id", "NULL", "event_type", "NULL", "detail", "'synthetic'", "refs",
                "'{}'::text[]", "payload_digest", "NULL", "recorded_at", "now()");
        case "planner_apply_cursor" ->
            row = m("consumer_name", "'" + CONSUMER + "'", "stream_key", "'" + USER + "'", "user_id", U, "base_run_key", "'" + RUN + "'",
                "base_watermark", "0", "applied_sequence", "0", "last_event_id", "NULL", "status", "'OPEN'", "holding_since", "NULL",
                "hold_passes", "0", "halted_incident_id", "NULL", "applied_count", "0", "rebase_count", "0", "opened_at", "now()",
                "updated_at", "now()");
        case "planner_shadow_receipt" ->
            row = m("consumer_name", "'" + CONSUMER + "'", "event_id", NEW, "stream_key", "'" + USER + "'", "user_id", U,
                "stream_position", "1", "event_type", "'planner.task.state.changed'", "payload_digest", SHA, "occurred_at", "now()",
                "consumed_at", "now()");
        case "planner_parity_report" ->
            row = m("id", NEW, "verdict", "'CLEAN'", "compared_count", "1", "not_compared_count", "0", "drift_count", "0", "summary",
                "'{}'::jsonb", "artifact_sha256", "NULL", "recorded_at", "now()");
        default -> throw new IllegalArgumentException("not a V020 table: " + table);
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
      return "INSERT INTO planner." + table + " (" + String.join(", ", row.keySet()) + ") VALUES ("
          + row.values().stream().collect(Collectors.joining(", ")) + ")";
    }

    public static void insert(JdbcClient jdbc, String table, Map<String, String> overrides) {
      jdbc.sql(insertSql(table, overrides)).update();
    }

    public static void insert(JdbcClient jdbc, String table) {
      insert(jdbc, table, Map.of());
    }

    /**
     * The parents the child fixtures reference: the backfill run {@value #RUN} and the cursor of ({@value #CONSUMER},
     * {@link #USER}). Owner only (the cursor has no raw INSERT grant).
     */
    public static void seedParents(JdbcClient owner) {
      insert(owner, "planner_backfill_run", Map.of("run_key", "'" + RUN + "'"));
      insert(owner, "planner_apply_cursor");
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
