package dev.kpssos.platform.account.deletion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountStaffAuthority;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.AccountStandingTransition;
import dev.kpssos.platform.account.StaffAuthorityDecision;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W2-OWN-1 — the cancellation and termination commands: authorization, preconditions and idempotency, with no database. */
class CancelAndTerminateServiceTest {

  private final AccountStandingRepository repo = mock(AccountStandingRepository.class);
  private final AccountDeletionCancellationStore cancelStore = mock(AccountDeletionCancellationStore.class);
  private final AccountTerminationStore terminationStore = mock(AccountTerminationStore.class);
  private final AccountStaffAuthority authority = mock(AccountStaffAuthority.class);
  private final AccountDeletionGracePeriod grace = AccountDeletionGracePeriod.standard();
  private final CancelAccountDeletionService cancel = new CancelAccountDeletionService(repo, cancelStore, grace);
  private final TerminateAccountService terminate = new TerminateAccountService(repo, terminationStore, authority, grace);

  private static AccountStanding standing(UUID user, AccountStandingState state, long version) {
    return new AccountStanding(user, state, version, Instant.EPOCH, Instant.EPOCH);
  }

  private static AccountStandingTransition transition(UUID user, AccountStandingState from, AccountStandingState to, long v, String reason) {
    return new AccountStandingTransition(UUID.randomUUID(), user, from, to, v, reason, Instant.EPOCH);
  }

  // ---- cancellation -------------------------------------------------------------------------------------------------

