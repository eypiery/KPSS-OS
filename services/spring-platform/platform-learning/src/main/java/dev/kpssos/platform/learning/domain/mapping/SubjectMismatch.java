package dev.kpssos.platform.learning.domain.mapping;

import java.util.List;

/**
 * W7-D2 — subject/topic mismatches, keyed by topic: rows routed through {@code topicKey} whose own subject column is not
 * the topic's canonical subject. {@code observedSubjectIds} (distinct, sorted) are the raw values seen; {@code refs}
 * (sorted) name each row as {@code DATASET:legacyRef}.
 */
public record SubjectMismatch(
    String topicKey, String expectedSubjectKey, List<String> observedSubjectIds, List<String> refs) {

  public SubjectMismatch {
    observedSubjectIds = List.copyOf(observedSubjectIds);
    refs = List.copyOf(refs);
  }
}
