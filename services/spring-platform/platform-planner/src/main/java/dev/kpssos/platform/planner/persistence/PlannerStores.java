package dev.kpssos.platform.planner.persistence;

import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W8-E — every JDBC store of the Planner context bound to ONE DataSource, plus a {@link TransactionTemplate} over the same
 * DataSource so a caller can run several store calls in one transaction (the backfill's per-learner transaction, W8-F's
 * apply). Build one over the backfill pool for the backfill ({@code kpss_planner_backfill}: mirrors, sealed records,
 * quarantine, run / checkpoint; no function, no post-seal log, no shadow table) and one over the runtime pool for the
 * shadow and the reconciliation ({@code kpss_planner_app}). A store whose writes the bound role may not perform fails
 * closed in the database (permission denied), never silently.
 */
public record PlannerStores(
    DataSource dataSource,
    TransactionTemplate transactions,
    JdbcPlannerMirrorStore mirrors,
    JdbcSealedDayStore sealedDays,
    JdbcPlannerBackfillStore backfill,
    JdbcPlannerShadowCursorStore shadowCursors,
    JdbcPlannerParityStore parity) {

  public PlannerStores {
    Objects.requireNonNull(dataSource, "dataSource");
    Objects.requireNonNull(transactions, "transactions");
    Objects.requireNonNull(mirrors, "mirrors");
    Objects.requireNonNull(sealedDays, "sealedDays");
    Objects.requireNonNull(backfill, "backfill");
    Objects.requireNonNull(shadowCursors, "shadowCursors");
    Objects.requireNonNull(parity, "parity");
  }

  /** Every store over {@code dataSource}. */
  public static PlannerStores over(DataSource dataSource) {
    return new PlannerStores(
        dataSource,
        JdbcSupport.tx(dataSource),
        new JdbcPlannerMirrorStore(dataSource),
        new JdbcSealedDayStore(dataSource),
        new JdbcPlannerBackfillStore(dataSource),
        new JdbcPlannerShadowCursorStore(dataSource),
        new JdbcPlannerParityStore(dataSource));
  }
}