  @Test
  void onlyTheAccountOwnerMayCancel_beforeAnythingIsRead() {
    UUID user = UUID.randomUUID();
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(UUID.randomUUID(), null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> cancel.cancel(new ServicePrincipal("core"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> cancel.cancel(SystemPrincipal.INSTANCE, user)).isInstanceOf(ForbiddenException.class);
    verifyNoInteractions(repo, cancelStore);
  }

  @Test
  void aPendingDeletionIsCancelledThroughTheStoreWithTheCurrentVersion() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 3)));
    when(cancelStore.cancelDeletion(user, 3, CancelAccountDeletionService.REASON, grace)).thenReturn(standing(user, AccountStandingState.Suspended, 4));
    CancelAccountDeletionService.Result r = cancel.cancel(new UserPrincipal(user, null, null), user);
    assertThat(r.outcome()).isEqualTo(CancelAccountDeletionService.Outcome.CANCELLED);
    assertThat(r.standing().standing()).isEqualTo(AccountStandingState.Suspended);
  }

  @Test
  void aRepeatedCancellationIsIdempotent_butANeverRequestedOrTerminatedAccountIsRefused() {
    UUID cancelled = UUID.randomUUID();
    when(repo.findByUserId(cancelled)).thenReturn(Optional.of(standing(cancelled, AccountStandingState.Active, 2)));
    when(repo.transitionsFor(cancelled))
        .thenReturn(
            List.of(
                transition(cancelled, null, AccountStandingState.Active, 0, "seed"),
                transition(cancelled, AccountStandingState.Active, AccountStandingState.PendingDeletion, 1, "request_account_deletion.self"),
                transition(cancelled, AccountStandingState.PendingDeletion, AccountStandingState.Active, 2, CancelAccountDeletionService.REASON)));
    assertThat(cancel.cancel(new UserPrincipal(cancelled, null, null), cancelled).outcome())
        .isEqualTo(CancelAccountDeletionService.Outcome.ALREADY_CANCELLED);

    UUID never = UUID.randomUUID();
    when(repo.findByUserId(never)).thenReturn(Optional.of(standing(never, AccountStandingState.Active, 0)));
    when(repo.transitionsFor(never)).thenReturn(List.of(transition(never, null, AccountStandingState.Active, 0, "seed")));
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(never, null, null), never))
        .isInstanceOf(AccountDeletionCancellationNotAllowedException.class);

    UUID terminated = UUID.randomUUID();
    when(repo.findByUserId(terminated)).thenReturn(Optional.of(standing(terminated, AccountStandingState.Terminated, 2)));
    when(repo.transitionsFor(terminated))
        .thenReturn(List.of(transition(terminated, AccountStandingState.PendingDeletion, AccountStandingState.Terminated, 2, "terminate_account.staff")));
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(terminated, null, null), terminated))
        .isInstanceOf(AccountDeletionCancellationNotAllowedException.class);
    verify(cancelStore, never()).cancelDeletion(any(), anyLong(), anyString(), any());
  }

  @Test
  void aGloballyLockedAccountIsRefused_evenWhereTheAnswerWouldBeTheIdempotentNoOp_W2Own2() {
    UUID cancelled = UUID.randomUUID();
    when(repo.findByUserId(cancelled)).thenReturn(Optional.of(standing(cancelled, AccountStandingState.Active, 2)));
    when(repo.transitionsFor(cancelled))
        .thenReturn(List.of(transition(cancelled, AccountStandingState.PendingDeletion, AccountStandingState.Active, 2, CancelAccountDeletionService.REASON)));
    when(repo.isGloballyLocked(cancelled)).thenReturn(true);
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(cancelled, null, null), cancelled))
        .as("never 'already cancelled' to a locked account")
        .isInstanceOf(AccountGloballyLockedException.class);

    UUID pending = UUID.randomUUID();
    when(repo.findByUserId(pending)).thenReturn(Optional.of(standing(pending, AccountStandingState.PendingDeletion, 1)));
    when(repo.isGloballyLocked(pending)).thenReturn(true);
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(pending, null, null), pending)).isInstanceOf(AccountGloballyLockedException.class);
    verify(cancelStore, never()).cancelDeletion(any(), anyLong(), anyString(), any());
  }

  @Test
  void aLostCancellationRaceAnswersAlreadyCancelledOnlyToAnUnlockedAccount() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user))
        .thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 1)))
        .thenReturn(Optional.of(standing(user, AccountStandingState.Active, 2)));
    when(repo.transitionsFor(user))
        .thenReturn(List.of(transition(user, AccountStandingState.PendingDeletion, AccountStandingState.Active, 2, CancelAccountDeletionService.REASON)));
    when(repo.isGloballyLocked(user)).thenReturn(false).thenReturn(true);
    when(cancelStore.cancelDeletion(user, 1, CancelAccountDeletionService.REASON, grace)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(user, null, null), user)).isInstanceOf(AccountGloballyLockedException.class);
  }

  @Test
  void aLostCancellationRaceIsIdempotentOnlyAgainstTheSameCancellation() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user))
        .thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 1)))
        .thenReturn(Optional.of(standing(user, AccountStandingState.Active, 2)));
    when(repo.transitionsFor(user))
        .thenReturn(List.of(transition(user, AccountStandingState.PendingDeletion, AccountStandingState.Active, 2, CancelAccountDeletionService.REASON)));
    when(cancelStore.cancelDeletion(user, 1, CancelAccountDeletionService.REASON, grace)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThat(cancel.cancel(new UserPrincipal(user, null, null), user).outcome())
        .isEqualTo(CancelAccountDeletionService.Outcome.ALREADY_CANCELLED);

    UUID raced = UUID.randomUUID();
    when(repo.findByUserId(raced))
        .thenReturn(Optional.of(standing(raced, AccountStandingState.PendingDeletion, 1)))
        .thenReturn(Optional.of(standing(raced, AccountStandingState.Terminated, 2)));
    when(cancelStore.cancelDeletion(raced, 1, CancelAccountDeletionService.REASON, grace)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThatThrownBy(() -> cancel.cancel(new UserPrincipal(raced, null, null), raced)).isInstanceOf(StaleAccountStandingVersionException.class);
  }

  // ---- termination --------------------------------------------------------------------------------------------------

  @Test
  void theSystemPathAcceptsOnlyTheSystemPrincipal() {
    UUID user = UUID.randomUUID();
    assertThatThrownBy(() -> terminate.terminateExpired(new UserPrincipal(user, null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> terminate.terminateExpired(new ServicePrincipal("core"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> terminate.sweepExpired(new UserPrincipal(user, null, null), 10)).isInstanceOf(ForbiddenException.class);
    verifyNoInteractions(repo, terminationStore);
  }

  @Test
  void theStaffPathAcceptsOnlyAnAuthorizedStaffUserOnAnotherAccount() {
    UUID user = UUID.randomUUID();
    UUID notStaff = UUID.randomUUID();
    when(authority.resolve(notStaff)).thenReturn(StaffAuthorityDecision.NOT_AUTHORIZED);
    assertThatThrownBy(() -> terminate.terminateByStaff(SystemPrincipal.INSTANCE, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> terminate.terminateByStaff(new UserPrincipal(notStaff, null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> terminate.terminateByStaff(new UserPrincipal(user, null, null), user)).isInstanceOf(ForbiddenException.class);
    verifyNoInteractions(repo, terminationStore);
  }

  @Test
  void onlyAPendingDeletionIsTerminated_alreadyTerminatedIsIdempotent() {
    UUID staff = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    for (AccountStandingState state : new AccountStandingState[] {AccountStandingState.Active, AccountStandingState.Suspended}) {
      UUID user = UUID.randomUUID();
      when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, state, 1)));
      assertThatThrownBy(() -> terminate.terminateByStaff(new UserPrincipal(staff, null, null), user))
          .isInstanceOf(AccountTerminationNotAllowedException.class);
      assertThatThrownBy(() -> terminate.terminateExpired(SystemPrincipal.INSTANCE, user)).isInstanceOf(AccountTerminationNotAllowedException.class);
    }
    UUID done = UUID.randomUUID();
    when(repo.findByUserId(done)).thenReturn(Optional.of(standing(done, AccountStandingState.Terminated, 4)));
    assertThat(terminate.terminateByStaff(new UserPrincipal(staff, null, null), done).outcome())
        .isEqualTo(TerminateAccountService.Outcome.ALREADY_TERMINATED);
    assertThat(terminate.terminateExpired(SystemPrincipal.INSTANCE, done).outcome()).isEqualTo(TerminateAccountService.Outcome.ALREADY_TERMINATED);
    verify(terminationStore, never()).terminateByStaff(any(), anyLong(), any(), anyString());
    verify(terminationStore, never()).terminateExpired(any(), anyLong(), anyString(), any());

    UUID pending = UUID.randomUUID();
    when(repo.findByUserId(pending)).thenReturn(Optional.of(standing(pending, AccountStandingState.PendingDeletion, 2)));
    when(terminationStore.terminateByStaff(pending, 2, staff, TerminateAccountService.STAFF_REASON))
        .thenReturn(standing(pending, AccountStandingState.Terminated, 3));
    assertThat(terminate.terminateByStaff(new UserPrincipal(staff, null, null), pending).outcome()).isEqualTo(TerminateAccountService.Outcome.TERMINATED);
  }

  @Test
  void theSweepSkipsAnAccountThatRaced_andCountsOnlyItsOwnTerminations() {
    UUID expired = UUID.randomUUID();
    UUID raced = UUID.randomUUID();
    when(terminationStore.expiredPendingDeletions(grace, 10)).thenReturn(List.of(expired, raced));
    when(repo.findByUserId(expired)).thenReturn(Optional.of(standing(expired, AccountStandingState.PendingDeletion, 1)));
    when(terminationStore.terminateExpired(expired, 1, TerminateAccountService.SYSTEM_REASON, grace)).thenReturn(standing(expired, AccountStandingState.Terminated, 2));
    when(repo.findByUserId(raced)).thenReturn(Optional.of(standing(raced, AccountStandingState.Active, 2))); // cancelled meanwhile
    assertThat(terminate.sweepExpired(SystemPrincipal.INSTANCE, 10)).isEqualTo(1);
  }
}
