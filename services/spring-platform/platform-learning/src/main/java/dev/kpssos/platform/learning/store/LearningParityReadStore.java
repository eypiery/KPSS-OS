package dev.kpssos.platform.learning.store;

import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The reconciliation's Spring-side reads (W7-K; WAVE7_EXECUTION_BRIEF §2 T3 / T7 / T20). READ-ONLY: no method writes.
 * Implemented by W7-E over the runtime pool.
 */
public interface LearningParityReadStore {

  /** The latest revision of one live or retracted evidence ref. */
  record EvidenceRevisionView(String sourceRef, int sourceRevision, RevisionKind revisionKind, String payloadSha256) {
    public EvidenceRevisionView {
      Objects.requireNonNull(sourceRef, "sourceRef");
      Objects.requireNonNull(revisionKind, "revisionKind");
      StoreValues.sha256(payloadSha256, "payloadSha256");
    }
  }

  /** One topic's mirrored mastery values (T20 exact check) and its latest mastery-setting fact (T20 formula check). */
  record MirroredMastery(
      String topicKey, int masteryScore, String masteryComponentsSha256, boolean masteryCalculated, String masteryCause, Long masteryPosition) {
    public MirroredMastery {
      Objects.requireNonNull(topicKey, "topicKey");
    }
  }

  /** The concept-keyed partition of one {@code (user, concept)}: GLK row, SR state and every merge audit. */
  record ConceptPartition(
      Optional<GlkStore.GlkRow> glk,
      List<GlkStore.GlkContributorRow> currentContributors,
      Optional<GlobalSrStore.GlobalSrRow> sr,
      List<SrMergeAuditStore.SrMergeAuditRow> audits) {
    public ConceptPartition {
      Objects.requireNonNull(glk, "glk");
      currentContributors = List.copyOf(Objects.requireNonNull(currentContributors, "currentContributors"));
      Objects.requireNonNull(sr, "sr");
      audits = List.copyOf(Objects.requireNonNull(audits, "audits"));
    }
  }

  /**
   * One per-learner incident ({@code learning_parity_incident}), as the reconciliation reports it: ids and codes only.
   *
   * @param detailCode the leading code of the stored detail ({@code INVALID_ENVELOPE} for an invalid envelope filed as
   *     {@code INVALID_FACT}), or null when the detail does not start with a {@code CODE:} token; never the detail text
   */
  record IncidentView(UUID id, ShadowCursorStore.IncidentKind kind, Long streamPosition, UUID eventId, String eventType, String detailCode) {
    public IncidentView {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(kind, "kind");
    }
  }

  /**
   * One consumer-level incident ({@code learning_consumer_incident}, D-W7-F-incident-2): an invalid envelope that names
   * no learner, keyed by its backbone row. Ids, codes and digests only (never the detail text).
   */
  record ConsumerIncidentView(
      UUID id,
      ShadowCursorStore.ConsumerIncidentKind kind,
      UUID backboneEventId,
      long backboneAppendXid,
      String eventType,
      String payloadDigest) {
    public ConsumerIncidentView {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(kind, "kind");
      Objects.requireNonNull(backboneEventId, "backboneEventId");
    }
  }

  /** Per dataset: legacy ref -> canonical mirror {@code row_sha256} of the learner's mirrored rows. */
  Map<LearningDataset, Map<String, String>> mirrorChecksums(UUID userId);

  /** Per source ref of the learner in one evidence dataset: its LATEST revision (live or retracted). */
  Map<String, EvidenceRevisionView> latestEvidenceRevisions(UUID userId, EvidenceKind kind);

  /** The learner's refs in one evidence dataset whose latest revision is {@code retracted}. */
  Set<String> retractedRefs(UUID userId, EvidenceKind kind);

  /** The learner's cursor ({@code applied_sequence}, {@code status}), if open. */
  Optional<ShadowCursorStore.CursorRow> learnerCursor(String consumerName, UUID userId);

  /** One per-learner incident by id (the cursor's {@code halted_incident_id}), if it exists. */
  Optional<IncidentView> incident(UUID incidentId);

  /** How many consumer-level incidents the consumer has recorded (D-W7-F-incident-2). */
  long consumerIncidentCount(String consumerName);

  /**
   * The consumer's consumer-level incidents in backbone order ({@code backbone_append_xid}, then {@code
   * backbone_event_id}), at most {@code limit} (1..1000).
   */
  List<ConsumerIncidentView> consumerIncidents(String consumerName, int limit);

  /** The learner's most recent checkpoint of any status (with its rejection reason), if any. */
  Optional<BackfillCheckpointStore.CheckpointRow> latestCheckpoint(UUID userId);

  /** The learner's topic-level completion set: legacy topic key -> {@code is_completed}, over every Preparation row. */
  Map<String, Boolean> topicCompletion(UUID userId);

  /** The learner's mirrored mastery values, keyed by legacy topic key. */
  Map<String, MirroredMastery> mirroredMastery(UUID userId);

  /**
   * Per legacy topic key: the highest {@code learning_fact_stream} position of an applied fact that affects the topic
   * (pre-image or post-image, {@code learning_shadow_receipt.affected_topic_keys}; T20).
   */
  Map<String, Long> highestAffectingPositions(String consumerName, UUID userId);

  /** The concepts that hold any concept-keyed state (GLK, SR state or merge audit) for the learner. */
  Set<UUID> conceptsWithState(UUID userId);

  /** The concept-keyed partition of one {@code (user, concept)}, incl. the GLK row's current contributors. */
  ConceptPartition conceptPartition(UUID userId, UUID conceptId);

  /** The learner's {@code preparation_concept_progress} rows, ordered by Preparation then concept id text. */
  List<PreparationProgressStore.ConceptProgressRow> conceptProgress(UUID userId);
}
