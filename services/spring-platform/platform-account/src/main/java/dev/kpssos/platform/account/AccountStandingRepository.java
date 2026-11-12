package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The Account Lifecycle persistence port. Deliberately NARROW (Wave 2 W2-B — provisioning
 * only). There is no generic {@code save(anyStanding)}, no unconditional {@code upsert
 * active}, no {@code delete} — a primitive that could defeat a later lifecycle / deletion
 * invariant is not exposed.
 */
public interface AccountStandingRepository {

  /** The account's current standing, or empty when no row exists yet. */
  Optional<AccountStanding> findByUserId(UUID userId);

  /**
   * Whether the account currently carries the platform-global {@code global_lock} restriction (W2-OWN-2, decided
   * 2026-11-11 by delegated owner authority: every authenticated action of a locked account is refused). A read only —
   * restrictions are changed exclusively through the {@code restriction} package. A store failure propagates (callers
   * fail closed); an account with no restriction row is not locked.
   */
  boolean isGloballyLocked(UUID userId);

  /**
   * Fail-closed baseline insert: create an {@code active} standing at {@code status_version
   * 0} plus its first immutable transition row, atomically. If a row ALREADY exists for
   * {@code userId} this is a <b>no-op that preserves the existing standing</b> — a
   * {@code pending_deletion} or {@code terminated} account is NEVER silently recreated as
   * {@code active} (anti-resurrection invariant, §M12.5 / risk R14). Returns the resulting
   * standing (existing or freshly created).
   *
   * <p>This is NOT a Supabase Auth enumeration or backfill (Stage 3). It exists so the
   * context can be exercised with synthetic identities and so the conflict semantics are
   * proven fail-closed now.
   */
  AccountStanding bootstrapActive(UUID userId, String reason);

  /**
   * Technical, expected-version (CAS) standing transition for the admin suspend / reactivate edges.
   * Since V014 the database enforces the W2-OWN-1 matrix (decided 2026-11-11 by delegated owner
   * authority) and this generic primitive performs ONLY {@code active <-> suspended}; every other
   * request is refused with {@link IllegalAccountStandingTransitionException} and nothing is written.
   * The deletion request, its cancellation and termination have dedicated primitives
   * ({@code deletion} package). Atomically:
   *
   * <ul>
   *   <li>requires {@code expectedVersion == } the current durable {@code status_version}
   *       (else {@link StaleAccountStandingVersionException} — the newer standing is never
   *       overwritten);
   *   <li>advances the standing to {@code newStanding} at {@code expectedVersion + 1};
   *   <li>appends one immutable transition row (previous, new, new version, reason);
   *   <li>all in ONE local transaction.
   * </ul>
   */
  AccountStanding applyTransition(
      UUID userId, long expectedVersion, AccountStandingState newStanding, String reason);

  /** The append-only transition history for an account, oldest first. */
  List<AccountStandingTransition> transitionsFor(UUID userId);
}
