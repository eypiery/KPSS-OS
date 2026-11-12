package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.deletion.AccountDeletionCancellationNotAllowedException;
import dev.kpssos.platform.account.deletion.AccountDeletionRequestNotAllowedException;
import dev.kpssos.platform.account.deletion.AccountTerminationNotAllowedException;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionLifecycleStore;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionRequestStore;
import dev.kpssos.platform.account.restriction.AccountRestrictionChangeNotAllowedException;
import dev.kpssos.platform.account.restriction.PostgresAccountRestrictionStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the W2-OWN-1 transition matrix (decided 2026-11-11 by delegated owner authority) as the DATABASE
 * enforces it (V014): the SQL matrix equals the Java mirror cell for cell, the generic V004 primitive performs only
 * {@code active <-> suspended}, and {@code terminated} is final for EVERY granted primitive. Every refusal leaves the
 * database unchanged.
 */
class AccountTransitionMatrixIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private UUID account(AccountStandingState standing) {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    switch (standing) {
      case Active -> {}
      case Suspended -> repo.applyTransition(user, 0, AccountStandingState.Suspended, "seed");
      case PendingDeletion -> AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user);
      case Terminated -> AccountLifecycleSeeds.terminate(runtime.dataSource(), user);
    }
    return user;
  }

  @Test
  void theDatabaseMatrixEqualsTheJavaMirror_cellForCell() {
    int permitted = 0;
    for (AccountStandingState from : AccountStandingState.values()) {
      for (AccountStandingState to : AccountStandingState.values()) {
        Boolean sql =
            owner.sql("SELECT account_lifecycle.standing_transition_permitted(?, ?)")
                .params(from.wireValue(), to.wireValue())
                .query(Boolean.class)
                .single();
        assertThat(sql).as("%s -> %s", from.wireValue(), to.wireValue()).isEqualTo(AccountStandingTransitionMatrix.permits(from, to));
        if (Boolean.TRUE.equals(sql)) permitted++;
      }
    }
    assertThat(permitted).isEqualTo(AccountStandingTransitionMatrixTest.PERMITTED.size()).isEqualTo(7);
    assertThat(owner.sql("SELECT account_lifecycle.standing_transition_permitted(NULL, 'active')").query(Boolean.class).single()).isFalse();
  }

  @Test
  void theGenericPrimitivePerformsOnlyActiveSuspended_everyOtherEdgeIsRefusedWithNoWrite() {
    UUID active = account(AccountStandingState.Active);
    UUID suspended = account(AccountStandingState.Suspended);
    UUID pending = account(AccountStandingState.PendingDeletion);
    UUID terminated = account(AccountStandingState.Terminated);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    record Attempt(UUID user, long version, AccountStandingState target) {}
    long pv = repo.findByUserId(pending).orElseThrow().statusVersion();
    long tv = repo.findByUserId(terminated).orElseThrow().statusVersion();
    for (Attempt a :
        List.of(
            new Attempt(active, 0, AccountStandingState.Active), // no self transition
            new Attempt(active, 0, AccountStandingState.PendingDeletion), // only through request_account_deletion
            new Attempt(active, 0, AccountStandingState.Terminated), // never directly
            new Attempt(suspended, 1, AccountStandingState.Suspended),
            new Attempt(suspended, 1, AccountStandingState.PendingDeletion),
            new Attempt(suspended, 1, AccountStandingState.Terminated),
            new Attempt(pending, pv, AccountStandingState.Active), // only through cancel_account_deletion
            new Attempt(pending, pv, AccountStandingState.Suspended),
            new Attempt(pending, pv, AccountStandingState.Terminated), // only through the termination primitives
            new Attempt(terminated, tv, AccountStandingState.Active), // terminated is final
            new Attempt(terminated, tv, AccountStandingState.Suspended),
            new Attempt(terminated, tv, AccountStandingState.PendingDeletion))) {
      assertThatThrownBy(() -> repo.applyTransition(a.user(), a.version(), a.target(), "illegal"))
          .as("%s -> %s", repo.findByUserId(a.user()).orElseThrow().standing().wireValue(), a.target().wireValue())
          .isInstanceOf(IllegalAccountStandingTransitionException.class);
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aStaleVersionIsStillReportedAsStale_beforeTheMatrixIsEvaluated() {
    UUID active = account(AccountStandingState.Active);
    assertThatThrownBy(() -> repo.applyTransition(active, 5, AccountStandingState.Terminated, "stale"))
        .isInstanceOf(StaleAccountStandingVersionException.class);
  }

  @Test
  void terminatedIsFinal_forEveryGrantedPrimitive() {
    UUID terminated = account(AccountStandingState.Terminated);
    long v = repo.findByUserId(terminated).orElseThrow().statusVersion();
    UUID staff = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    PostgresAccountDeletionLifecycleStore lifecycle = new PostgresAccountDeletionLifecycleStore(runtime.dataSource());
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> new PostgresAccountDeletionRequestStore(runtime.dataSource()).requestDeletion(terminated, v, "x"))
        .isInstanceOf(AccountDeletionRequestNotAllowedException.class);
    assertThatThrownBy(() -> lifecycle.cancelDeletion(terminated, v, "x", AccountDeletionGracePeriod.standard())).isInstanceOf(AccountDeletionCancellationNotAllowedException.class);
    assertThatThrownBy(() -> lifecycle.terminateExpired(terminated, v, "x", AccountDeletionGracePeriod.standard())).isInstanceOf(AccountTerminationNotAllowedException.class);
    assertThatThrownBy(() -> lifecycle.terminateByStaff(terminated, v, staff, "x")).isInstanceOf(AccountTerminationNotAllowedException.class);
    assertThatThrownBy(() -> repo.applyTransition(terminated, v, AccountStandingState.Active, "x"))
        .isInstanceOf(IllegalAccountStandingTransitionException.class);
    assertThatThrownBy(
            () -> new PostgresAccountRestrictionStore(runtime.dataSource())
                .change(terminated, v, AccountRestriction.GlobalLock, AccountRestrictionChange.Set, staff, "x"))
        .isInstanceOf(AccountRestrictionChangeNotAllowedException.class);
    assertThat(repo.bootstrapActive(terminated, "late-backfill").standing()).as("never resurrected").isEqualTo(AccountStandingState.Terminated);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void theAuditActorIsRecordedForEveryDatabaseEstablishedActor_andNullForTheGenericPrimitive() {
    UUID user = account(AccountStandingState.Active);
    repo.applyTransition(user, 0, AccountStandingState.Suspended, "admin");
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user);
    AccountLifecycleSeeds.terminate(runtime.dataSource(), user);
    List<AccountStandingTransition> history = repo.transitionsFor(user);
    assertThat(history).extracting(AccountStandingTransition::newStanding)
        .containsExactly(AccountStandingState.Active, AccountStandingState.Suspended, AccountStandingState.PendingDeletion, AccountStandingState.Terminated);
    assertThat(history.get(0).actorReference()).isNull();
    assertThat(history.get(1).actorReference()).isNull();
    assertThat(history.get(2).actorReference()).isEqualTo("user:" + user);
    assertThat(history.get(3).actorReference()).startsWith("staff:").isNotEqualTo("staff:" + user);
    assertThatThrownBy(
            () -> owner.sql("INSERT INTO account_lifecycle.account_standing_transition (user_id, new_standing, status_version, reason, actor_reference)"
                    + " VALUES (gen_random_uuid(), 'active', 0, 'x', 'admin:everyone')")
                .update())
        .as("the actor reference is a closed shape")
        .hasStackTraceContaining("chk_ast_actor_reference");
  }
}
