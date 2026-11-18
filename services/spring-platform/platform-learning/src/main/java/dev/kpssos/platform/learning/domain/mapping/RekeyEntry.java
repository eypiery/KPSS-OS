package dev.kpssos.platform.learning.domain.mapping;

import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * W7-D2 — the planner's verdict on one legacy row. {@code topicKey} is the topic reference the row was routed through
 * (for a {@code yanlis} item: its wrong answer's topic), or {@code null} when none exists. Exactly one of
 * {@code outcome} (the row reached topic resolution) and {@code note} (it did not) is non-null. {@code conceptIds} is
 * the sorted target set ({@code SPLIT_1_N}: every replica; empty for blocked / quarantined rows).
 * {@code subjectMismatch} flags a row whose own subject column differs from the topic's canonical subject; it never
 * changes the class (topic keys are globally unique, C12).
 */
public record RekeyEntry(
    RekeyDataset dataset,
    UUID userId,
    String legacyRef,
    String topicKey,
    RekeyClass rekeyClass,
    List<UUID> conceptIds,
    TopicResolutionOutcome outcome,
    RekeyNote note,
    boolean subjectMismatch) {

  public RekeyEntry {
    Objects.requireNonNull(dataset, "dataset");
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(legacyRef, "legacyRef");
    Objects.requireNonNull(rekeyClass, "rekeyClass");
    conceptIds = List.copyOf(conceptIds);
    if ((outcome == null) == (note == null)) {
      throw new IllegalArgumentException("exactly one of outcome and note is set");
    }
  }
}
