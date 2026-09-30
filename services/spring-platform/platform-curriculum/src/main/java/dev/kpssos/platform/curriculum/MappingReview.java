package dev.kpssos.platform.curriculum;

import java.time.Instant;
import java.util.UUID;

/**
 * One append-only human review record for a mapping artifact. {@code curriculumTopicId == null} is an
 * artifact-level decision ({@link ReviewDecision#APPROVED} / {@link ReviewDecision#REJECTED}); a
 * non-null topic id is a topic-level {@link ReviewDecision#RESOLVED} decision. {@code reviewerId} is
 * the reviewer Supabase Auth {@code sub} as a plain UUID — never a foreign key, never a new identity
 * model. The record is audit evidence: it is written once and never changed.
 */
public record MappingReview(
    UUID id, UUID mappingId, UUID curriculumTopicId, ReviewDecision decision, UUID reviewerId, Instant reviewedAt, String note) {

  private static final UUID NIL = new UUID(0L, 0L);

  public MappingReview {
    if (id == null) throw new IllegalArgumentException("id is required");
    if (mappingId == null) throw new IllegalArgumentException("mappingId is required");
    if (decision == null) throw new IllegalArgumentException("decision is required");
    if (reviewerId == null || NIL.equals(reviewerId)) throw new IllegalArgumentException("reviewerId is required");
    if (reviewedAt == null) throw new IllegalArgumentException("reviewedAt is required");
    if (note != null && note.length() > 2000) throw new IllegalArgumentException("note is too long");
    boolean topicLevel = curriculumTopicId != null;
    if (topicLevel && decision != ReviewDecision.RESOLVED) {
      throw new IllegalArgumentException("a topic-level review must be a RESOLVED decision");
    }
    if (!topicLevel && decision == ReviewDecision.RESOLVED) {
      throw new IllegalArgumentException("RESOLVED is a topic-level decision and needs a topic");
    }
  }
}
