package dev.kpssos.platform.account.restriction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.AccountLifecycleSeeds;
import dev.kpssos.platform.account.AccountLifecycleSnapshots;
import dev.kpssos.platform.account.AllowlistAccountStaffAuthority;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.PostgresStaffAllowlistRepository;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionRequestStore;
import dev.kpssos.platform.account.events.AccountEventContract;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — platform-global restrictions (W2-OWN-2, decided 2026-11-11 by delegated owner authority) over the
 * V014 primitive: exactly {@code global_lock} / {@code step_up_required}, orthogonal to standing, staff-only (re-checked by
 * the database), audited with the actor, versioned on the ONE per-account clock, and announced by a schema-valid
 * {@code account.restrictions.changed} in the same call. Every refusal leaves the database unchanged.
 */
class AccountRestrictionIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private PostgresAccountRestrictionStore store;
  private ChangeAccountRestrictionService service;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    store = new PostgresAccountRestrictionStore(runtime.dataSource());
    service =
        new ChangeAccountRestrictionService(store, new AllowlistAccountStaffAuthority(new PostgresStaffAllowlistRepository(runtime.dataSource()), repo));
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private UUID account() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    return user;
  }

  private UserPrincipal staff() {
    return new UserPrincipal(AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource()), null, null);
  }

  @Test
  void aStaffSetIsAuditedVersionedOnTheAccountClockAndAnnouncedBySchemaValidEvent() {
    UUID user = account();
    UserPrincipal staff = staff();

    ChangeAccountRestrictionService.Result result = service.set(staff, user, AccountRestriction.GlobalLock);

    assertThat(result.outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.CHANGED);
    assertThat(result.restrictions().statusVersion()).isEqualTo(1);
    assertThat(result.restrictions().standing()).isEqualTo(AccountStandingState.Active);
    assertThat(result.restrictions().restrictions()).containsExactly(AccountRestriction.GlobalLock);
    assertThat(repo.findByUserId(user).orElseThrow().statusVersion()).as("the one per-account clock advanced").isEqualTo(1);
    assertThat(repo.findByUserId(user).orElseThrow().standing()).as("orthogonal to standing").isEqualTo(AccountStandingState.Active);
    assertThat(repo.transitionsFor(user)).as("no standing transition is invented").hasSize(1);

    AccountRestrictionTransition audit = store.transitionsFor(user).get(0);
    assertThat(audit.restriction()).isEqualTo(AccountRestriction.GlobalLock);
    assertThat(audit.change()).isEqualTo(AccountRestrictionChange.Set);
    assertThat(audit.statusVersion()).isEqualTo(1);
    assertThat(audit.actorReference()).isEqualTo("staff:" + staff.userId());
    assertThat(audit.reason()).isEqualTo(ChangeAccountRestrictionService.SET_REASON);

    List<String> events = AccountLifecycleSnapshots.envelopes(owner, user, "account.restrictions.changed");
    assertThat(events).hasSize(1);
    JsonNode e = AccountEventContract.parse(events.get(0));
    AccountEventContract.assertRestrictionsChangedParity(e);
    assertThat(e.get("aggregateVersion").asLong()).isEqualTo(1);
    assertThat(e.get("payload").get("restriction").asText()).isEqualTo("global_lock");
    assertThat(e.get("payload").get("change").asText()).isEqualTo("set");
    assertThat(e.get("payload").get("restrictions").toString()).isEqualTo("[\"global_lock\"]");
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed")).as("not a standing change").isEmpty();
  }

  @Test
  void bothRestrictionsCanBeCombinedAndCleared_theFullSetIsInCanonicalOrder() {
    UUID user = account();
    UserPrincipal staff = staff();
    service.set(staff, user, AccountRestriction.StepUpRequired);
    service.set(staff, user, AccountRestriction.GlobalLock);
    ChangeAccountRestrictionService.Result cleared = service.clear(staff, user, AccountRestriction.StepUpRequired);

    assertThat(cleared.restrictions().restrictions()).containsExactly(AccountRestriction.GlobalLock);
    assertThat(cleared.restrictions().statusVersion()).isEqualTo(3);
    List<String> sets = new ArrayList<>();
    for (String json : AccountLifecycleSnapshots.envelopes(owner, user, "account.restrictions.changed")) {
      JsonNode e = AccountEventContract.parse(json);
      AccountEventContract.assertRestrictionsChangedParity(e);
      sets.add(e.get("payload").get("change").asText() + ":" + e.get("payload").get("restrictions"));
    }
    assertThat(sets).containsExactly("set:[\"step_up_required\"]", "set:[\"global_lock\",\"step_up_required\"]", "cleared:[\"global_lock\"]");
    assertThat(store.transitionsFor(user)).extracting(AccountRestrictionTransition::statusVersion).containsExactly(1L, 2L, 3L);
  }

  @Test
  void anAlreadySetOrAlreadyClearRestrictionIsIdempotent_noWriteNoAuditNoEvent() {
    UUID user = account();
    UserPrincipal staff = staff();
    service.set(staff, user, AccountRestriction.GlobalLock);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThat(service.set(staff, user, AccountRestriction.GlobalLock).outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.UNCHANGED);
    assertThat(service.clear(staff, user, AccountRestriction.StepUpRequired).outcome()).isEqualTo(ChangeAccountRestrictionService.Outcome.UNCHANGED);
    assertThatThrownBy(() -> store.change(user, 1, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff.userId(), "direct"))
        .as("the database itself refuses a no-op change")
        .isInstanceOf(AccountRestrictionUnchangedException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aConcurrentDoubleSetYieldsExactlyOneChangeOneAuditRowAndOneEvent() throws Exception {
    UUID user = account();
    UserPrincipal a = staff();
    UserPrincipal b = staff();
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Callable<ChangeAccountRestrictionService.Result>> calls =
          List.of(() -> service.set(a, user, AccountRestriction.GlobalLock), () -> service.set(b, user, AccountRestriction.GlobalLock),
              () -> service.set(a, user, AccountRestriction.GlobalLock), () -> service.set(b, user, AccountRestriction.GlobalLock));
      long changed = 0;
      for (Future<ChangeAccountRestrictionService.Result> f : pool.invokeAll(calls)) {
        if (f.get().outcome() == ChangeAccountRestrictionService.Outcome.CHANGED) changed++;
      }
      assertThat(changed).isEqualTo(1);
    } finally {
      pool.shutdownNow();
    }
    assertThat(store.transitionsFor(user)).hasSize(1);
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.restrictions.changed")).hasSize(1);
  }

  @Test
  void onlyAnActiveStaffPrincipalOnAnotherAccountMayChangeRestrictions_reCheckedByTheDatabase() {
    UUID user = account();
    UserPrincipal revoked = staff();
    new PostgresStaffAllowlistRepository(runtime.dataSource()).revoke(revoked.userId(), 0, "test:seed", "revoke");
    UUID staffOwnAccount = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    repo.bootstrapActive(staffOwnAccount, "seed");
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.set(new UserPrincipal(UUID.randomUUID(), null, null), user, AccountRestriction.GlobalLock))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.set(revoked, user, AccountRestriction.GlobalLock)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.clear(new UserPrincipal(staffOwnAccount, null, null), staffOwnAccount, AccountRestriction.GlobalLock))
        .as("no staff principal changes its own restrictions")
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.set(new ServicePrincipal("core"), user, AccountRestriction.GlobalLock)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.set(SystemPrincipal.INSTANCE, user, AccountRestriction.GlobalLock)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> store.change(user, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, UUID.randomUUID(), "direct"))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> store.change(user, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, revoked.userId(), "direct"))
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> store.change(staffOwnAccount, 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staffOwnAccount, "direct"))
        .isInstanceOf(ForbiddenException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void restrictionsAreOrthogonalToStanding_aSuspendedOrPendingAccountCanBeLocked() {
    UUID suspended = account();
    repo.applyTransition(suspended, 0, AccountStandingState.Suspended, "seed");
    UUID pending = account();
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), pending);
    UserPrincipal staff = staff();

    assertThat(service.set(staff, suspended, AccountRestriction.GlobalLock).restrictions().standing()).isEqualTo(AccountStandingState.Suspended);
    assertThat(service.set(staff, pending, AccountRestriction.StepUpRequired).restrictions().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    // and a standing transition keeps the restriction in force
    repo.applyTransition(suspended, 2, AccountStandingState.Active, "reactivate");
    assertThat(store.current(suspended).orElseThrow().restrictions()).containsExactly(AccountRestriction.GlobalLock);
  }

  @Test
  void standingAndRestrictionFactsShareOneMonotonicAccountClock_aStaleStandingWriterIsRefused() {
    UUID user = account();
    UserPrincipal staff = staff();
    repo.applyTransition(user, 0, AccountStandingState.Suspended, "suspend"); // v1
    service.set(staff, user, AccountRestriction.StepUpRequired); // v2
    assertThatThrownBy(() -> repo.applyTransition(user, 1, AccountStandingState.Active, "stale"))
        .as("a writer that read v1 before the restriction change is stale")
        .isInstanceOf(StaleAccountStandingVersionException.class);
    repo.applyTransition(user, 2, AccountStandingState.Active, "reactivate"); // v3
    service.clear(staff, user, AccountRestriction.StepUpRequired); // v4

    List<Long> versions = new ArrayList<>();
    for (String json : AccountLifecycleSnapshots.accountEnvelopes(owner, user)) {
      versions.add(AccountEventContract.parse(json).get("aggregateVersion").asLong());
    }
    assertThat(versions).containsExactly(1L, 2L, 3L, 4L);
  }

  @Test
  void aGlobalLockRefusesTheSelfServiceDeletionRequest_atTheDatabase() {
    UUID user = account();
    service.set(staff(), user, AccountRestriction.GlobalLock);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> new PostgresAccountDeletionRequestStore(runtime.dataSource()).requestDeletion(user, 1, "self"))
        .isInstanceOf(AccountGloballyLockedException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aStepUpRestrictionDoesNotBlockTheDatabaseCommand_itIsAnEdgeFreshnessRule() {
    UUID user = account();
    service.set(staff(), user, AccountRestriction.StepUpRequired);
    assertThat(new PostgresAccountDeletionRequestStore(runtime.dataSource()).requestDeletion(user, 1, "self").standing())
        .isEqualTo(AccountStandingState.PendingDeletion);
  }

  @Test
  void aTerminatedAccountsRestrictionsAreFinal_andAStaleVersionIsRefused() {
    UUID terminated = account();
    AccountLifecycleSeeds.terminate(runtime.dataSource(), terminated);
    UUID active = account();
    UserPrincipal staff = staff();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.set(staff, terminated, AccountRestriction.GlobalLock)).isInstanceOf(AccountRestrictionChangeNotAllowedException.class);
    assertThatThrownBy(() -> store.change(active, 4, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff.userId(), "stale"))
        .isInstanceOf(StaleAccountStandingVersionException.class);
    assertThatThrownBy(() -> store.change(UUID.randomUUID(), 0, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff.userId(), "x"))
        .isInstanceOf(StaleAccountStandingVersionException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aRolledBackChangeLeavesNoRestrictionNoAuditNoEventAndTheVersion() throws Exception {
    UUID user = account();
    UserPrincipal staff = staff();
    String before = AccountLifecycleSnapshots.snapshot(owner);
    try (Connection c = runtime.dataSource().getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
          c.prepareStatement("SELECT * FROM account_lifecycle.change_account_restriction(?::uuid, 0, 'global_lock', 'set', ?::uuid, 'rollback')")) {
        ps.setString(1, user.toString());
        ps.setString(2, staff.userId().toString());
        ps.executeQuery().close();
      }
      c.rollback();
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void theRuntimeHasNoRawDmlOnTheRestrictionTablesOrTheInternalHelpers_andTheBackfillRoleNothing() {
    UUID user = account();
    JdbcClient app = runtime.jdbc();
    for (String sql :
        List.of(
            "INSERT INTO account_lifecycle.account_restriction (user_id, restriction, status_version) VALUES ('" + user + "'::uuid, 'global_lock', 0)",
            "DELETE FROM account_lifecycle.account_restriction",
            "INSERT INTO account_lifecycle.account_restriction_transition (user_id, restriction, restriction_change, status_version, actor_reference, reason)"
                + " VALUES ('" + user + "'::uuid, 'global_lock', 'set', 0, 'staff:" + user + "', 'x')",
            "SELECT account_lifecycle.deletion_grace_window(30)", // V015 internal window bound (W2-OWN-5)
            "SELECT account_lifecycle.append_account_restrictions_changed('" + user + "'::uuid, 'global_lock', 'set', ARRAY['global_lock'], 1)",
            "SELECT account_lifecycle.append_account_deletion_cancelled('" + user + "'::uuid, 'active', 1, 'c')",
            "SELECT * FROM account_lifecycle.transition_standing_audited('" + user + "'::uuid, 0, 'suspended', 'x', 'c', NULL)")) {
      assertThatThrownBy(() -> app.sql(sql).query().listOfRows()).as(sql).hasStackTraceContaining("permission denied");
    }
    ContextBoundDataSource backfill = p.backfillDataSource();
    assertThatThrownBy(
            () -> backfill.jdbc()
                .sql("SELECT * FROM account_lifecycle.change_account_restriction(?::uuid, 0, 'global_lock', 'set', gen_random_uuid(), 'x')")
                .param(user.toString())
                .query()
                .listOfRows())
        .hasStackTraceContaining("permission denied");
    assertThatThrownBy(() -> backfill.jdbc().sql("SELECT count(*) FROM account_lifecycle.account_restriction").query().listOfRows())
        .hasStackTraceContaining("permission denied");
  }

  @Test
  void theRestrictionHistoryIsAppendOnly_evenForTheSchemaOwner() {
    UUID user = account();
    service.set(staff(), user, AccountRestriction.GlobalLock);
    assertThatThrownBy(() -> owner.sql("UPDATE account_lifecycle.account_restriction_transition SET reason = 'rewritten'").update())
        .hasStackTraceContaining("append-only");
    assertThatThrownBy(() -> owner.sql("DELETE FROM account_lifecycle.account_restriction_transition").update()).hasStackTraceContaining("append-only");
  }
}
