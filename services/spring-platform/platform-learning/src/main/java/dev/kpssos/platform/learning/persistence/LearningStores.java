package dev.kpssos.platform.learning.persistence;

import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W7-E — every JDBC store of the Learning context bound to ONE DataSource, plus a {@link TransactionTemplate} over the
 * same DataSource so a caller can run several store calls in one transaction (the backfill's per-learner transaction,
 * W7-F's §C5 operation). Build one over the backfill pool for the backfill ({@code kpss_learning_backfill}: no shadow
 * function) and one over the runtime pool for the shadow and the reconciliation ({@code kpss_learning_app}).
 */
public record LearningStores(
    DataSource dataSource,
    TransactionTemplate transactions,
    JdbcEvidenceStore evidence,
    JdbcLegacyMirrorStore mirrors,
    JdbcGlkStore glk,
    JdbcGlobalSrStore globalSr,
    JdbcSrMergeAuditStore srMergeAudit,
    JdbcPreparationProgressStore preparationProgress,
    JdbcUnmappedStore unmapped,
    JdbcBackfillCheckpointStore checkpoints,
    JdbcShadowCursorStore shadowCursors,
    JdbcLearningParityReadStore parityReads) {

  public LearningStores {
    Objects.requireNonNull(dataSource, "dataSource");
    Objects.requireNonNull(transactions, "transactions");
    Objects.requireNonNull(evidence, "evidence");
    Objects.requireNonNull(mirrors, "mirrors");
    Objects.requireNonNull(glk, "glk");
    Objects.requireNonNull(globalSr, "globalSr");
    Objects.requireNonNull(srMergeAudit, "srMergeAudit");
    Objects.requireNonNull(preparationProgress, "preparationProgress");
    Objects.requireNonNull(unmapped, "unmapped");
    Objects.requireNonNull(checkpoints, "checkpoints");
    Objects.requireNonNull(shadowCursors, "shadowCursors");
    Objects.requireNonNull(parityReads, "parityReads");
  }

  /** Every store over {@code dataSource}. */
  public static LearningStores over(DataSource dataSource) {
    return new LearningStores(
        dataSource,
        JdbcSupport.tx(dataSource),
        new JdbcEvidenceStore(dataSource),
        new JdbcLegacyMirrorStore(dataSource),
        new JdbcGlkStore(dataSource),
        new JdbcGlobalSrStore(dataSource),
        new JdbcSrMergeAuditStore(dataSource),
        new JdbcPreparationProgressStore(dataSource),
        new JdbcUnmappedStore(dataSource),
        new JdbcBackfillCheckpointStore(dataSource),
        new JdbcShadowCursorStore(dataSource),
        new JdbcLearningParityReadStore(dataSource));
  }
}
