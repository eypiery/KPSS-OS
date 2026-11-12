package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The staff / admin authorization rule for W2-OWN-1 termination and W2-OWN-2 restriction changes, with no database. */
class StaffPrincipalsTest {

  private final AccountStaffAuthority authority = mock(AccountStaffAuthority.class);

  @Test
  void anAuthorizedStaffUserActingOnAnotherAccountIsAccepted() {
    UUID staff = UUID.randomUUID();
    UUID target = UUID.randomUUID();
    when(authority.resolve(staff)).thenReturn(StaffAuthorityDecision.AUTHORIZED);
    assertThat(StaffPrincipals.requireStaffActingOnAnother(authority, new UserPrincipal(staff, null, null), target)).isEqualTo(staff);
  }

  @Test
  void everyOtherActorIsRefused_andWorkloadsSystemAndSelfNeverReachTheLookup() {
    UUID target = UUID.randomUUID();
    assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, new ServicePrincipal("core"), target))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, SystemPrincipal.INSTANCE, target))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, null, target)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, new UserPrincipal(target, null, null), target))
        .as("no staff command on the actor's own account")
        .isInstanceOf(ForbiddenException.class);
    verify(authority, never()).resolve(any());
  }

  @Test
  void notAuthorizedIndeterminateAndALookupFailureAllDeny() {
    UUID target = UUID.randomUUID();
    UUID notStaff = UUID.randomUUID();
    UUID unknown = UUID.randomUUID();
    UUID broken = UUID.randomUUID();
    when(authority.resolve(notStaff)).thenReturn(StaffAuthorityDecision.NOT_AUTHORIZED);
    when(authority.resolve(unknown)).thenReturn(StaffAuthorityDecision.INDETERMINATE);
    when(authority.resolve(broken)).thenThrow(new IllegalStateException("store down"));
    for (UUID actor : new UUID[] {notStaff, unknown, broken}) {
      assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, new UserPrincipal(actor, null, null), target))
          .isInstanceOf(ForbiddenException.class);
    }
  }

  @Test
  void theAllowlistAuthorityAuthorizesExactlyAnActiveEntry() {
    StaffAllowlistRepository allowlist = mock(StaffAllowlistRepository.class);
    AccountStandingRepository accounts = mock(AccountStandingRepository.class);
    when(accounts.findByUserId(any()))
        .thenAnswer(inv -> Optional.of(new AccountStanding(inv.getArgument(0), AccountStandingState.Active, 0, Instant.EPOCH, Instant.EPOCH)));
    UUID active = UUID.randomUUID();
    UUID revoked = UUID.randomUUID();
    UUID absent = UUID.randomUUID();
    UUID foreignRow = UUID.randomUUID();
    when(allowlist.findByUserId(active))
        .thenReturn(Optional.of(new StaffAllowlistEntry(active, StaffAllowlistStanding.ACTIVE, 0, Instant.EPOCH, Instant.EPOCH)));
    when(allowlist.findByUserId(revoked))
        .thenReturn(Optional.of(new StaffAllowlistEntry(revoked, StaffAllowlistStanding.REVOKED, 1, Instant.EPOCH, Instant.EPOCH)));
    when(allowlist.findByUserId(absent)).thenReturn(Optional.empty());
    when(allowlist.findByUserId(foreignRow))
        .thenReturn(Optional.of(new StaffAllowlistEntry(UUID.randomUUID(), StaffAllowlistStanding.ACTIVE, 0, Instant.EPOCH, Instant.EPOCH)));

    AllowlistAccountStaffAuthority authority = new AllowlistAccountStaffAuthority(allowlist, accounts);
    assertThat(authority.resolve(active)).isEqualTo(StaffAuthorityDecision.AUTHORIZED);
    assertThat(authority.resolve(revoked)).isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);
    assertThat(authority.resolve(absent)).isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);
    assertThat(authority.resolve(foreignRow)).isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);
    assertThat(authority.resolve(null)).isEqualTo(StaffAuthorityDecision.INDETERMINATE);
  }

  /** W2-OWN-2 hardening: an active allow-list entry is NOT enough — the staff member's OWN account must be active and unlocked. */
  @Test
  void theAllowlistAuthorityRefusesAStaffWhoseOwnAccountIsNotActiveIsLockedOrAbsent() {
    StaffAllowlistRepository allowlist = mock(StaffAllowlistRepository.class);
    AccountStandingRepository accounts = mock(AccountStandingRepository.class);
    when(allowlist.findByUserId(any()))
        .thenAnswer(inv -> Optional.of(new StaffAllowlistEntry(inv.getArgument(0), StaffAllowlistStanding.ACTIVE, 0, Instant.EPOCH, Instant.EPOCH)));
    AllowlistAccountStaffAuthority authority = new AllowlistAccountStaffAuthority(allowlist, accounts);

    for (AccountStandingState own :
        new AccountStandingState[] {AccountStandingState.Suspended, AccountStandingState.PendingDeletion, AccountStandingState.Terminated}) {
      UUID staff = UUID.randomUUID();
      when(accounts.findByUserId(staff)).thenReturn(Optional.of(new AccountStanding(staff, own, 1, Instant.EPOCH, Instant.EPOCH)));
      assertThat(authority.resolve(staff)).as(own.wireValue()).isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);
    }

    UUID locked = UUID.randomUUID();
    when(accounts.findByUserId(locked)).thenReturn(Optional.of(new AccountStanding(locked, AccountStandingState.Active, 1, Instant.EPOCH, Instant.EPOCH)));
    when(accounts.isGloballyLocked(locked)).thenReturn(true);
    assertThat(authority.resolve(locked)).as("own account under global_lock").isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);

    UUID noAccount = UUID.randomUUID();
    when(accounts.findByUserId(noAccount)).thenReturn(Optional.empty());
    assertThat(authority.resolve(noAccount)).as("no own standing row fails closed").isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);

    UUID foreignStanding = UUID.randomUUID();
    when(accounts.findByUserId(foreignStanding))
        .thenReturn(Optional.of(new AccountStanding(UUID.randomUUID(), AccountStandingState.Active, 0, Instant.EPOCH, Instant.EPOCH)));
    assertThat(authority.resolve(foreignStanding)).isEqualTo(StaffAuthorityDecision.NOT_AUTHORIZED);

    UUID broken = UUID.randomUUID();
    when(accounts.findByUserId(broken)).thenThrow(new IllegalStateException("store down"));
    assertThatThrownBy(() -> StaffPrincipals.requireStaffActingOnAnother(authority, new UserPrincipal(broken, null, null), UUID.randomUUID()))
        .as("a failed own-account lookup is indeterminate and denies")
        .isInstanceOf(ForbiddenException.class);
  }
}
