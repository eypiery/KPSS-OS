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
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Wave 2 gap S2 — the authorization matrix and the narrow transition rule, with no database. */
class RequestAccountDeletionServiceTest {

  private final AccountStandingRepository repo = mock(AccountStandingRepository.class);
  private final AccountDeletionRequestStore store = mock(AccountDeletionRequestStore.class);
  private final RequestAccountDeletionService service = new RequestAccountDeletionService(repo, store);

  private static AccountStanding standing(UUID user, AccountStandingState state, long version) {
    return new AccountStanding(user, state, version, Instant.EPOCH, Instant.EPOCH);
  }

  @Test
  void onlyTheOwningUserPrincipalIsAuthorized_beforeAnythingIsRead() {
    UUID user = UUID.randomUUID();
    assertThatThrownBy(() -> service.request(new UserPrincipal(UUID.randomUUID(), null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(new ServicePrincipal("bff"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(null, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(new UserPrincipal(user, null, null), null)).isInstanceOf(ValidationException.class);
    verifyNoInteractions(repo, store);
  }

  @Test
  void aSystemPrincipalIsNotAnAdminDeletionPath() {
    UUID user = UUID.randomUUID();
    assertThatThrownBy(() -> service.request(SystemPrincipal.INSTANCE, user)).isInstanceOf(ForbiddenException.class);
    verifyNoInteractions(repo, store);
  }

  @Test
  void aTerminatedAccountIsRefusedWithoutCallingTheStore() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, AccountStandingState.Terminated, 3)));
    assertThatThrownBy(() -> service.request(new UserPrincipal(user, null, null), user))
        .isInstanceOf(AccountDeletionRequestNotAllowedException.class);
    verify(store, never()).requestDeletion(any(), anyLong(), anyString());
  }

  @Test
  void activeAndSuspendedMayRequest_W2Own1_withTheCurrentVersionAsTheCasExpectation() {
    for (AccountStandingState state : new AccountStandingState[] {AccountStandingState.Active, AccountStandingState.Suspended}) {
      UUID user = UUID.randomUUID();
      when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, state, 3)));
      when(store.requestDeletion(user, 3, RequestAccountDeletionService.REASON))
          .thenReturn(standing(user, AccountStandingState.PendingDeletion, 4));
      RequestAccountDeletionService.Result result = service.request(new UserPrincipal(user, null, null), user);
      assertThat(result.outcome()).as(state.wireValue()).isEqualTo(RequestAccountDeletionService.Outcome.REQUESTED);
      assertThat(result.standing().statusVersion()).isEqualTo(4);
    }
  }

  @Test
  void anAlreadyPendingAccountIsAnIdempotentNoOp() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 1)));
    assertThat(service.request(new UserPrincipal(user, null, null), user).outcome())
        .isEqualTo(RequestAccountDeletionService.Outcome.ALREADY_REQUESTED);
    verify(store, never()).requestDeletion(any(), anyLong(), anyString());
  }

  @Test
  void aGloballyLockedAccountIsRefused_evenWhereTheAnswerWouldBeTheIdempotentNoOp_W2Own2() {
    UUID pending = UUID.randomUUID();
    when(repo.findByUserId(pending)).thenReturn(Optional.of(standing(pending, AccountStandingState.PendingDeletion, 1)));
    when(repo.isGloballyLocked(pending)).thenReturn(true);
    assertThatThrownBy(() -> service.request(new UserPrincipal(pending, null, null), pending))
        .as("never 'already requested' to a locked account")
        .isInstanceOf(AccountGloballyLockedException.class);

    UUID active = UUID.randomUUID();
    when(repo.findByUserId(active)).thenReturn(Optional.of(standing(active, AccountStandingState.Active, 0)));
    when(repo.isGloballyLocked(active)).thenReturn(true);
    assertThatThrownBy(() -> service.request(new UserPrincipal(active, null, null), active)).isInstanceOf(AccountGloballyLockedException.class);
    verify(store, never()).requestDeletion(any(), anyLong(), anyString());
  }

  @Test
  void aLostRaceAnswersAlreadyRequestedOnlyToAnUnlockedAccount() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user))
        .thenReturn(Optional.of(standing(user, AccountStandingState.Active, 0)))
        .thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 1)));
    when(repo.isGloballyLocked(user)).thenReturn(false).thenReturn(true);
    when(store.requestDeletion(user, 0, RequestAccountDeletionService.REASON)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThatThrownBy(() -> service.request(new UserPrincipal(user, null, null), user)).isInstanceOf(AccountGloballyLockedException.class);
  }

  @Test
  void anUnknownAccountOrAForeignRowIsNotFound() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user)).thenReturn(Optional.empty());
    assertThatThrownBy(() -> service.request(new UserPrincipal(user, null, null), user)).isInstanceOf(NotFoundException.class);
    UUID other = UUID.randomUUID();
    when(repo.findByUserId(other)).thenReturn(Optional.of(standing(UUID.randomUUID(), AccountStandingState.Active, 0)));
    assertThatThrownBy(() -> service.request(new UserPrincipal(other, null, null), other)).isInstanceOf(NotFoundException.class);
    verify(store, never()).requestDeletion(any(), anyLong(), anyString());
  }

  @Test
  void aLostCasRaceAgainstAnotherDeletionRequestIsIdempotent_butAgainstAnythingElseFailsClosed() {
    UUID user = UUID.randomUUID();
    when(repo.findByUserId(user))
        .thenReturn(Optional.of(standing(user, AccountStandingState.Active, 0)))
        .thenReturn(Optional.of(standing(user, AccountStandingState.PendingDeletion, 1)));
    when(store.requestDeletion(user, 0, RequestAccountDeletionService.REASON)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThat(service.request(new UserPrincipal(user, null, null), user).outcome())
        .isEqualTo(RequestAccountDeletionService.Outcome.ALREADY_REQUESTED);

    UUID raced = UUID.randomUUID();
    when(repo.findByUserId(raced))
        .thenReturn(Optional.of(standing(raced, AccountStandingState.Active, 0)))
        .thenReturn(Optional.of(standing(raced, AccountStandingState.Suspended, 1)));
    when(store.requestDeletion(raced, 0, RequestAccountDeletionService.REASON)).thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThatThrownBy(() -> service.request(new UserPrincipal(raced, null, null), raced))
        .isInstanceOf(StaleAccountStandingVersionException.class);
  }
}
