package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.util.Objects;
import java.util.UUID;

/**
 * {@link AccountStaffAuthority} over the Account-Lifecycle-owned staff allow-list (V008) and the actor's OWN account: an
 * identity is authorized exactly while
 *
 * <ul>
 *   <li>its allow-list entry is {@code active}, AND
 *   <li>its own account standing (the allow-list key and {@code account_standing.user_id} are the same canonical
 *       {@code sub} UUID) exists and is {@code active} — a {@code suspended}, {@code pending_deletion} or
 *       {@code terminated} staff account holds no staff power, AND
 *   <li>its own account carries no {@code global_lock} (W2-OWN-2, decided 2026-11-11 by delegated owner authority: a
 *       global lock refuses every authenticated action of the locked account, staff commands included).
 * </ul>
 *
 * <p>Fail closed: a staff principal with no account standing row is {@link StaffAuthorityDecision#NOT_AUTHORIZED}. The
 * database applies the identical rule inside every staff primitive (V014 {@code active_staff_principal}, SQLSTATE
 * {@code AS009}). No email, no role claim, no {@code app_metadata}; the canonical {@code sub} UUID only.
 * Composition-absent (not a Spring bean).
 */
public final class AllowlistAccountStaffAuthority implements AccountStaffAuthority {

  private final StaffAllowlistRepository allowlist;
  private final AccountStandingRepository accounts;

  public AllowlistAccountStaffAuthority(StaffAllowlistRepository allowlist, AccountStandingRepository accounts) {
    this.allowlist = Objects.requireNonNull(allowlist);
    this.accounts = Objects.requireNonNull(accounts);
  }

  @Override
  public StaffAuthorityDecision resolve(UUID actorUserId) {
    if (actorUserId == null) {
      return StaffAuthorityDecision.INDETERMINATE;
    }
    boolean activeOnAllowlist =
        allowlist
            .findByUserId(actorUserId)
            .filter(entry -> actorUserId.equals(entry.userId()))
            .map(entry -> entry.standing() == StaffAllowlistStanding.ACTIVE)
            .orElse(false);
    if (!activeOnAllowlist) {
      return StaffAuthorityDecision.NOT_AUTHORIZED;
    }
    boolean ownAccountActive =
        accounts
            .findByUserId(actorUserId)
            .filter(standing -> actorUserId.equals(standing.userId()))
            .map(standing -> standing.standing() == AccountStandingState.Active)
            .orElse(false);
    if (!ownAccountActive || accounts.isGloballyLocked(actorUserId)) {
      return StaffAuthorityDecision.NOT_AUTHORIZED;
    }
    return StaffAuthorityDecision.AUTHORIZED;
  }
}
