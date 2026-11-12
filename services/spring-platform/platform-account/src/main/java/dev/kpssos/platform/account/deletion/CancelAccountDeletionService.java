package dev.kpssos.platform.account.deletion;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.AccountStandingTransition;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * {@code CancelAccountDeletion} — owner decision W2-OWN-1 (decided 2026-11-11 by delegated owner authority): within the
 * grace window, the account owner may cancel an accepted deletion request; the account returns to the standing it had
 * BEFORE the request ({@code active} or {@code suspended}, taken from the immutable audit row of the request, never from
 * request input). The cancellation is its own audited transition and emits {@code account.status.changed} plus
 * {@code account.deletion_cancelled} in the same transaction. The grace window is the validated
 * {@link AccountDeletionGracePeriod} (W2-OWN-5, decided 2026-11-11 by delegated owner authority: 30 days by default); a
 * cancellation after it has expired is refused with no write.
 *
 * <p><b>Authorization.</b> Only a {@link UserPrincipal} acting on its own {@code sub}; anything else is refused BEFORE
 * anything is read or written. A {@code global_lock} refuses it (all authenticated actions of a locked account are refused).
 *
 * <p><b>Idempotency.</b> A repeated cancellation (the account is no longer pending and its LAST standing transition is
 * this cancellation) answers {@link Outcome#ALREADY_CANCELLED} without writing — including the loser of a concurrent
 * double cancellation, which observes the winner after its CAS fails. The {@code global_lock} check runs BEFORE that
 * short-circuit (and again before the lost-race answer), so a locked account is never answered "already cancelled".
 *
 * <p><b>Composition-absent.</b> Not a Spring bean, no route, no scheduler.
 */
public final class CancelAccountDeletionService {

  /** The bounded technical reason marker recorded on the transition row. */
  static final String REASON = "cancel_account_deletion.self";

  public enum Outcome {
    CANCELLED,
    ALREADY_CANCELLED
  }

  public record Result(Outcome outcome, AccountStanding standing) {}

  private final AccountStandingRepository standingRepository;
  private final AccountDeletionCancellationStore cancellationStore;
  private final AccountDeletionGracePeriod gracePeriod;

  public CancelAccountDeletionService(
      AccountStandingRepository standingRepository,
      AccountDeletionCancellationStore cancellationStore,
      AccountDeletionGracePeriod gracePeriod) {
    this.standingRepository = Objects.requireNonNull(standingRepository);
    this.cancellationStore = Objects.requireNonNull(cancellationStore);
    this.gracePeriod = Objects.requireNonNull(gracePeriod);
  }

  public Result cancel(Principal actor, UUID userId) {
    if (userId == null) {
      throw new ValidationException("userId is required");
    }
    if (!(actor instanceof UserPrincipal user) || !userId.equals(user.userId())) {
      throw new ForbiddenException("Access denied");
    }

    AccountStanding current = currentStanding(userId);
    refuseIfGloballyLocked(userId);
    if (current.standing() != AccountStandingState.PendingDeletion) {
      if (lastTransitionIsThisCancellation(userId, current)) {
        return new Result(Outcome.ALREADY_CANCELLED, current);
      }
      throw new AccountDeletionCancellationNotAllowedException();
    }

    try {
      return new Result(Outcome.CANCELLED, cancellationStore.cancelDeletion(userId, current.statusVersion(), REASON, gracePeriod));
    } catch (StaleAccountStandingVersionException lostRace) {
      AccountStanding now = currentStanding(userId);
      if (now.standing() != AccountStandingState.PendingDeletion && lastTransitionIsThisCancellation(userId, now)) {
        refuseIfGloballyLocked(userId);
        return new Result(Outcome.ALREADY_CANCELLED, now);
      }
      throw lostRace;
    }
  }

  /** W2-OWN-2: a locked account is refused even where the answer would otherwise be an idempotent no-op. */
  private void refuseIfGloballyLocked(UUID userId) {
    if (standingRepository.isGloballyLocked(userId)) {
      throw new AccountGloballyLockedException();
    }
  }

  private boolean lastTransitionIsThisCancellation(UUID userId, AccountStanding current) {
    List<AccountStandingTransition> history = standingRepository.transitionsFor(userId);
    if (history.isEmpty()) {
      return false;
    }
    AccountStandingTransition last = history.get(history.size() - 1);
    return last.previousStanding() == AccountStandingState.PendingDeletion
        && last.newStanding() == current.standing()
        && REASON.equals(last.reason());
  }

  private AccountStanding currentStanding(UUID userId) {
    return standingRepository
        .findByUserId(userId)
        .filter(standing -> userId.equals(standing.userId()))
        .orElseThrow(() -> new NotFoundException("no account standing exists for this identity"));
  }
}
