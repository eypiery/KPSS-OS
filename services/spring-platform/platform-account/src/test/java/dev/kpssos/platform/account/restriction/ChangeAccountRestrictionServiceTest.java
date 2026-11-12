package dev.kpssos.platform.account.restriction;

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

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStaffAuthority;
import dev.kpssos.platform.account.StaffAuthorityDecision;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import java.util.EnumSet;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** W2-OWN-2 — authorization, idempotency and the terminated refusal of the restriction commands, with no database. */
class ChangeAccountRestrictionServiceTest {

  private final AccountRestrictionStore store = mock(AccountRestrictionStore.class);
  private final AccountStaffAuthority authority = mock(AccountStaffAuthority.class);
  private final ChangeAccountRestrictionService service = new ChangeAccountRestrictionService(store, authority);
  private final UUID staff = UUID.randomUUID();
  private final UserPrincipal staffActor = new UserPrincipal(staff, null, null);

  private static AccountRestrictions state(UUID user, AccountStandingState standing, long version, AccountRestriction... set) {
    EnumSet<AccountRestriction> restrictions = EnumSet.noneOf(AccountRestriction.class);
    for (AccountRestriction r : set) restrictions.add(r);
    return new AccountRestrictions(user, standing, version, restrictions);
  }

  @Test
  void nonStaffActorsAreRefusedBeforeTheTargetIsRead() {
    UUID target = UUID.randomUUID();
    UUID plain = UUID.randomUUID();
    when(authority.resolve(plain)).thenReturn(StaffAuthorityDecision.NOT_AUTHORIZED);
    assertThatThrownBy(() -> service.set(new UserPrincipal(plain, null, null), target, AccountRestriction.GlobalLock))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.set(new ServicePrincipal("core"), target, AccountRestriction.GlobalLock))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.clear(new UserPrincipal(target, null, null), target, AccountRestriction.GlobalLock))
        .isInstanceOf(ForbiddenException.class);
    verifyNoInteractions(store);
  }

  @Test
  void aStaffSetWritesThroughTheStoreWithTheCurrentVersionAndTheActor() {
    UUID target = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    when(store.current(target)).thenReturn(Optional.of(state(target, AccountStandingState.Suspended, 5)));
    when(store.change(target, 5, AccountRestriction.StepUpRequired, AccountRestrictionChange.Set, staff, ChangeAccountRestrictionService.SET_REASON))
        .thenReturn(state(target, AccountStandingState.Suspended, 6, AccountRestriction.StepUpRequired));

    ChangeAccountRestrictionService.Result result = service.set(staffActor, target, AccountRestriction.StepUpRequired);

    assertThat(result.outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.CHANGED);
    assertThat(result.restrictions().standing()).as("orthogonal to standing").isEqualTo(AccountStandingState.Suspended);
    assertThat(result.restrictions().has(AccountRestriction.StepUpRequired)).isTrue();
  }

  @Test
  void anAlreadySetOrAlreadyClearRestrictionIsAnIdempotentNoOp() {
    UUID target = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    when(store.current(target)).thenReturn(Optional.of(state(target, AccountStandingState.Active, 2, AccountRestriction.GlobalLock)));
    assertThat(service.set(staffActor, target, AccountRestriction.GlobalLock).outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.UNCHANGED);
    assertThat(service.clear(staffActor, target, AccountRestriction.StepUpRequired).outcome())
        .isEqualTo(ChangeAccountRestrictionService.Outcome.UNCHANGED);
    verify(store, never()).change(any(), anyLong(), any(), any(), any(), anyString());
  }

  @Test
  void aTerminatedAccountIsRefused_andAnUnknownOneIsNotFound() {
    UUID terminated = UUID.randomUUID();
    UUID unknown = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    when(store.current(terminated)).thenReturn(Optional.of(state(terminated, AccountStandingState.Terminated, 9)));
    when(store.current(unknown)).thenReturn(Optional.empty());
    assertThatThrownBy(() -> service.set(staffActor, terminated, AccountRestriction.GlobalLock))
        .isInstanceOf(AccountRestrictionChangeNotAllowedException.class);
    assertThatThrownBy(() -> service.set(staffActor, unknown, AccountRestriction.GlobalLock)).isInstanceOf(NotFoundException.class);
    verify(store, never()).change(any(), anyLong(), any(), any(), any(), anyString());
  }

  @Test
  void aLostRaceToTheSameChangeIsIdempotent_butToADifferentChangeFailsClosed() {
    UUID target = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    when(store.current(target))
        .thenReturn(Optional.of(state(target, AccountStandingState.Active, 0)))
        .thenReturn(Optional.of(state(target, AccountStandingState.Active, 1, AccountRestriction.GlobalLock)));
    when(store.change(target, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff, ChangeAccountRestrictionService.SET_REASON))
        .thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThat(service.set(staffActor, target, AccountRestriction.GlobalLock).outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.UNCHANGED);

    UUID raced = UUID.randomUUID();
    when(store.current(raced))
        .thenReturn(Optional.of(state(raced, AccountStandingState.Active, 0)))
        .thenReturn(Optional.of(state(raced, AccountStandingState.Suspended, 1)));
    when(store.change(raced, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff, ChangeAccountRestrictionService.SET_REASON))
        .thenThrow(new StaleAccountStandingVersionException("stale"));
    assertThatThrownBy(() -> service.set(staffActor, raced, AccountRestriction.GlobalLock)).isInstanceOf(StaleAccountStandingVersionException.class);
  }
}
