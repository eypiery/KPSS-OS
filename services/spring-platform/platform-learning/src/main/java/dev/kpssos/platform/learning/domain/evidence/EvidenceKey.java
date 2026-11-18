package dev.kpssos.platform.learning.domain.evidence;

import java.util.Objects;

/**
 * W7-D1 — the identity of one evidence chain: {@code (evidence_kind, source_ref)}, where {@code source_ref} is the
 * legacy row id ({@code study_sessions.id}, {@code sr_reviews.id}, {@code wrong_answers.id}) as text. A chain's revisions
 * are keyed by {@code (evidence_kind, source_ref, source_revision)}, the {@code learning_evidence} UNIQUE key (T2 item 1).
 */
public record EvidenceKey(EvidenceKind kind, String sourceRef) {

  public EvidenceKey {
    Objects.requireNonNull(kind, "kind");
    Objects.requireNonNull(sourceRef, "sourceRef");
    if (sourceRef.isBlank()) throw new IllegalArgumentException("sourceRef must not be blank");
  }
}
