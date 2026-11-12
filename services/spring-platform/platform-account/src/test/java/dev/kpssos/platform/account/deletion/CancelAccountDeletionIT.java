package dev.kpssos.platform.account.deletion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountLifecycleSqlStates;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.AccountLifecycleSeeds;
import dev.kpssos.platform.account.AccountLifecycleSnapshots;
import dev.kpssos.platform.account.AccountStandingTransition;
import dev.kpssos.platform.account.AllowlistAccountStaffAuthority;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.PostgresStaffAllowlistRepository;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.account.events.AccountEventContract;
import dev.kpssos.platform.account.restriction.ChangeAccountRestrictionService;
import dev.kpssos.platform.account.restriction.PostgresAccountRestrictionStore;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Duration;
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
 * Real PostgreSQL 17 — {@code CancelAccountDeletion} (W2-OWN-1, decided 2026-11-11 by delegated owner authority) over the
 * V015 primitive: back to EXACTLY the standing before the request, only inside the grace window (W2-OWN-5, decided
 * 2026-11-11 by delegated owner authority: 30 days by default), as its own audited transition
 * with {@code account.status.changed} + {@code account.deletion_cancelled} sharing one correlation id. Every refusal
 * leaves the database unchanged.
 */
class CancelAccountDeletionIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private CancelAccountDeletionService service;
  private RequestAccountDeletionService request;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    service =
        new CancelAccountDeletionService(
            repo, new PostgresAccountDeletionLifecycleStore(runtime.dataSource()), AccountDeletionGracePeriod.standard());
    request = new RequestAccountDeletionService(repo, new PostgresAccountDeletionRequestStore(runtime.dataSource()));
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private static UserPrincipal self(UUID user) {
    return new UserPrincipal(user, null, "authenticated");
  }

  private UUID pendingFrom(AccountStandingState prior) {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    if (prior == AccountStandingState.Suspended) {
      repo.applyTransition(user, 0, AccountStandingState.Suspended, "seed");
    }
    request.request(self(user), user);
    return user;
  }

  @Test
  void anActiveRequestCancelsBackToActive_withBothSchemaValidEventsSharingOneCorrelation() {
    UUID user = pendingFrom(AccountStandingState.Active);

    CancelAccountDeletionService.Result result = service.cancel(self(user), user);

    assertThat(result.outcome()).isEqualTo(CancelAccountDeletionService.Outcome.CANCELLED);
    assertThat(result.standing().standing()).isEqualTo(AccountStandingState.Active);
    assertThat(result.standing().statusVersion()).isEqualTo(2);
    AccountStandingTransition last = repo.transitionsFor(user).get(2);
    assertThat(last.previousStanding()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(last.newStanding()).isEqualTo(AccountStandingState.Active);
    assertThat(last.reason()).isEqualTo(CancelAccountDeletionService.REASON);
    assertThat(last.actorReference()).isEqualTo("user:" + user);

    List<String> status = AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed");
    List<String> cancelled = AccountLifecycleSnapshots.envelopes(owner, user, "account.deletion_cancelled");
    assertThat(status).hasSize(2);
    assertThat(cancelled).hasSize(1);
    JsonNode s = AccountEventContract.parse(status.get(1));
    JsonNode c = AccountEventContract.parse(cancelled.get(0));
    AccountEventContract.assertStatusChangedParity(s);
    AccountEventContract.assertDeletionCancelledParity(c);
    assertThat(s.get("payload").get("standing").asText()).isEqualTo("active");
    assertThat(s.get("payload").get("change").asText()).isEqualTo("reactivated");
    assertThat(c.get("payload").get("restoredStanding").asText()).isEqualTo("active");
    assertThat(c.get("aggregateVersion").asLong()).isEqualTo(s.get("aggregateVersion").asLong()).isEqualTo(2);
    assertThat(c.get("correlationId").asText()).isEqualTo(s.get("correlationId").asText());
    JsonNode requested = AccountEventContract.parse(AccountLifecycleSnapshots.envelopes(owner, user, "account.deletion_requested").get(0));
    assertThat(requested.get("aggregateVersion").asLong())
        .as("the request orders strictly before its cancellation on the one account sequence")
        .isEqualTo(1)
        .isLessThan(c.get("aggregateVersion").asLong());
  }

  @Test
  void aSuspendedRequestCancelsBackToSuspended_neverToActive() {
    UUID user = pendingFrom(AccountStandingState.Suspended);

    CancelAccountDeletionService.Result result = service.cancel(self(user), user);

    assertThat(result.standing().standing()).isEqualTo(AccountStandingState.Suspended);
    assertThat(result.standing().statusVersion()).isEqualTo(3);
    JsonNode s = AccountEventContract.parse(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed").get(2));
    assertThat(s.get("payload").get("standing").asText()).isEqualTo("suspended");
    assertThat(s.get("payload").get("change").asText()).isEqualTo("suspended");
    JsonNode c = AccountEventContract.parse(AccountLifecycleSnapshots.envelopes(owner, user, "account.deletion_cancelled").get(0));
    assertThat(c.get("payload").get("restoredStanding").asText()).isEqualTo("suspended");
  }

  @Test
  void aRepeatedCancellationIsIdempotent_noSecondTransitionNoSecondEvent() {
    UUID user = pendingFrom(AccountStandingState.Active);
    service.cancel(self(user), user);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThat(service.cancel(self(user), user).outcome()).isEqualTo(CancelAccountDeletionService.Outcome.ALREADY_CANCELLED);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aConcurrentDoubleCancellationYieldsExactlyOneTransitionAndOneCancellationEvent() throws Exception {
    UUID user = pendingFrom(AccountStandingState.Active);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Callable<CancelAccountDeletionService.Result>> calls =
          List.of(() -> service.cancel(self(user), user), () -> service.cancel(self(user), user), () -> service.cancel(self(user), user),
              () -> service.cancel(self(user), user));
      long cancelled = 0;
      for (Future<CancelAccountDeletionService.Result> f : pool.invokeAll(calls)) {
        if (f.get().outcome() == CancelAccountDeletionService.Outcome.CANCELLED) cancelled++;
      }
      assertThat(cancelled).isEqualTo(1);
    } finally {
      pool.shutdownNow();
    }
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.deletion_cancelled")).hasSize(1);
    assertThat(repo.transitionsFor(user)).hasSize(3);
  }

  @Test
  void insideTheThirtyDayWindowItIsAccepted_afterTheWindowItIsRefusedWithNoWrite() {
    UUID inside = pendingFrom(AccountStandingState.Active);
    AccountLifecycleSeeds.backdateDeletionRequest(p.ownerConnection(), inside, Duration.ofDays(30).minusMinutes(5));
    assertThat(service.cancel(self(inside), inside).outcome()).isEqualTo(CancelAccountDeletionService.Outcome.CANCELLED);

    UUID expired = pendingFrom(AccountStandingState.Active);
    AccountLifecycleSeeds.backdateDeletionRequest(p.ownerConnection(), expired, Duration.ofDays(30).plusMinutes(5));
    String before = AccountLifecycleSnapshots.snapshot(owner);
    assertThatThrownBy(() -> service.cancel(self(expired), expired))
        .isInstanceOfSatisfying(
            AccountDeletionGraceWindowException.class, e -> assertThat(e.reason()).isEqualTo(AccountDeletionGraceWindowException.Reason.EXPIRED));
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
    assertThat(repo.findByUserId(expired).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
  }

  @Test
  void theDatabaseItselfRefusesAMissingOrOutOfBoundsWindow_withNoWrite() {
    UUID user = pendingFrom(AccountStandingState.Active);
    long v = repo.findByUserId(user).orElseThrow().statusVersion();
    String before = AccountLifecycleSnapshots.snapshot(owner);
    for (String days : List.of("0", "366", "NULL")) {
      assertThatThrownBy(
              () -> runtime.jdbc()
                  .sql("SELECT * FROM account_lifecycle.cancel_account_deletion(?::uuid, ?, 'direct', " + days + "::integer)")
                  .params(user.toString(), v)
                  .query()
                  .listOfRows())
          .as("grace days %s", days)
          .satisfies(e -> assertThat(AccountLifecycleSqlStates.of(e)).isEqualTo(AccountLifecycleSqlStates.GRACE_POLICY_UNDEFINED));
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void anAccountWithNoPendingRequestIsRefused_andAnUnknownOneIsNotFound() {
    UUID active = UUID.randomUUID();
    repo.bootstrapActive(active, "seed");
    UUID terminated = UUID.randomUUID();
    repo.bootstrapActive(terminated, "seed");
    AccountLifecycleSeeds.terminate(runtime.dataSource(), terminated);
    UUID stranger = UUID.randomUUID();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.cancel(self(active), active)).isInstanceOf(AccountDeletionCancellationNotAllowedException.class);
    assertThatThrownBy(() -> service.cancel(self(terminated), terminated)).isInstanceOf(AccountDeletionCancellationNotAllowedException.class);
    assertThatThrownBy(() -> service.cancel(self(stranger), stranger)).isInstanceOf(NotFoundException.class);
    PostgresAccountDeletionLifecycleStore store = new PostgresAccountDeletionLifecycleStore(runtime.dataSource());
    assertThatThrownBy(() -> store.cancelDeletion(active, 0, "direct", AccountDeletionGracePeriod.standard())).isInstanceOf(AccountDeletionCancellationNotAllowedException.class);
    assertThatThrownBy(() -> store.cancelDeletion(active, 9, "direct", AccountDeletionGracePeriod.standard())).isInstanceOf(StaleAccountStandingVersionException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void onlyTheAccountOwnerMayCancel_everyOtherPrincipalIsRefusedWithNoWrite() {
    UUID user = pendingFrom(AccountStandingState.Active);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.cancel(self(UUID.randomUUID()), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.cancel(new ServicePrincipal("some-worker"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.cancel(SystemPrincipal.INSTANCE, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.cancel(null, user)).isInstanceOf(ForbiddenException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aGloballyLockedAccountCannotCancel_W2Own2() {
    UUID user = pendingFrom(AccountStandingState.Active);
    UUID staff = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    new ChangeAccountRestrictionService(
            new PostgresAccountRestrictionStore(runtime.dataSource()),
            new AllowlistAccountStaffAuthority(new PostgresStaffAllowlistRepository(runtime.dataSource()), repo))
        .set(new UserPrincipal(staff, null, null), user, AccountRestriction.GlobalLock);
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.cancel(self(user), user)).isInstanceOf(AccountGloballyLockedException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void anAlreadyCancelledButNowLockedAccountIsRefused_neverAnsweredAlreadyCancelled_W2Own2() {
    UUID user = pendingFrom(AccountStandingState.Active);
    service.cancel(self(user), user);
    UUID staff = AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    new PostgresAccountRestrictionStore(runtime.dataSource())
        .change(user, 2, AccountRestriction.GlobalLock, dev.kpssos.contracts.generated.AccountRestrictionChange.Set, staff, "lock");
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.cancel(self(user), user)).isInstanceOf(AccountGloballyLockedException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aRolledBackCancellationLeavesNoTransitionNoEventAndThePendingStanding() throws Exception {
    UUID user = pendingFrom(AccountStandingState.Active);
    String before = AccountLifecycleSnapshots.snapshot(owner);
    try (Connection c = runtime.dataSource().getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps = c.prepareStatement("SELECT * FROM account_lifecycle.cancel_account_deletion(?::uuid, 1, 'rollback', 30)")) {
        ps.setString(1, user.toString());
        ps.executeQuery().close();
      }
      c.rollback();
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
    assertThat(repo.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
  }

  @Test
  void theBackfillRoleCannotCancel() {
    UUID user = pendingFrom(AccountStandingState.Active);
    ContextBoundDataSource backfill = p.backfillDataSource();
    assertThatThrownBy(
            () -> backfill.jdbc().sql("SELECT * FROM account_lifecycle.cancel_account_deletion(?::uuid, 1, 'x', 30)").param(user.toString()).query().listOfRows())
        .hasStackTraceContaining("permission denied");
  }
}
