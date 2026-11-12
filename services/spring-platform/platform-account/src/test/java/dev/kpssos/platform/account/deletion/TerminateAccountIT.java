package dev.kpssos.platform.account.deletion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.AccountLifecycleSqlStates;
import dev.kpssos.platform.account.AccountLifecycleSeeds;
import dev.kpssos.platform.account.AccountLifecycleSnapshots;
import dev.kpssos.platform.account.AccountStandingTransition;
import dev.kpssos.platform.account.AllowlistAccountStaffAuthority;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.PostgresStaffAllowlistRepository;
import dev.kpssos.platform.account.events.AccountEventContract;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.SystemPrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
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
 * Real PostgreSQL 17 — termination (W2-OWN-1, decided 2026-11-11 by delegated owner authority) over the V015 system
 * primitive and the V014 staff primitive: {@code pending_deletion -> terminated} only, by the system once the grace window
 * has expired (W2-OWN-5, decided 2026-11-11 by delegated owner authority: 30 days by default, configurable 1..365, re-checked
 * by the database) or by an active staff principal explicitly (never on its own account); one audited transition + one
 * {@code account.status.changed (terminated)}. Every refusal leaves the database unchanged.
 */
class TerminateAccountIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private PostgresStaffAllowlistRepository allowlist;
  private TerminateAccountService service;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    allowlist = new PostgresStaffAllowlistRepository(runtime.dataSource());
    service =
        new TerminateAccountService(
            repo,
            new PostgresAccountDeletionLifecycleStore(runtime.dataSource()),
            new AllowlistAccountStaffAuthority(allowlist, repo),
            AccountDeletionGracePeriod.standard());
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private UUID pending() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user);
    return user;
  }

  private UserPrincipal staff() {
    return new UserPrincipal(AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource()), null, null);
  }

  // ---- the system path ----------------------------------------------------------------------------------------------

  private void requestedAgo(UUID user, Duration age) {
    AccountLifecycleSeeds.backdateDeletionRequest(p.ownerConnection(), user, age);
  }

  @Test
  void theDatabaseItselfRefusesAMissingOrOutOfBoundsWindow_beforeReadingTheTarget_withNoWrite() {
    UUID user = pending();
    requestedAgo(user, Duration.ofDays(400));
    long v = repo.findByUserId(user).orElseThrow().statusVersion();
    String before = AccountLifecycleSnapshots.snapshot(owner);
    for (String days : List.of("0", "-1", "366", "NULL")) {
      assertThatThrownBy(
              () -> runtime.jdbc()
                  .sql("SELECT * FROM account_lifecycle.terminate_expired_account_deletion(?::uuid, ?, 'direct', " + days + "::integer)")
                  .params(user.toString(), v)
                  .query()
                  .listOfRows())
          .as("grace days %s", days)
          .satisfies(e -> assertThat(AccountLifecycleSqlStates.of(e)).isEqualTo(AccountLifecycleSqlStates.GRACE_POLICY_UNDEFINED));
    }
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
    assertThat(repo.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
  }

  @Test
  void theDefaultWindowIsThirtyDays_beforeItExpiresTheSystemIsRefused_afterItTheAccountIsTerminatedAsTheSystem() {
    UUID user = pending();
    requestedAgo(user, Duration.ofDays(30).minusMinutes(5));
    String before = AccountLifecycleSnapshots.snapshot(owner);
    assertThatThrownBy(() -> service.terminateExpired(SystemPrincipal.INSTANCE, user))
        .isInstanceOfSatisfying(
            AccountDeletionGraceWindowException.class,
            e -> assertThat(e.reason()).isEqualTo(AccountDeletionGraceWindowException.Reason.NOT_EXPIRED));
    assertThat(service.sweepExpired(SystemPrincipal.INSTANCE, 50)).isZero();
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed")).hasSize(1);

    requestedAgo(user, Duration.ofDays(30).plusMinutes(5));
    TerminateAccountService.Result result = service.terminateExpired(SystemPrincipal.INSTANCE, user);

    assertThat(result.outcome()).isEqualTo(TerminateAccountService.Outcome.TERMINATED);
    assertThat(result.standing().standing()).isEqualTo(AccountStandingState.Terminated);
    AccountStandingTransition last = repo.transitionsFor(user).get(2);
    assertThat(last.previousStanding()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(last.actorReference()).isEqualTo("system");
    assertThat(last.reason()).isEqualTo(TerminateAccountService.SYSTEM_REASON);
    JsonNode s = AccountEventContract.parse(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed").get(1));
    AccountEventContract.assertStatusChangedParity(s);
    assertThat(s.get("payload").get("change").asText()).isEqualTo("terminated");
    assertThat(s.get("aggregateVersion").asLong()).isEqualTo(2);
  }

  @Test
  void aConfiguredWindowIsHonoured_aSevenDayWindowTerminatesWhatTheDefaultStillProtects() {
    UUID user = pending();
    requestedAgo(user, Duration.ofDays(8));
    String before = AccountLifecycleSnapshots.snapshot(owner);
    assertThatThrownBy(() -> service.terminateExpired(SystemPrincipal.INSTANCE, user))
        .as("8 days < the 30-day default")
        .isInstanceOf(AccountDeletionGraceWindowException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);

    TerminateAccountService sevenDays =
        new TerminateAccountService(
            repo,
            new PostgresAccountDeletionLifecycleStore(runtime.dataSource()),
            new AllowlistAccountStaffAuthority(allowlist, repo),
            new AccountDeletionGracePeriod(7));
    assertThat(sevenDays.terminateExpired(SystemPrincipal.INSTANCE, user).outcome()).isEqualTo(TerminateAccountService.Outcome.TERMINATED);
    assertThat(repo.transitionsFor(user).get(2).actorReference()).isEqualTo("system");
  }

  @Test
  void theSweepTerminatesExactlyTheExpiredPendingDeletions_andIsIdempotent() {
    UUID first = pending();
    UUID second = pending();
    UUID stillInside = pending();
    UUID active = UUID.randomUUID();
    repo.bootstrapActive(active, "seed");
    requestedAgo(first, Duration.ofDays(31));
    requestedAgo(second, Duration.ofDays(30).plusMinutes(1));
    requestedAgo(stillInside, Duration.ofDays(29));

    assertThat(service.sweepExpired(SystemPrincipal.INSTANCE, 50)).isEqualTo(2);
    assertThat(repo.findByUserId(first).orElseThrow().standing()).isEqualTo(AccountStandingState.Terminated);
    assertThat(repo.findByUserId(second).orElseThrow().standing()).isEqualTo(AccountStandingState.Terminated);
    assertThat(repo.findByUserId(stillInside).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(repo.findByUserId(active).orElseThrow().standing()).isEqualTo(AccountStandingState.Active);

    String before = AccountLifecycleSnapshots.snapshot(owner);
    assertThat(service.sweepExpired(SystemPrincipal.INSTANCE, 50)).isZero();
    assertThat(service.terminateExpired(SystemPrincipal.INSTANCE, first).outcome()).isEqualTo(TerminateAccountService.Outcome.ALREADY_TERMINATED);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  // ---- the staff path -----------------------------------------------------------------------------------------------

  @Test
  void anActiveStaffPrincipalTerminatesExplicitly_regardlessOfTheGraceWindow() {
    UUID user = pending();
    UserPrincipal staff = staff();

    TerminateAccountService.Result result = service.terminateByStaff(staff, user);

    assertThat(result.outcome()).isEqualTo(TerminateAccountService.Outcome.TERMINATED);
    AccountStandingTransition last = repo.transitionsFor(user).get(2);
    assertThat(last.actorReference()).isEqualTo("staff:" + staff.userId());
    assertThat(last.reason()).isEqualTo(TerminateAccountService.STAFF_REASON);
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed")).hasSize(2);
  }

  @Test
  void nonStaffRevokedStaffSelfWorkloadAndSystemAreRefusedOnTheStaffPath_withNoWrite() {
    UUID user = pending();
    UserPrincipal revoked = staff();
    allowlist.revoke(revoked.userId(), 0, "test:seed", "revoke");
    UUID selfStaffAccount = UUID.randomUUID();
    repo.bootstrapActive(selfStaffAccount, "seed");
    allowlist.grant(selfStaffAccount, "test:seed", "seed.staff");
    AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), selfStaffAccount);
    UserPrincipal activeStaff = staff();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    assertThatThrownBy(() -> service.terminateByStaff(new UserPrincipal(UUID.randomUUID(), null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateByStaff(revoked, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateByStaff(new UserPrincipal(user, null, null), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateByStaff(new UserPrincipal(selfStaffAccount, null, null), selfStaffAccount))
        .as("a staff principal never terminates its own account")
        .isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateByStaff(new ServicePrincipal("core"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateByStaff(SystemPrincipal.INSTANCE, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.terminateExpired(activeStaff, user)).as("a staff user is not the system").isInstanceOf(ForbiddenException.class);
    assertThat(repo.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(repo.findByUserId(selfStaffAccount).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(standingsAndAudit()).isEqualTo(standingsAndAudit(before));
  }

  @Test
  void theDatabaseItselfRefusesANonStaffOrSelfActor_beforeReadingTheTarget() {
    UUID user = pending();
    long v = repo.findByUserId(user).orElseThrow().statusVersion();
    PostgresAccountDeletionLifecycleStore store = new PostgresAccountDeletionLifecycleStore(runtime.dataSource());
    String before = AccountLifecycleSnapshots.snapshot(owner);
    assertThatThrownBy(() -> store.terminateByStaff(user, v, UUID.randomUUID(), "direct")).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> store.terminateByStaff(UUID.randomUUID(), 0, UUID.randomUUID(), "direct"))
        .as("an unknown target is indistinguishable for an unauthorized caller")
        .isInstanceOf(ForbiddenException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void onlyAPendingDeletionCanBeTerminated_activeAndSuspendedNeverDirectly() {
    UUID active = UUID.randomUUID();
    repo.bootstrapActive(active, "seed");
    UUID suspended = UUID.randomUUID();
    repo.bootstrapActive(suspended, "seed");
    repo.applyTransition(suspended, 0, AccountStandingState.Suspended, "seed");
    UserPrincipal staff = staff();
    String before = AccountLifecycleSnapshots.snapshot(owner);

    for (UUID user : List.of(active, suspended)) {
      assertThatThrownBy(() -> service.terminateByStaff(staff, user)).isInstanceOf(AccountTerminationNotAllowedException.class);
      assertThatThrownBy(() -> service.terminateExpired(SystemPrincipal.INSTANCE, user)).isInstanceOf(AccountTerminationNotAllowedException.class);
    }
    PostgresAccountDeletionLifecycleStore store = new PostgresAccountDeletionLifecycleStore(runtime.dataSource());
    assertThatThrownBy(() -> store.terminateByStaff(active, 0, staff.userId(), "direct")).isInstanceOf(AccountTerminationNotAllowedException.class);
    assertThatThrownBy(() -> store.terminateExpired(suspended, 1, "direct", AccountDeletionGracePeriod.standard())).isInstanceOf(AccountTerminationNotAllowedException.class);
    assertThat(AccountLifecycleSnapshots.snapshot(owner)).isEqualTo(before);
  }

  @Test
  void aConcurrentDoubleTerminationYieldsExactlyOneTransitionAndOneEvent() throws Exception {
    UUID user = pending();
    UserPrincipal a = staff();
    UserPrincipal b = staff();
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Callable<TerminateAccountService.Result>> calls =
          List.of(() -> service.terminateByStaff(a, user), () -> service.terminateByStaff(b, user), () -> service.terminateByStaff(a, user),
              () -> service.terminateByStaff(b, user));
      long terminated = 0;
      for (Future<TerminateAccountService.Result> f : pool.invokeAll(calls)) {
        if (f.get().outcome() == TerminateAccountService.Outcome.TERMINATED) terminated++;
      }
      assertThat(terminated).isEqualTo(1);
    } finally {
      pool.shutdownNow();
    }
    assertThat(repo.transitionsFor(user)).hasSize(3);
    assertThat(AccountLifecycleSnapshots.envelopes(owner, user, "account.status.changed")).hasSize(2);
  }

  @Test
  void theBackfillRoleCannotTerminate() {
    UUID user = pending();
    ContextBoundDataSource backfill = p.backfillDataSource();
    for (String sql :
        List.of(
            "SELECT * FROM account_lifecycle.terminate_expired_account_deletion(?::uuid, 1, 'x', 30)",
            "SELECT * FROM account_lifecycle.terminate_account_by_staff(?::uuid, 1, gen_random_uuid(), 'x')")) {
      assertThatThrownBy(() -> backfill.jdbc().sql(sql).param(user.toString()).query().listOfRows()).as(sql).hasStackTraceContaining("permission denied");
    }
  }

  // the staff allow-list grant / revoke in the refusal test add audit-intent outbox rows of their own; compare only the
  // standing rows and the standing / restriction audit, which a refused termination must never touch
  private String standingsAndAudit() {
    return standingsAndAudit(AccountLifecycleSnapshots.snapshot(owner));
  }

  private static String standingsAndAudit(String snapshot) {
    String[] parts = snapshot.split("\\|", -1);
    return parts[0] + "|" + parts[1] + "|" + parts[3] + "|" + parts[4];
  }
}
