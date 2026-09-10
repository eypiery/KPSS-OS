package dev.kpssos.platform.account.init;

import dev.kpssos.platform.account.init.EnumerationValidator.ContradictionPolicy;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Read-only reconciliation between the authorized identity enumeration and
 * {@code AccountStanding} (MIGRATION_ROADMAP §M12.2 / §M33) for LOCAL Stage-3 evidence.
 *
 * <p>It reuses the batch runner's enumeration validation and bounds — a structural / bounds
 * failure (oversized page, cursor cycle, traversal bound) fails closed exactly as in the
 * runner. Contradictions are reported, not thrown.
 *
 * <p>It has NO write path: it depends only on a {@link ContextBoundDataSource} (the dedicated
 * backfill role, which holds {@code SELECT} only — no raw DML and no standing-transition
 * authority) and issues {@code SELECT} only. It never transitions standing and never repairs
 * a gap.
 */
public final class AccountInitializationReconciler {

  private final JdbcClient jdbc;
  private final EnumerationValidator validator;
  private final EnumerationBounds bounds;
  private final AccountInitializationTelemetry telemetry;

  public AccountInitializationReconciler(
      ContextBoundDataSource dataSource, EnumerationBounds bounds, AccountInitializationTelemetry telemetry) {
    this.jdbc = dataSource.jdbc();
    this.validator = new EnumerationValidator(bounds);
    this.bounds = bounds;
    this.telemetry = telemetry;
  }

  public ReconciliationReport reconcile(AuthorizedIdentityEnumeration source, int pageSize) {
    ValidatedEnumeration view = validator.validate(source, pageSize, ContradictionPolicy.REPORT);

    Map<UUID, String> standingByUser = loadStanding();
    Set<UUID> enumeratedSubjects = new HashSet<>();
    for (EnumeratedIdentity identity : view.identities()) {
      enumeratedSubjects.add(identity.subject());
    }
    enumeratedSubjects.addAll(view.contradictorySubjects());

    Map<ReconciliationGapClass, List<UUID>> gapSubjects = new EnumMap<>(ReconciliationGapClass.class);
    for (ReconciliationGapClass gapClass : ReconciliationGapClass.values()) {
      gapSubjects.put(gapClass, new ArrayList<>());
    }

    for (EnumeratedIdentity identity : view.identities()) {
      String current = standingByUser.get(identity.subject());
      if (identity.classification().eligibleForActiveBootstrap()) {
        if (current == null) {
          record(gapSubjects, ReconciliationGapClass.ELIGIBLE_IDENTITY_MISSING_STANDING, identity.subject());
        }
      } else if ("active".equals(current)) {
        record(gapSubjects, ReconciliationGapClass.PROTECTED_IDENTITY_UNEXPECTEDLY_ACTIVE, identity.subject());
      }
    }

    for (UUID contradictory : view.contradictorySubjects()) {
      record(gapSubjects, ReconciliationGapClass.CONTRADICTORY_ENUMERATION_DATA, contradictory);
    }

    for (UUID standingSubject : standingByUser.keySet()) {
      if (!enumeratedSubjects.contains(standingSubject)) {
        record(gapSubjects, ReconciliationGapClass.STANDING_WITHOUT_ENUMERATED_IDENTITY, standingSubject);
      }
    }

    Map<ReconciliationGapClass, Long> gapCounts = new EnumMap<>(ReconciliationGapClass.class);
    long incompleteShortfall = incompleteTraversalShortfall(view.totalCount());
    for (ReconciliationGapClass gapClass : ReconciliationGapClass.values()) {
      long count =
          gapClass == ReconciliationGapClass.INCOMPLETE_ENUMERATION_TRAVERSAL
              ? incompleteShortfall
              : gapSubjects.get(gapClass).size();
      if (count > 0) {
        gapCounts.put(gapClass, count);
        telemetry.reconciliationGap(gapClass.label(), count);
      }
    }

    ReconciliationReport report =
        new ReconciliationReport(view.totalCount(), standingByUser.size(), gapCounts, capSamples(gapSubjects));
    telemetry.reconciliationSummary(report.enumeratedIdentities(), report.standingRows(), report.totalGaps());
    return report;
  }

  private Map<UUID, String> loadStanding() {
    List<Map<String, Object>> rows =
        jdbc.sql(
                "SELECT user_id, standing FROM account_lifecycle.account_standing"
                    + " ORDER BY user_id LIMIT ?")
            .param(bounds.maxIdentities() + 1)
            .query()
            .listOfRows();
    if (rows.size() > bounds.maxIdentities()) {
      throw new EnumerationValidationException(
          EnumerationValidationException.Kind.POPULATION_BOUND_EXCEEDED,
          "the standing population exceeded the bounded reconciliation limit");
    }
    Map<UUID, String> byUser = new HashMap<>(rows.size() * 2);
    for (Map<String, Object> row : rows) {
      byUser.put(UUID.fromString(row.get("user_id").toString()), row.get("standing").toString());
    }
    return byUser;
  }

  /** {@code > 0} when a completed batch enumerated more identities than the current traversal yields. */
  private long incompleteTraversalShortfall(long currentTotal) {
    long completedMax =
        jdbc.sql(
                "SELECT coalesce(max(total_identities), 0)"
                    + " FROM account_lifecycle.account_initialization_checkpoint WHERE status = 'completed'")
            .query(Long.class)
            .single();
    return Math.max(0, completedMax - currentTotal);
  }

  private static void record(Map<ReconciliationGapClass, List<UUID>> sink, ReconciliationGapClass gapClass, UUID subject) {
    sink.get(gapClass).add(subject);
  }

  private static Map<ReconciliationGapClass, List<UUID>> capSamples(Map<ReconciliationGapClass, List<UUID>> raw) {
    Map<ReconciliationGapClass, List<UUID>> capped = new EnumMap<>(ReconciliationGapClass.class);
    raw.forEach(
        (gapClass, subjects) -> {
          if (!subjects.isEmpty()) {
            capped.put(gapClass, List.copyOf(subjects.subList(0, Math.min(50, subjects.size()))));
          }
        });
    return capped;
  }
}
