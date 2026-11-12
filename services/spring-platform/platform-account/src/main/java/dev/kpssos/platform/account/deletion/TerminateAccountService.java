package dev.kpssos.platform.account.deletion;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountStaffAuthority;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.StaffPrincipals;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Objects;
import java.util.UUID;

/**
 * Termination — owner decision W2-OWN-1 (decided 2026-11-11 by delegated owner authority): {@code pending_deletion ->
 * terminated} ONLY, and only
 *
 * <ul>
 *   <li>by the {@link SystemPrincipal}, once the grace window has expired ({@link #terminateExpired},
 *       {@link #sweepExpired}) — the validated {@link AccountDeletionGracePeriod}, 30 days by default (owner decision
 *       W2-OWN-5, decided 2026-11-11 by delegated owner authority), measured from the audited request time; before it
 *       expires the system is refused with no write; or
 *   <li>by an authorized staff / admin principal, explicitly ({@link #terminateByStaff}) — a verified user whose
 *       {@code sub} is an active staff allow-list entry, never acting on its own account.
 * </ul>
 *
 * <p>{@code terminated} is final: there is no reactivation, and a terminated account is never the source of any
 * transition. There is no direct termination of an {@code active} / {@code suspended} account. Every refusal writes
 * nothing.
 *
 * <p><b>Idempotency.</b> Terminating an account that is already {@code terminated} answers
 * {@link Outcome#ALREADY_TERMINATED} with no write — including the loser of a concurrent double termination.
 *
 * <p><b>Composition-absent.</b> Not a Spring bean, no route, no scheduler: a later slice decides who runs the sweep.
 */
public final class TerminateAccountService {

  static final String SYSTEM_REASON = "terminate_account.grace_expired";
  static final String STAFF_REASON = "terminate_account.staff";

  public enum Outcome {
    TERMINATED,
    ALREADY_TERMINATED
  }

  public record Result(Outcome outcome, AccountStanding standing) {}

  private final AccountStandingRepository standingRepository;
  private final AccountTerminationStore terminationStore;
  private final AccountStaffAuthority staffAuthority;
  private final AccountDeletionGracePeriod gracePeriod;

  public TerminateAccountService(
      AccountStandingRepository standingRepository,
      AccountTerminationStore terminationStore,
      AccountStaffAuthority staffAuthority,
      AccountDeletionGracePeriod gracePeriod) {
    this.standingRepository = Objects.requireNonNull(standingRepository);
    this.terminationStore = Objects.requireNonNull(terminationStore);
    this.staffAuthority = Objects.requireNonNull(staffAuthority);
    this.gracePeriod = Objects.requireNonNull(gracePeriod);
  }

  /** The system path for ONE account whose grace window has expired. */
  public Result terminateExpired(Principal actor, UUID userId) {
    requireSystem(actor);
    requireUser(userId);
    return terminate(userId, current -> terminationStore.terminateExpired(userId, current.statusVersion(), SYSTEM_REASON, gracePeriod));
  }

  /**
   * The system sweep: terminates up to {@code limit} accounts whose grace window has expired. An account that a concurrent
   * actor changed in the meantime (cancelled, already terminated) is skipped, never forced.
   *
   * @return how many accounts this call terminated
   */
  public int sweepExpired(Principal actor, int limit) {
    requireSystem(actor);
    int terminated = 0;
    for (UUID userId : terminationStore.expiredPendingDeletions(gracePeriod, limit)) {
      try {
        if (terminateExpired(actor, userId).outcome() == Outcome.TERMINATED) {
          terminated++;
        }
      } catch (StaleAccountStandingVersionException | AccountTerminationNotAllowedException | AccountDeletionGraceWindowException raced) {
        // a concurrent cancellation / change won: skip this account, it is no longer an expired pending deletion
      }
    }
    return terminated;
  }

  /** The explicit staff / admin path. */
  public Result terminateByStaff(Principal actor, UUID userId) {
    requireUser(userId);
    UUID staff = StaffPrincipals.requireStaffActingOnAnother(staffAuthority, actor, userId);
    return terminate(userId, current -> terminationStore.terminateByStaff(userId, current.statusVersion(), staff, STAFF_REASON));
  }

  private interface Termination {
    AccountStanding apply(AccountStanding current);
  }

  private Result terminate(UUID userId, Termination termination) {
    AccountStanding current = currentStanding(userId);
    if (current.standing() == AccountStandingState.Terminated) {
      return new Result(Outcome.ALREADY_TERMINATED, current);
    }
    if (current.standing() != AccountStandingState.PendingDeletion) {
      throw new AccountTerminationNotAllowedException();
    }
    try {
      return new Result(Outcome.TERMINATED, termination.apply(current));
    } catch (StaleAccountStandingVersionException lostRace) {
      AccountStanding now = currentStanding(userId);
      if (now.standing() == AccountStandingState.Terminated) {
        return new Result(Outcome.ALREADY_TERMINATED, now);
      }
      throw lostRace;
    }
  }

  private static void requireSystem(Principal actor) {
    if (!(actor instanceof SystemPrincipal)) {
      throw new ForbiddenException("Access denied");
    }
  }

  private static void requireUser(UUID userId) {
    if (userId == null) {
      throw new ValidationException("userId is required");
    }
  }

  private AccountStanding currentStanding(UUID userId) {
    return standingRepository
        .findByUserId(userId)
        .filter(standing -> userId.equals(standing.userId()))
        .orElseThrow(() -> new NotFoundException("no account standing exists for this identity"));
  }
}
