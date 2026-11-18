package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Global SR state: one forgetting clock per {@code (user, concept)} ({@code learning.global_sr_state},
 * WAVE7_EXECUTION_BRIEF §2 T2 item 4, D-W7-9). No Preparation key (T8), no aggregate version (C36). Implemented by
 * W7-E.
 */
public interface GlobalSrStore {

  enum ScheduleStatus {
    ACTIVE,
    GRADUATED,
    HISTORICAL_ONLY
  }

  /** The only scheduler model in Wave 7. */
  String LADDER_V1 = "ladder-v1";

  /**
   * One state. {@code nextReviewDate} is non-null iff {@code ACTIVE} (UTC calendar date, C17); {@code currentStep} is on
   * the ladder (1/3/7/14/30) and null for {@code HISTORICAL_ONLY}.
   */
  record GlobalSrRow(
      UUID userId,
      UUID conceptId,
      ScheduleStatus status,
      Integer currentStep,
      LocalDate nextReviewDate,
      int lapseCount,
      String schedulerModel,
      LearningOrigin origin,
      Instant migratedAt,
      String mergePolicyId,
      UUID mappingId,
      UUID curriculumVersionId,
      String sourceWatermarkJson,
      Instant updatedAt) {
    public GlobalSrRow {
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(conceptId, "conceptId");
      Objects.requireNonNull(status, "status");
      if (currentStep != null && !java.util.List.of(1, 3, 7, 14, 30).contains(currentStep)) {
        throw new IllegalArgumentException("currentStep is on the ladder");
      }
      if (status == ScheduleStatus.HISTORICAL_ONLY && currentStep != null) {
        throw new IllegalArgumentException("a HISTORICAL_ONLY state has no step");
      }
      if ((status == ScheduleStatus.ACTIVE) != (nextReviewDate != null)) {
        throw new IllegalArgumentException("nextReviewDate is present iff ACTIVE");
      }
      if (!LADDER_V1.equals(schedulerModel)) {
        throw new IllegalArgumentException("schedulerModel is " + LADDER_V1);
      }
      StoreValues.provenance(origin, migratedAt);
      StoreValues.token(mergePolicyId, 64, "mergePolicyId");
      Objects.requireNonNull(mappingId, "mappingId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(sourceWatermarkJson, "sourceWatermarkJson");
      Objects.requireNonNull(updatedAt, "updatedAt");
    }
  }

  /** Inserts or replaces the state of {@code (row.userId(), row.conceptId())}. */
  void upsert(GlobalSrRow row);

  Optional<GlobalSrRow> find(UUID userId, UUID conceptId);

  /** Removes a state; {@code true} iff a row was removed. */
  boolean delete(UUID userId, UUID conceptId);
}
