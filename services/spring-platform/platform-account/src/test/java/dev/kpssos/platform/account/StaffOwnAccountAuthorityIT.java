package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionLifecycleStore;
import dev.kpssos.platform.account.deletion.TerminateAccountService;
import dev.kpssos.platform.account.restriction.ChangeAccountRestrictionService;
import dev.kpssos.platform.account.restriction.PostgresAccountRestrictionStore;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W2-OWN-2 hardening of staff authority (decided 2026-11-11 by delegated owner authority: a
 * {@code global_lock} refuses EVERY authenticated action of the locked account). An active allow-list entry is not enough:
 * a staff principal whose OWN account is {@code suspended} / {@code pending_deletion} / {@code terminated}, is under
 * {@code global_lock}, or has no account standing row at all (fail closed) cannot terminate an account or change a
 * restriction — refused by the database itself ({@code active_staff_principal}, SQLSTATE {@code AS009}) and by the Java
 * authority, with nothing written. The staff allow-list key and {@code account_standing.user_id} are the same canonical
 * {@code sub} UUID.
 */
class StaffOwnAccountAuthorityIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private PostgresAccountDeletionLifecycleStore lifecycle;
  private PostgresAccountRestrictionStore restrictions;
  private TerminateAccountService terminate;
  private ChangeAccountRestrictionService change;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    lifecycle = new PostgresAccountDeletionLifecycleStore(runtime.dataSource());
    restrictions = new PostgresAccountRestrictionStore(runtime.dataSource());
    AllowlistAccountStaffAuthority authority =
        new AllowlistAccountStaffAuthority(new PostgresStaffAllowlistRepository(runtime.dataSource()), repo);
    terminate = new TerminateAccountService(repo, lifecycle, authority, AccountDeletionGracePeriod.standard());
    change = new ChangeAccountRestrictionService(restrictions, authority);
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private UUID active() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    return user;
  }

  private UUID pending() {
    UUID user = active();
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user);
    return user;
  }

  /** Staff principals that are ACTIVE on the allow-list but must hold no staff power, keyed by why. */
  private Map<String, UUID> disqualifiedStaff() {
    Map<String, UUID> staff = new LinkedHashMap<>();

    UUID suspended = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    repo.applyTransition(suspended, 0, AccountStandingState.Suspended, "seed");
    staff.put("own account suspended", suspended);

    UUID pendingDeletion = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), pendingDeletion);
    staff.put("own account pending_deletion", pendingDeletion);

    UUID terminated = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    AccountLifecycleSeeds.terminate(runtime.dataSource(), terminated);
    staff.put("own account terminated", terminated);

    UUID locked = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    restrictions.change(
        locked, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource()), "lock");
    staff.put("own account under global_lock", locked);

    staff.put("no own account standing row (fail closed)", AccountLifecycleSeeds.grantStaffWithoutAccount(runtime.dataSource()));
    return staff;
  }

  @Test
  void theDatabaseRefusesEveryDisqualifiedStaffPrincipal_onBothStaffPrimitives_withNoWrite() {
    UUID pendingTarget = pending();
    UUID activeTarget = active();
    Map<String, UUID> staff = disqualifiedStaff();
    long pendingVersion = repo.findByUserId(pendingTarget).orElseThrow().statusVersion();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    for (Map.Entry<String, UUID> s : staff.entrySet()) {
      assertThatThrownBy(() -> lifecycle.terminateByStaff(pendingTarget, pendingVersion, s.getValue(), "direct"))
          .as("terminate_account_by_staff: %s", s.getKey())
          .isInstanceOf(ForbiddenException.class);
      assertThatThrownBy(
              () -> restrictions.change(activeTarget, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, s.getValue(), "direct"))
          .as("change_account_restriction: %s", s.getKey())
          .isInstanceOf(ForbiddenException.class);
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void theJavaAuthorityRefusesEveryDisqualifiedStaffPrincipal_beforeTheTargetIsRead_withNoWrite() {
    UUID pendingTarget = pending();
    UUID activeTarget = active();
    Map<String, UUID> staff = disqualifiedStaff();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    for (Map.Entry<String, UUID> s : staff.entrySet()) {
      UserPrincipal actor = new UserPrincipal(s.getValue(), null, null);
      assertThatThrownBy(() -> terminate.terminateByStaff(actor, pendingTarget)).as("terminate: %s", s.getKey()).isInstanceOf(ForbiddenException.class);
      assertThatThrownBy(() -> change.set(actor, activeTarget, AccountRestriction.StepUpRequired))
          .as("restriction: %s", s.getKey())
          .isInstanceOf(ForbiddenException.class);
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aHealthyStaffPrincipalStillActs_andALiftedLockRestoresItsPower() {
    UUID locked = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    UUID other = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    UserPrincipal otherStaff = new UserPrincipal(other, null, null);
    change.set(otherStaff, locked, AccountRestriction.GlobalLock);
    UUID target = pending();
    assertThatThrownBy(() -> terminate.terminateByStaff(new UserPrincipal(locked, null, null), target)).isInstanceOf(ForbiddenException.class);

    change.clear(otherStaff, locked, AccountRestriction.GlobalLock);

    TerminateAccountService.Result result = terminate.terminateByStaff(new UserPrincipal(locked, null, null), target);
    assertThat(result.outcome()).isEqualTo(TerminateAccountService.Outcome.TERMINATED);
    assertThat(repo.transitionsFor(target).get(2).actorReference()).isEqualTo("staff:" + locked);
  }
}
