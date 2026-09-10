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

  boolean hasReceipt(ShadowConsumerName consumer, UUID eventId);

  long receiptCount(ShadowConsumerName consumer);
}
