package dev.kpssos.platform.account.init;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountInitializationStore}, bound to the dedicated backfill
 * role's {@link dev.kpssos.platform.foundation.persistence.ContextBoundDataSource}
 * ({@code search_path} pinned to {@code account_lifecycle}, non-privileged). The role has NO
 * raw DML on standing / audit / checkpoint — every effect goes through a sanctioned
 * {@code SECURITY DEFINER} primitive:
 *
 * <ul>
 *   <li>the reused W2-B {@code account_lifecycle.bootstrap_active_standing(uuid, text)} —
 *       INSERT {@code active@0} + one immutable transition, ON CONFLICT DO NOTHING (an
 *       existing {@code pending_deletion} / {@code terminated} / {@code suspended} standing is
 *       returned unchanged — anti-resurrection, DB layer);
 *   <li>{@code begin_initialization_batch} / {@code advance_initialization_checkpoint} /
 *       {@code complete_initialization_batch} (V005).
 * </ul>
 *
 * <p>Every object reference is schema-qualified to {@code account_lifecycle.*}. A chunk's
 * bootstraps and its checkpoint advance run in ONE {@code REQUIRES_NEW} transaction — they
 * commit together or roll back together, so the checkpoint can never advance past effects that
 * did not durably commit.
 */
public final class PostgresAccountInitializationStore implements AccountInitializationStore {

  private static final String STALE_WORKER_SQLSTATE = "AI001";
  private static final String SOURCE_DRIFT_SQLSTATE = "AI003";
  private static final String BATCH_FINALIZED_SQLSTATE = "AI004";

  private static final String CHECKPOINT_COLUMNS =
      "batch_id, source_view_token, status, last_committed_index, total_identities,"
          + " eligible_identities, excluded_identities, processed_eligible, processed_excluded,"
          + " created_at, updated_at, completed_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountInitializationStore(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public AccountInitializationCheckpoint begin(BatchId batchId, ValidatedEnumeration view) {
    try {
      return tx.execute(
          status ->
              jdbc.sql(
                      "SELECT " + CHECKPOINT_COLUMNS
                          + " FROM account_lifecycle.begin_initialization_batch(?, ?, ?, ?, ?)")
                  .params(
                      batchId.value(),
                      view.sourceViewToken(),
                      view.totalCount(),
                      view.eligibleCount(),
                      view.excludedCount())
                  .query(PostgresAccountInitializationStore::mapCheckpoint)
                  .single());
    } catch (DataAccessException failure) {
      if (hasSqlState(failure, SOURCE_DRIFT_SQLSTATE)) {
        throw new AccountInitializationConflictException(
            AccountInitializationConflictException.Kind.SOURCE_VIEW_DRIFT,
            "the resumed initialization batch is not bound to the same validated enumeration view");
      }
      if (hasSqlState(failure, BATCH_FINALIZED_SQLSTATE)) {
        throw new AccountInitializationConflictException(
            AccountInitializationConflictException.Kind.BATCH_ID_ALREADY_FINALIZED,
            "the initialization batch id was already finalized for a different enumeration view");
      }
      throw failure;
    }
  }

  @Override
  public ChunkResult applyChunk(
      BatchId batchId, long expectedIndex, List<EnumeratedIdentity> chunk, String reason) {
    if (expectedIndex < 0) {
      throw new IllegalArgumentException("expectedIndex must not be negative");
    }
    if (chunk.isEmpty()) {
      throw new IllegalArgumentException("a chunk must contain at least one identity");
    }
    long newIndex = expectedIndex + chunk.size();
    try {
      return tx.execute(
          status -> {
            long eligible = 0;
            long excluded = 0;
            for (EnumeratedIdentity identity : chunk) {
              if (identity.classification().eligibleForActiveBootstrap()) {
                jdbc.sql("SELECT 1 FROM account_lifecycle.bootstrap_active_standing(?::uuid, ?)")
                    .params(identity.subject().toString(), reason)
                    .query()
                    .listOfRows();
                eligible++;
              } else {
                excluded++;
              }
            }
            jdbc.sql(
                    "SELECT last_committed_index"
                        + " FROM account_lifecycle.advance_initialization_checkpoint(?, ?, ?, ?, ?)")
                .params(batchId.value(), expectedIndex, newIndex, eligible, excluded)
                .query(Long.class)
                .single();
            return new ChunkResult(newIndex, eligible, excluded);
          });
    } catch (DataAccessException failure) {
      if (hasSqlState(failure, STALE_WORKER_SQLSTATE)) {
        throw new AccountInitializationConflictException(
            AccountInitializationConflictException.Kind.STALE_WORKER,
            "another initialization worker advanced this batch first");
      }
      throw failure;
    }
  }

  @Override
  public AccountInitializationCheckpoint complete(BatchId batchId, long expectedIndex) {
    try {
      return tx.execute(
          status ->
              jdbc.sql(
                      "SELECT " + CHECKPOINT_COLUMNS
                          + " FROM account_lifecycle.complete_initialization_batch(?, ?)")
                  .params(batchId.value(), expectedIndex)
                  .query(PostgresAccountInitializationStore::mapCheckpoint)
                  .single());
    } catch (DataAccessException failure) {
      if (hasSqlState(failure, STALE_WORKER_SQLSTATE)) {
        throw new AccountInitializationConflictException(
            AccountInitializationConflictException.Kind.STALE_WORKER,
            "the initialization batch could not be completed — it is not at the expected boundary");
      }
      throw failure;
    }
  }

  @Override
  public Optional<AccountInitializationCheckpoint> find(BatchId batchId) {
    return jdbc
        .sql(
            "SELECT " + CHECKPOINT_COLUMNS
                + " FROM account_lifecycle.account_initialization_checkpoint WHERE batch_id = ?")
        .param(batchId.value())
        .query(PostgresAccountInitializationStore::mapCheckpoint)
        .optional();
  }

  private static AccountInitializationCheckpoint mapCheckpoint(ResultSet rs, int rowNum) throws SQLException {
    OffsetDateTime completed = rs.getObject("completed_at", OffsetDateTime.class);
    return new AccountInitializationCheckpoint(
        rs.getString("batch_id"),
        rs.getString("source_view_token"),
        AccountInitializationCheckpoint.Status.fromWire(rs.getString("status")),
        rs.getLong("last_committed_index"),
        rs.getLong("total_identities"),
        rs.getLong("eligible_identities"),
        rs.getLong("excluded_identities"),
        rs.getLong("processed_eligible"),
        rs.getLong("processed_excluded"),
        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
        rs.getObject("updated_at", OffsetDateTime.class).toInstant(),
        completed == null ? null : completed.toInstant());
  }

  private static boolean hasSqlState(Throwable failure, String sqlState) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sqlState.equals(sql.getSQLState())) {
        return true;
      }
      if (t.getCause() == t) {
        break;
      }
    }
    return false;
  }
}
