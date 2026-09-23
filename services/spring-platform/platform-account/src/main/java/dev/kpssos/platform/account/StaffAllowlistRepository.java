package dev.kpssos.platform.account;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * The Account Lifecycle staff allow-list persistence port (local, empty-mechanism — remediated
 * {@code STAGE6_STAFF_IDENTITY_MECHANISM_LOCAL_IMPLEMENTATION_PREPARATION.md}). Deliberately
 * narrow, mirroring {@link AccountStandingRepository} exactly: no generic {@code save}, no
 * unconditional upsert, no {@code delete} — revocation is a logical state transition, never a
 * physical row removal.
 *
 * <p>This is the reusable, Account-Lifecycle-owned delegated write capability itself — it
 * carries no Stage-6 name, exactly as {@code AccountStandingRepository} does not, even though
 * its only caller this round is Stage-6-scoped test code. A future Stage-6-specific
 * orchestration layer, if ever needed, would be a separate, appropriately Stage-6-named
 * <em>consumer</em> of this capability, mirroring the existing pattern one package below this
 * one where a Stage-6-scoped command surface consumes {@code AccountStandingRepository} without
 * that reusable repository itself carrying a Stage-6 name — not this interface itself.
 *
 * <p>Every successful {@link #grant} / {@link #revoke} call is atomically inseparable, in the
 * database, from exactly one immutable {@link StaffAllowlistTransition} row AND one
 * transactional outbox audit-intent row (the mandatory Security Audit recording) — see
 * {@code account_lifecycle.grant_staff_allowlist_standing} /
 * {@code account_lifecycle.revoke_staff_allowlist_standing} (V008). If the outbox insert cannot
 * commit, the entire mutation rolls back.
 */
public interface StaffAllowlistRepository {

  /** The identity's current allow-list entry, or empty when no row exists yet. */
  Optional<StaffAllowlistEntry> findByUserId(UUID userId);

  /**
   * Grant standing to {@code userId}. Atomic: entry row (active@0) + its first transition row +
   * its outbox audit-intent row, all in one call. If an entry already exists for {@code
   * userId} (any standing), it is returned <b>unchanged</b> — re-granting a previously revoked
   * entry is a separately authorized future capability, not performed here (no silent
   * reactivation).
   */
  StaffAllowlistEntry grant(UUID userId, String actorReference, String reason);

  /**
   * Technical, expected-version (CAS) revocation — the mechanism a future delegated-writer
   * orchestration layer builds on. Atomic: entry CAS to {@code revoked} + its transition row +
   * its outbox audit-intent row, all in one call. Throws {@link
   * StaleStaffAllowlistVersionException} if {@code expectedVersion} does not match the current
   * durable version (or no such entry exists) — the newer/current standing is never overwritten.
   */
  StaffAllowlistEntry revoke(UUID userId, long expectedVersion, String actorReference, String reason);

  /** The append-only transition history for an identity, oldest first. */
  List<StaffAllowlistTransition> transitionsFor(UUID userId);
}
