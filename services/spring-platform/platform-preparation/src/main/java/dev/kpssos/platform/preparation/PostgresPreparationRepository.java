package dev.kpssos.platform.preparation;

import dev.kpssos.contracts.generated.PreparationOrigin;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link PreparationRepository}, bound to the Preparation context's OWN
 * {@code ContextBoundDataSource} ({@code search_path} pinned to {@code preparation},
 * non-privileged role). It never reaches the foundation {@code RuntimeDatabase} or a sibling
 * schema — {@code exam_version_id} / {@code curriculum_version_id} are stored as plain columns
 * and never joined against anything.
 *
 * <p>Every multi-row write is ONE local transaction, and the {@link OutboxStore} append joins it
 * (§M9.3: no dual-write). Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. There is no
 * update or delete path on a Preparation row: immutable, matching the schema trigger and the
 * runtime role's missing grants (defence in depth).
 */
public class PostgresPreparationRepository implements PreparationRepository {

  private static final String PREPARATION_COLUMNS =
      "id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from";

  private final JdbcClient jdbc;
  private final OutboxStore outboxStore;
  private final TransactionTemplate tx;
  /** One consistent snapshot for the multi-statement baseline-evidence read (W4-C). */
  private final TransactionTemplate snapshotRead;

  public PostgresPreparationRepository(DataSource dataSource, OutboxStore outboxStore) {
    this.jdbc = JdbcClient.create(dataSource);
    this.outboxStore = outboxStore;
    DataSourceTransactionManager transactionManager = new DataSourceTransactionManager(dataSource);
    this.tx = new TransactionTemplate(transactionManager);
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    this.snapshotRead = new TransactionTemplate(transactionManager);
    this.snapshotRead.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.snapshotRead.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    this.snapshotRead.setReadOnly(true);
  }

  // ---- reads --------------------------------------------------------------------------------

  @Override
  public Optional<Preparation> findById(UUID id) {
    return jdbc.sql("SELECT " + PREPARATION_COLUMNS + " FROM preparation.preparation WHERE id = ?::uuid")
        .param(id.toString())
        .query(PostgresPreparationRepository::mapPreparation)
        .optional();
  }

  @Override
  public List<Preparation> findByUser(UUID userId) {
    return jdbc.sql(
            "SELECT " + PREPARATION_COLUMNS + " FROM preparation.preparation WHERE user_id = ?::uuid ORDER BY created_at, id")
        .param(userId.toString())
        .query(PostgresPreparationRepository::mapPreparation)
        .list();
  }

  @Override
  public Optional<UUID> findSelectedPreparationId(UUID userId) {
    return jdbc.sql("SELECT preparation_id FROM preparation.selected_preparation WHERE user_id = ?::uuid")
        .param(userId.toString())
        .query((rs, n) -> UUID.fromString(rs.getString("preparation_id")))
        .optional();
  }

  @Override
  public Optional<Preparation> findSelectedPreparation(UUID userId) {
    return jdbc.sql(
            "SELECT p.id, p.user_id, p.exam_version_id, p.curriculum_version_id, p.origin, p.created_at,"
                + " p.migrated_at, p.migrated_from"
                + " FROM preparation.selected_preparation s"
                + " JOIN preparation.preparation p ON p.id = s.preparation_id AND p.user_id = s.user_id"
                + " WHERE s.user_id = ?::uuid")
        .param(userId.toString())
        .query(PostgresPreparationRepository::mapPreparation)
        .optional();
  }

  @Override
  public Optional<UUID> findMigratedPreparationId(UUID userId) {
    return findMapRow(userId).map(MapRow::preparationId);
  }

  @Override
  public long countBaselines(String migratedFrom) {
    return jdbc.sql(
            "SELECT count(*)::bigint FROM preparation.preparation"
                + " WHERE origin = 'migration_baseline' AND migrated_from = ?")
        .param(migratedFrom)
        .query(Long.class)
        .single();
  }

