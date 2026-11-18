package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Append-only learning evidence ({@code learning.learning_evidence}, WAVE7_EXECUTION_BRIEF §2 T2 item 1 / T7). Evidence
 * is never updated or deleted: edits and deletes are new revisions. Implemented by W7-E (JDBC); used by the backfill
 * (W7-E) and the shadow applier (W7-F).
 */
public interface EvidenceStore {

  /**
   * One evidence revision. {@code occurredAt} is {@code null} when the legacy source date is {@code UNREPRESENTABLE}
   * (the token is kept in {@code provenanceJson}, T22 d).
   */
  record EvidenceRow(
      UUID evidenceId,
      UUID userId,
      UUID preparationId,
      EvidenceKind kind,
      String sourceRef,
      int sourceRevision,
      RevisionKind revisionKind,
      String legacyTopicKey,
      UUID curriculumTopicId,
      List<UUID> conceptIds,
      Instant occurredAt,
      LearningOrigin origin,
      Instant migratedAt,
      String provenanceJson,
      String payloadJson,
      String payloadSha256,
      Instant recordedAt) {

    public EvidenceRow {
      Objects.requireNonNull(evidenceId, "evidenceId");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(kind, "kind");
      StoreValues.token(sourceRef, 200, "sourceRef");
      Objects.requireNonNull(revisionKind, "revisionKind");
      if (sourceRevision < 1 || (revisionKind != RevisionKind.RECORDED && sourceRevision < 2)) {
        throw new IllegalArgumentException("revision 1 is always RECORDED; an edit or delete follows an earlier revision");
      }
      if (legacyTopicKey != null) {
        StoreValues.code(legacyTopicKey, 128, "legacyTopicKey");
      }
      conceptIds = conceptIds == null ? null : List.copyOf(conceptIds);
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(provenanceJson, "provenanceJson");
      Objects.requireNonNull(payloadJson, "payloadJson");
      StoreValues.sha256(payloadSha256, "payloadSha256");
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /**
   * Appends revisions in order, in one transaction. A row whose {@code (kind, sourceRef, sourceRevision)} already exists
   * with the same payload digest is skipped (idempotent re-run); one that exists with a different digest fails the call.
   *
   * @return the number of rows actually inserted
   */
  int append(List<EvidenceRow> rows);

  /** Every revision of one source ref, ascending by revision. */
  List<EvidenceRow> chain(EvidenceKind kind, String sourceRef);

  /** The latest revision of one source ref, if any. */
  Optional<EvidenceRow> latest(EvidenceKind kind, String sourceRef);
}
