package dev.kpssos.platform.knowledgeengine.shadow;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The consumer's durable state (V018) behind the SECURITY DEFINER write paths. {@link #claim}, {@link #recordApplied}
 * and {@link #recordIncident} run inside the caller's transaction on the Knowledge Engine runtime DataSource — the
 * same transaction that applies the fact — so the apply, its receipt and the cursor advance (or the incident and the
 * halt) commit together or not at all.
 */
public interface KeShadowStore {

  /** A receipted fact (identity and digest only). */
  record Receipt(UUID eventId, long sequence, String op, String payloadDigest) {}

  /** What one applied fact records. */
  record AppliedFact(
      long sequence, UUID eventId, String op, String payloadDigest, int verifiedEffects, int mintedVersions, boolean actorUnresolved, Instant occurredAt) {}

  /** What one incident records (keys, codes and digests only — never row values or bodies). */
  record IncidentRecord(KeShadowIncidentKind kind, Long sequence, UUID eventId, String op, String detail, List<String> rowIds, String payloadDigest) {
    public IncidentRecord {
      rowIds = rowIds == null ? List.of() : List.copyOf(rowIds);
    }
  }

  /**
   * Opens the stream at the latest completed backfill watermark, or rebases it onto a newer completed backfill (in its
   * own transaction when the caller holds none).
   *
   * @throws KeShadowNotReadyException when a backfill is in progress, none completed, or a rebase would move back
   */
  KeShadowCursor open(ShadowConsumerName consumer, String streamKey);

  /**
   * Locks and reads the cursor row for the rest of the caller's transaction.
   *
   * @throws KeShadowNotReadyException when a backfill run is in progress, or a completed run newer than the stream's base
   *     run exists (the stream must be re-opened / rebased first)
   */
  KeShadowCursor claim(ShadowConsumerName consumer, String streamKey);

  /** The cursor row, without a lock. */
  Optional<KeShadowCursor> find(ShadowConsumerName consumer, String streamKey);

  Optional<Receipt> receiptByEventId(ShadowConsumerName consumer, UUID eventId);

  Optional<Receipt> receiptBySequence(ShadowConsumerName consumer, String streamKey, long sequence);

  /** True iff an incident of {@code kind} was already persisted for this backbone event id. */
  boolean incidentRecorded(ShadowConsumerName consumer, UUID eventId, KeShadowIncidentKind kind);

  /**
   * Writes the receipt and advances the cursor to {@code fact.sequence()} (which must be applied + 1).
   *
   * @throws KeShadowNotReadyException under the same backfill conditions as {@link #claim} (the caller's transaction,
   *     the apply included, must roll back)
   */
  void recordApplied(ShadowConsumerName consumer, String streamKey, AppliedFact fact);

  /** Persists the incident and halts the stream; returns the incident id. */
  UUID recordIncident(ShadowConsumerName consumer, String streamKey, IncidentRecord incident);
}
