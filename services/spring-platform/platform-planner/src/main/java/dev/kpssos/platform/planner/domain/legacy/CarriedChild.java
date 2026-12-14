package dev.kpssos.platform.planner.domain.legacy;

import java.util.Objects;

/**
 * W8-D — one child row a legacy move INSERTs into the next day (its {@code id}, timestamps and {@code user_id} are
 * DB-assigned, so they are not part of the plan). {@code status} is always {@code bekliyor}; {@code completed_at} and
 * {@code cancel_note} are NULL. Immutable.
 */
public record CarriedChild(
    String carriedFromTaskId,
    String subjectKey,
    String topicKey,
    String type,
    String title,
    Integer targetQuestions,
    int carryCount,
    int sortOrder) {

  /** The status every inserted child has. */
  public static final String STATUS = LegacyCarryDecision.STATUS_BEKLIYOR;

  public CarriedChild {
    Objects.requireNonNull(carriedFromTaskId, "carriedFromTaskId");
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(title, "title");
  }

  public String status() {
    return STATUS;
  }
}
