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
 * {@code "bootstrap"}) — NOT free-form business metadata, NOT a profile field.
 *
 * <p>{@code actorReference} (V014) is the audited actor of the transitions whose actor the database itself establishes:
 * {@code "user:<sub>"} (the account owner: deletion request / cancellation), {@code "staff:<sub>"} (explicit staff
 * termination) or {@code "system"} (termination after the grace window). It is {@code null} for historical rows and for
 * the generic admin primitive, whose caller is authorized outside the database.
 */
public record AccountStandingTransition(
    UUID transitionId,
    UUID userId,
    AccountStandingState previousStanding,
    AccountStandingState newStanding,
    long statusVersion,
    String reason,
    Instant occurredAt,
    String actorReference) {

  /** A transition without a database-established actor (historical rows, the generic admin primitive). */
  public AccountStandingTransition(
      UUID transitionId,
      UUID userId,
      AccountStandingState previousStanding,
      AccountStandingState newStanding,
      long statusVersion,
      String reason,
      Instant occurredAt) {
    this(transitionId, userId, previousStanding, newStanding, statusVersion, reason, occurredAt, null);
  }

  public AccountStandingTransition {
    if (userId == null || newStanding == null || reason == null || reason.isBlank()) {
      throw new IllegalArgumentException("AccountStandingTransition requires userId, newStanding and a reason");
    }
    if (statusVersion < 0) {
      throw new IllegalArgumentException("statusVersion must not be negative");
    }
  }
}
