package dev.kpssos.platform.planner.domain.legacy;

import java.util.Comparator;
import java.util.Locale;
import java.util.Objects;

/**
 * W8-D — the legacy {@code tasks} columns the carry-over and rest-day moves read (planner-api
 * {@code postgres-planner-repository.ts} {@code carryOverPendingTasks} / {@code declareRestDay} SELECTs). Raw values:
 * free text raw, {@code type} / {@code status} open strings. Immutable.
 */
public record LegacyTaskRow(
    String id,
    String subjectKey,
    String topicKey,
    String type,
    String title,
    Integer targetQuestions,
    String status,
    int carryCount,
    int sortOrder) {

  /**
   * The legacy {@code ORDER BY sort_order ASC, id ASC}. PostgreSQL orders {@code uuid} by its 16 bytes, which for the
   * canonical text form equals the order of the lowercase hex string (not {@link java.util.UUID#compareTo}, which is
   * signed).
   */
  public static final Comparator<LegacyTaskRow> LEGACY_ORDER =
      Comparator.comparingInt(LegacyTaskRow::sortOrder).thenComparing(r -> r.id().toLowerCase(Locale.ROOT));

  public LegacyTaskRow {
    Objects.requireNonNull(id, "id");
    Objects.requireNonNull(type, "type");
    Objects.requireNonNull(title, "title");
    Objects.requireNonNull(status, "status");
  }
}