  @Override
  public BaselineEvidence findBaselineEvidence(UUID userId) {
    String baseline = PreparationOrigin.MigrationBaseline.wireValue();
    return snapshotRead.execute(
        status -> {
          Optional<MapRecord> map =
              jdbc.sql("SELECT user_id, preparation_id, origin, migrated_from FROM preparation.legacy_user_preparation_map WHERE user_id = ?::uuid")
                  .param(userId.toString())
                  .query(
                      (rs, n) ->
                          new MapRecord(
                              UUID.fromString(rs.getString("user_id")),
                              UUID.fromString(rs.getString("preparation_id")),
                              rs.getString("origin"),
                              rs.getString("migrated_from")))
                  .optional();
          List<PreparationRecord> baselines =
              jdbc.sql(
                      "SELECT " + RAW_COLUMNS + " FROM preparation.preparation WHERE user_id = ?::uuid AND origin = ? ORDER BY id")
                  .params(userId.toString(), baseline)
                  .query(PostgresPreparationRepository::mapRaw)
                  .list();
          // the row the map points at — whatever its owner or origin — so a map aimed at the wrong row is visible
          Optional<PreparationRecord> mapped =
              jdbc.sql(
                      "SELECT "
                          + RAW_COLUMNS
                          + " FROM preparation.preparation WHERE id = (SELECT preparation_id FROM preparation.legacy_user_preparation_map WHERE user_id = ?::uuid)")
                  .param(userId.toString())
                  .query(PostgresPreparationRepository::mapRaw)
                  .optional();
          return new BaselineEvidence(map, baselines, mapped);
        });
  }

  @Override
  public Optional<BaselineCheckpoint> findCheckpoint(String runKey) {
    return jdbc.sql(
            "SELECT run_key, last_user_id, processed_count, status, started_at, updated_at, completed_at"
                + " FROM preparation.baseline_migration_checkpoint WHERE run_key = ?")
        .param(runKey)
        .query(PostgresPreparationRepository::mapCheckpoint)
        .optional();
  }

  // ---- user-created Preparation + selection -------------------------------------------------

  @Override
  public void createUserPreparation(Preparation preparation, OutboxEnvelope createdEvent) {
    if (preparation.origin() != PreparationOrigin.UserCreated) {
      throw new IllegalArgumentException("createUserPreparation only persists user_created Preparations");
    }
    tx.executeWithoutResult(
        status -> {
          try {
            insertPreparation(preparation);
          } catch (DuplicateKeyException duplicate) {
            throw new PreparationAlreadyExistsException(preparation.id());
          }
          outboxStore.append(createdEvent);
        });
  }

  @Override
  public void select(UUID userId, UUID preparationId, Instant at) {
    try {
      jdbc.sql(
              "INSERT INTO preparation.selected_preparation (user_id, preparation_id, updated_at)"
                  + " VALUES (?::uuid, ?::uuid, ?)"
                  + " ON CONFLICT (user_id) DO UPDATE"
                  + " SET preparation_id = EXCLUDED.preparation_id, updated_at = EXCLUDED.updated_at")
          .params(userId.toString(), preparationId.toString(), utc(at))
          .update();
    } catch (DataIntegrityViolationException notOwnedOrUnknown) {
      // The composite FK (preparation_id, user_id) -> preparation (id, user_id) is the backstop:
      // a pointer to another user's — or a nonexistent — Preparation cannot be stored.
      throw new SelectionRejectedException();
    }
  }

  // ---- baseline migration -------------------------------------------------------------------

  @Override
  public UUID startOrResumeCheckpoint(String runKey, Instant now) {
    return tx.execute(
        status -> {
          lockRun(runKey);
          Optional<BaselineCheckpoint> existing = findCheckpoint(runKey);
          if (existing.isEmpty()) {
            jdbc.sql(
                    "INSERT INTO preparation.baseline_migration_checkpoint"
                        + " (run_key, last_user_id, processed_count, status, started_at, updated_at)"
                        + " VALUES (?, NULL, 0, 'in_progress', ?, ?)")
                .params(runKey, utc(now), utc(now))
                .update();
            return null;
          }
          if (!existing.get().completed()) {
            return existing.get().lastUserId(); // resume an interrupted run after its last committed learner
          }
          // A finished run being run again: rescan from the start — every learner is an idempotent no-op.
          jdbc.sql(
                  "UPDATE preparation.baseline_migration_checkpoint"
                      + " SET last_user_id = NULL, processed_count = 0, status = 'in_progress',"
                      + " started_at = ?, updated_at = ?, completed_at = NULL WHERE run_key = ?")
              .params(utc(now), utc(now), runKey)
              .update();
          return null;
        });
  }

