package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The append-only SR merge audit ({@code learning.sr_merge_audit} + {@code learning.sr_merge_contributor},
 * WAVE7_EXECUTION_BRIEF §2 T2 item 4): one audit per merge of a {@code (user, concept)}, one contributor row per
 * contributing legacy {@code sr_items} id with its raw {@code ref_type} (§M20.2 explicit provenance). Implemented by
 * W7-E.
 */
public interface SrMergeAuditStore {

  enum Disposition {
    ANCHOR,
    FOLDED,
    HISTORICAL,
    UNREPRESENTABLE,
    UNMAPPED
  }

  record SrMergeAuditRow(
      UUID auditId,
      UUID userId,
      UUID conceptId,
      String mergePolicyId,
      UUID mappingId,
      UUID curriculumVersionId,
      String sourceWatermarkJson,
      LearningOrigin origin,
      Instant migratedAt,
      Instant recordedAt) {
    public SrMergeAuditRow {
      Objects.requireNonNull(auditId, "auditId");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(conceptId, "conceptId");
      StoreValues.token(mergePolicyId, 64, "mergePolicyId");
      Objects.requireNonNull(mappingId, "mappingId");
      Objects.requireNonNull(curriculumVersionId, "curriculumVersionId");
      Objects.requireNonNull(sourceWatermarkJson, "sourceWatermarkJson");
      StoreValues.provenance(origin, migratedAt);
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /** One contributor; {@code refType} is the raw legacy value (0-24 code points, empty and unknown values included). */
  record SrMergeContributorRow(UUID auditId, UUID srItemId, String refType, Disposition disposition, Instant recordedAt) {
    public SrMergeContributorRow {
      Objects.requireNonNull(auditId, "auditId");
      Objects.requireNonNull(srItemId, "srItemId");
      StoreValues.code(refType, 24, "refType");
      Objects.requireNonNull(disposition, "disposition");
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /** Appends one audit with all of its contributors, in one transaction. */
  void append(SrMergeAuditRow audit, List<SrMergeContributorRow> contributors);

  /** The audits of one {@code (user, concept)}, oldest first. */
  List<SrMergeAuditRow> audits(UUID userId, UUID conceptId);

  /** The contributors of one audit, ordered by {@code sr_item_id} text. */
  List<SrMergeContributorRow> contributors(UUID auditId);
}
