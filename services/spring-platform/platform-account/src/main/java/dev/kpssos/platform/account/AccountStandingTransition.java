package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.time.Instant;
import java.util.UUID;

/**
 * One immutable audited standing transition (§M12.1 "immutable audited transitions").
 *
 * <p>Persisted append-only in {@code account_lifecycle.account_standing_transition}: the
 * runtime role has {@code SELECT} + {@code INSERT} only, and a trigger rejects
 * {@code UPDATE} / {@code DELETE}. {@code previousStanding} is {@code null} for the first
 * transition of an account. {@code reason} is a short technical marker (e.g.
 * {@code "bootstrap"}) — NOT free-form business metadata, NOT an actor/profile field.
 */
public record AccountStandingTransition(
    UUID transitionId,
    UUID userId,
    AccountStandingState previousStanding,
    AccountStandingState newStanding,
    long statusVersion,
    String reason,
    Instant occurredAt) {

  public AccountStandingTransition {
    if (userId == null || newStanding == null || reason == null || reason.isBlank()) {
      throw new IllegalArgumentException("AccountStandingTransition requires userId, newStanding and a reason");
    }
    if (statusVersion < 0) {
      throw new IllegalArgumentException("statusVersion must not be negative");
    }
  }
}