  @Override
  public BaselineBatchOutcome applyBaselineBatch(
      String runKey, List<BaselineCandidate> candidates, UUID cursorAfterBatch, Instant now) {
    return tx.execute(
        status -> {
          lockRun(runKey);
          int created = 0;
          int alreadyMigrated = 0;
          int pointersRepaired = 0;

          for (BaselineCandidate candidate : candidates) {
            Preparation want = candidate.preparation();
            UUID userId = want.userId();

            Optional<Preparation> existing = findById(want.id());
            if (existing.isPresent()) {
              if (!existing.get().sameContentAs(want)) {
                throw new BaselineConflictException(
                    "existing Preparation " + want.id() + " differs from the deterministic baseline"
                        + " (owner / pins / origin / provenance) — refusing to overwrite");
              }
              Optional<MapRow> map = findMapRow(userId);
              if (map.isEmpty()
                  || !map.get().preparationId().equals(want.id())
                  || !map.get().migratedFrom().equals(want.migration().migratedFrom())) {
                throw new BaselineConflictException(
                    "the legacy_user -> preparation_id map for Preparation " + want.id() + " is missing or inconsistent");
              }
              // Never MOVE a pointer the user may have changed; only restore one that is absent.
              if (insertPointerIfAbsent(userId, want.id(), now)) {
                pointersRepaired++;
              }
              alreadyMigrated++;
              continue;
            }

            Optional<UUID> otherBaseline =
                jdbc.sql(
                        "SELECT id FROM preparation.preparation WHERE user_id = ?::uuid AND exam_version_id = ?::uuid"
                            + " AND curriculum_version_id = ?::uuid AND origin = 'migration_baseline'")
                    .params(userId.toString(), want.examVersionId().toString(), want.curriculumVersionId().toString())
                    .query((rs, n) -> UUID.fromString(rs.getString("id")))
                    .optional();
            if (otherBaseline.isPresent()) {
              throw new BaselineConflictException(
                  "user already has migration baseline " + otherBaseline.get() + " for this tuple under a different id");
            }
            if (findMapRow(userId).isPresent()) {
              throw new BaselineConflictException("user is already mapped to a different migrated Preparation");
            }

            insertPreparation(want);
            jdbc.sql(
                    "INSERT INTO preparation.legacy_user_preparation_map (user_id, preparation_id, migrated_from, migrated_at)"
                        + " VALUES (?::uuid, ?::uuid, ?, ?)")
                .params(
                    userId.toString(),
                    want.id().toString(),
                    want.migration().migratedFrom(),
                    utc(want.migration().migratedAt()))
                .update();
            insertPointerIfAbsent(userId, want.id(), now);
            outboxStore.append(candidate.createdEvent());
            created++;
          }

          int advanced =
              jdbc.sql(
                      "UPDATE preparation.baseline_migration_checkpoint"
                          + " SET last_user_id = ?::uuid, processed_count = processed_count + ?, updated_at = ?"
                          + " WHERE run_key = ? AND status = 'in_progress'")
                  .params(cursorAfterBatch.toString(), candidates.size(), utc(now), runKey)
                  .update();
          if (advanced != 1) {
            throw new IllegalStateException("baseline checkpoint '" + runKey + "' is not in progress");
          }
          return new BaselineBatchOutcome(created, alreadyMigrated, pointersRepaired);
        });
  }

  @Override
  public void completeCheckpoint(String runKey, Instant now) {
    tx.executeWithoutResult(
        status -> {
          lockRun(runKey);
          int done =
              jdbc.sql(
                      "UPDATE preparation.baseline_migration_checkpoint"
                          + " SET status = 'completed', completed_at = ?, updated_at = ?"
                          + " WHERE run_key = ? AND status = 'in_progress'")
                  .params(utc(now), utc(now), runKey)
                  .update();
          if (done != 1) {
            throw new IllegalStateException("baseline checkpoint '" + runKey + "' is not in progress");
          }
        });
  }

