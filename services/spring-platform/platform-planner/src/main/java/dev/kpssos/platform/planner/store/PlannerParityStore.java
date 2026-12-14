package dev.kpssos.platform.planner.store;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The §M33 Planner reconciliation's persistence (WAVE8_EXECUTION_BRIEF §2 T2 item 7, T12, §4 W8-K): the append-only
 * parity report, written ONLY through {@code planner_record_parity_report}, plus the reads the reconciliation needs of the
 * shadow evidence (incidents and receipts), which the runtime role may only SELECT. Implemented by W8-E; used by W8-K's
 * {@code PlannerParityCli} (which sees ports and stores only).
 */
public interface PlannerParityStore {

  enum ParityVerdict {
    CLEAN,
    DRIFT,
    /** Zero compared learners — never reported as CLEAN. */
    NO_COMPARABLE_LEARNERS
  }

  /** One reconciliation report; never CLEAN over zero compared learners (V020 CHECK, mirrored here). */
  record ParityReport(ParityVerdict verdict, int comparedCount, int notComparedCount, int driftCount, String summaryJson, String artifactSha256) {
    public ParityReport {
      Objects.requireNonNull(verdict, "verdict");
      if (comparedCount < 0 || notComparedCount < 0 || driftCount < 0) {
        throw new IllegalArgumentException("counts are never negative");
      }
      if ((verdict == ParityVerdict.NO_COMPARABLE_LEARNERS) != (comparedCount == 0)) {
        throw new IllegalArgumentException("NO_COMPARABLE_LEARNERS iff zero learners were compared");
      }
      if ((verdict == ParityVerdict.DRIFT) != (driftCount > 0)) {
        throw new IllegalArgumentException("DRIFT iff at least one drift");
      }
      Objects.requireNonNull(summaryJson, "summaryJson");
      if (artifactSha256 != null) {
        PlannerLegacyValues.requireSha256(artifactSha256, "artifactSha256");
      }
    }
  }

  /** A recorded report row. */
  record ReportRow(UUID id, ParityReport report, Instant recordedAt) {
    public ReportRow {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(report, "report");
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /** A recorded incident (keys, codes and digests only). */
  record IncidentRow(
      UUID id,
      String consumerName,
      UUID userId,
      PlannerShadowCursorStore.IncidentKind kind,
      Long streamPosition,
      UUID eventId,
      String eventType,
      String detail,
      List<String> refs,
      String payloadDigest,
      Instant recordedAt) {
    public IncidentRow {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(consumerName, "consumerName");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(kind, "kind");
      refs = List.copyOf(Objects.requireNonNull(refs, "refs"));
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /** {@code planner_record_parity_report}: append one reconciliation report. */
  UUID recordParityReport(ParityReport report);

  /** Every report, oldest first. */
  List<ReportRow> reports();

  /** Every incident of one consumer, ordered by user id, then recorded time. */
  List<IncidentRow> incidentsOf(String consumerName);

  /** The number of receipts of one learner's stream for one consumer. */
  long receiptCount(String consumerName, UUID userId);
}
