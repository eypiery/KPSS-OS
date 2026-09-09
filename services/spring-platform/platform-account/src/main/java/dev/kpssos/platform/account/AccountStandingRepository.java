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
   * Technical, expected-version (CAS) standing transition — the mechanism a later stage's
   * domain command will build on; W2-B exposes it only to prove version + audit integrity.
   * It does NOT validate which transitions are allowed (the state-machine matrix stays an
   * OPEN domain rule) — it records what it is told, atomically:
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