  // ---- internals ----------------------------------------------------------------------------

  /** Serialises baseline batches per run key across concurrent runners; released at commit. */
  private void lockRun(String runKey) {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))")
        .param("preparation.baseline_migration:" + runKey)
        .query()
        .listOfRows();
  }

  private void insertPreparation(Preparation p) {
    jdbc.sql(
            "INSERT INTO preparation.preparation"
                + " (id, user_id, exam_version_id, curriculum_version_id, origin, created_at, migrated_at, migrated_from)"
                + " VALUES (?::uuid, ?::uuid, ?::uuid, ?::uuid, ?, ?, ?::timestamptz, ?::text)")
        .params(
            p.id().toString(),
            p.userId().toString(),
            p.examVersionId().toString(),
            p.curriculumVersionId().toString(),
            p.origin().wireValue(),
            utc(p.createdAt()),
            p.migration() == null ? null : utc(p.migration().migratedAt()),
            p.migration() == null ? null : p.migration().migratedFrom())
        .update();
  }

  /** @return true if a pointer was inserted (the user had none) */
  private boolean insertPointerIfAbsent(UUID userId, UUID preparationId, Instant at) {
    return jdbc.sql(
                "INSERT INTO preparation.selected_preparation (user_id, preparation_id, updated_at)"
                    + " VALUES (?::uuid, ?::uuid, ?) ON CONFLICT (user_id) DO NOTHING")
            .params(userId.toString(), preparationId.toString(), utc(at))
            .update()
        == 1;
  }

  private Optional<MapRow> findMapRow(UUID userId) {
    return jdbc.sql("SELECT preparation_id, migrated_from FROM preparation.legacy_user_preparation_map WHERE user_id = ?::uuid")
        .param(userId.toString())
        .query((rs, n) -> new MapRow(UUID.fromString(rs.getString("preparation_id")), rs.getString("migrated_from")))
        .optional();
  }

  private static OffsetDateTime utc(Instant instant) {
    return OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
  }

  private static Preparation mapPreparation(ResultSet rs, int rowNum) throws SQLException {
    OffsetDateTime migratedAt = rs.getObject("migrated_at", OffsetDateTime.class);
    Preparation.MigrationProvenance provenance =
        migratedAt == null ? null : new Preparation.MigrationProvenance(migratedAt.toInstant(), rs.getString("migrated_from"));
    return new Preparation(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("user_id")),
        UUID.fromString(rs.getString("exam_version_id")),
        UUID.fromString(rs.getString("curriculum_version_id")),
        PreparationOrigin.fromWire(rs.getString("origin")),
        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
        provenance);
  }

  private static final String RAW_COLUMNS = "id, user_id, exam_version_id, curriculum_version_id, origin, migrated_at, migrated_from";

  private static PreparationRecord mapRaw(ResultSet rs, int rowNum) throws SQLException {
    OffsetDateTime migratedAt = rs.getObject("migrated_at", OffsetDateTime.class);
    return new PreparationRecord(
        UUID.fromString(rs.getString("id")),
        UUID.fromString(rs.getString("user_id")),
        UUID.fromString(rs.getString("exam_version_id")),
        UUID.fromString(rs.getString("curriculum_version_id")),
        rs.getString("origin"),
        migratedAt == null ? null : migratedAt.toInstant(),
        rs.getString("migrated_from"));
  }

  private static BaselineCheckpoint mapCheckpoint(ResultSet rs, int rowNum) throws SQLException {
    String last = rs.getString("last_user_id");
    OffsetDateTime completedAt = rs.getObject("completed_at", OffsetDateTime.class);
    return new BaselineCheckpoint(
        rs.getString("run_key"),
        last == null ? null : UUID.fromString(last),
        rs.getLong("processed_count"),
        "completed".equals(rs.getString("status")),
        rs.getObject("started_at", OffsetDateTime.class).toInstant(),
        rs.getObject("updated_at", OffsetDateTime.class).toInstant(),
        completedAt == null ? null : completedAt.toInstant());
  }

  private record MapRow(UUID preparationId, String migratedFrom) {}
}
