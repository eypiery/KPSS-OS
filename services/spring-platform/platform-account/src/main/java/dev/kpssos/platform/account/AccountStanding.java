package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.time.Instant;
import java.util.UUID;

/**
 * The current application-level standing of one account (§FTA6 / §M12.1).
 *
 * <p>{@code userId} is the Supabase Auth {@code sub} as a plain UUID value — the identity
 * authority stays Supabase Auth (§FTA7); this is never a foreign key. {@code standing} reuses
 * the generated neutral wire enum ({@code dev.kpssos.contracts.generated.AccountStandingState})
 * — this context defines no second copy of the standing vocabulary.
 *
 * <p>{@code statusVersion} is the single monotonic per-account standing/status sequence
 * (§C9 {@code aggregate_version} / §C10 {@code stream_sequence} / §FTA41 "status version").
 * It is the durable source for the {@code aggregateVersion} field of
 * {@code account.status.changed} events — one clock, never negative.
 */
public record AccountStanding(
    UUID userId,
    AccountStandingState standing,
    long statusVersion,
    Instant createdAt,
    Instant updatedAt) {

  public AccountStanding {
    if (userId == null || standing == null) {
      throw new IllegalArgumentException("AccountStanding requires userId and standing");
    }
    if (statusVersion < 0) {
      throw new IllegalArgumentException("statusVersion must not be negative");
    }
  }
}
