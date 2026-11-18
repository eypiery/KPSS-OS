package dev.kpssos.platform.learning.domain.sr;

import java.time.LocalDate;
import java.util.Objects;

/**
 * W7-D2 — the merged forgetting clock of one {@code (userId, conceptId)}, before a store adds origin, mapping, curriculum
 * version and watermark (WAVE7_EXECUTION_BRIEF §2 T2 item 4).
 *
 * <p>Shape rules (checked here, mirroring the V019 CHECKs of T2): {@code currentStep} is a ladder step and non-null iff
 * the status is {@code ACTIVE} or {@code GRADUATED} ({@code GRADUATED} is always step 30); {@code nextReviewDate} is
 * non-null iff {@code ACTIVE}.
 */
public record GlobalSrStateDraft(
    GlobalSrKey key,
    ScheduleStatus scheduleStatus,
    Integer currentStep,
    LocalDate nextReviewDate,
    int lapseCount,
    String mergePolicyId) {

  public static final String SCHEDULER_MODEL = "ladder-v1";

  public GlobalSrStateDraft {
    Objects.requireNonNull(key, "key");
    Objects.requireNonNull(scheduleStatus, "scheduleStatus");
    Objects.requireNonNull(mergePolicyId, "mergePolicyId");
    switch (scheduleStatus) {
      case ACTIVE -> {
        if (currentStep == null || !LegacySrValues.isLadderStep(currentStep) || nextReviewDate == null) {
          throw new IllegalArgumentException("an ACTIVE state needs a ladder step and a due date");
        }
      }
      case GRADUATED -> {
        if (currentStep == null || currentStep != LegacySrValues.GRADUATED_STEP || nextReviewDate != null) {
          throw new IllegalArgumentException("a GRADUATED state is step 30 with no due date");
        }
      }
      case HISTORICAL_ONLY -> {
        if (currentStep != null || nextReviewDate != null) {
          throw new IllegalArgumentException("a HISTORICAL_ONLY state has no step and no due date");
        }
      }
    }
  }
}
