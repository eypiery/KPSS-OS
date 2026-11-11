package dev.kpssos.platform.account.deletion;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Objects;
import java.util.UUID;

/**
 * {@code RequestAccountDeletion} — the NARROW local rule only (MIGRATION_ROADMAP §M12.1 /
 * PLATFORM_ARCHITECTURE §FTA35; Wave 2 gap S2): a verified end user may request deletion of
 * their OWN account while it is {@code active}; the account moves to {@code pending_deletion}
 * (the deletion tombstone) and {@code account.status.changed (deletion_requested)} plus
 * {@code account.deletion_requested} are recorded in the context outbox in the same transaction.
 *
 * <p><b>What it deliberately does NOT decide</b> (open owner decisions — the standing transition
 * matrix): whether a {@code suspended} account may request deletion, cancellation of a pending
 * deletion, reactivation of {@code terminated}, staff / admin initiated deletion, direct
 * termination, and the §M40 owner-by-owner deletion workflow itself. Every one of those is
 * refused here, fail closed.
 *
 * <p><b>Authorization.</b> Only a {@link UserPrincipal} acting on its own {@code sub}. A workload,
 * a system principal or another user is refused BEFORE anything is read or written.
 *
 * <p><b>Idempotency.</b> A request for an account already in {@code pending_deletion} answers
 * {@link Outcome#ALREADY_REQUESTED} without writing anything (no second transition, no second
 * event) — including the loser of a concurrent double request, which observes the winner's
 * tombstone after its CAS fails.
 *
 * <p><b>Composition-absent.</b> Not a Spring bean, no route, no scheduler: the Node runtime keeps
 * the current deletion path; this is local Stage-preparation capability only.
 */
public final class RequestAccountDeletionService {

  /** The bounded technical reason marker recorded on the transition row. */
  static final String REASON = "request_account_deletion.self";

  public enum Outcome {
    REQUESTED,
    ALREADY_REQUESTED
  }

  public record Result(Outcome outcome, AccountStanding standing) {}

  private final AccountStandingRepository standingRepository;
  private final AccountDeletionRequestStore deletionStore;

  public RequestAccountDeletionService(AccountStandingRepository standingRepository, AccountDeletionRequestStore deletionStore) {
    this.standingRepository = Objects.requireNonNull(standingRepository);
    this.deletionStore = Objects.requireNonNull(deletionStore);
  }

  /**
   * @param actor the verified principal of the request (authentication context, never request input)
   * @param userId the account whose deletion is requested
   */
  public Result request(Principal actor, UUID userId) {
    if (userId == null) {
      throw new ValidationException("userId is required");
    }
    if (!(actor instanceof UserPrincipal user) || !userId.equals(user.userId())) {
      throw new ForbiddenException("Access denied");
    }

    AccountStanding current = currentStanding(userId);
    if (current.standing() == AccountStandingState.PendingDeletion) {
      return new Result(Outcome.ALREADY_REQUESTED, current);
    }
    if (current.standing() != AccountStandingState.Active) {
      throw new AccountDeletionRequestNotAllowedException();
    }

    try {
      return new Result(Outcome.REQUESTED, deletionStore.requestDeletion(userId, current.statusVersion(), REASON));
    } catch (StaleAccountStandingVersionException lostRace) {
      AccountStanding now = currentStanding(userId);
      if (now.standing() == AccountStandingState.PendingDeletion) {
        return new Result(Outcome.ALREADY_REQUESTED, now);
      }
      throw lostRace;
    }
  }

  private AccountStanding currentStanding(UUID userId) {
    return standingRepository
        .findByUserId(userId)
        .filter(standing -> userId.equals(standing.userId()))
        .orElseThrow(() -> new NotFoundException("no account standing exists for this identity"));
  }
}
