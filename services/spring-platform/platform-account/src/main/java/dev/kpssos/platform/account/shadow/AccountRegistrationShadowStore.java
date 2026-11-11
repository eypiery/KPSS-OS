package dev.kpssos.platform.account.shadow;

import java.util.UUID;

/**
 * The W2-D persistence port. Deliberately narrow: consume one validated registration event
 * (business effect + durable receipt in one transaction) and read back the receipt. No raw
 * standing DML, no transition authority, no receipt mutation/deletion.
 */
public interface AccountRegistrationShadowStore {

  /**
   * Consume one validated {@code account.registered} event: in ONE Account Lifecycle
   * transaction apply {@code bootstrap_active_standing} (the accepted W2-B primitive —
   * anti-resurrection lives there) and record the {@code (consumer, event_id)} receipt AFTER
   * the effect. Idempotent for a redelivered {@code event_id} ({@link ShadowConsumeOutcome#DUPLICATE}).
   */
  ShadowConsumeOutcome consume(ShadowConsumerName consumer, UUID eventId, UUID userId, String reason);

  /**
   * Payload-bound consumption (Wave 2 gap S5 — {@code W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING}):
   * the receipt records {@code payloadDigest} (SHA-256 hex of the canonical envelope), and a
   * replay of an already receipted {@code event_id} whose digest or user id differs is refused
   * with {@link RegistrationReceiptConflictException} — never acknowledged as a duplicate.
   *
   * <p>The default delegates to the digest-unaware call (a test double); the PostgreSQL adapter
   * overrides it with the digest-bound database path.
   */
  default ShadowConsumeOutcome consume(
      ShadowConsumerName consumer, UUID eventId, UUID userId, String reason, String payloadDigest) {
    return consume(consumer, eventId, userId, reason);
  }

  boolean hasReceipt(ShadowConsumerName consumer, UUID eventId);

  long receiptCount(ShadowConsumerName consumer);
}
