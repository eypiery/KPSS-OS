package dev.kpssos.platform.account.deletion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.events.AccountEventContract;
import dev.kpssos.platform.foundation.auth.ServicePrincipal;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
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
 * Real PostgreSQL 17 — Wave 2 gap S2: the narrow {@code RequestAccountDeletion} rule
 * ({@code active -> pending_deletion} only) over the V013 primitive. Every refusal leaves the
 * database byte-for-byte unchanged; an accepted request writes the tombstone, one immutable
 * transition, one {@code account.status.changed (deletion_requested)} and one
 * {@code account.deletion_requested}, sharing one correlation id.
 */
class RequestAccountDeletionIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private RequestAccountDeletionService service;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    service = new RequestAccountDeletionService(repo, new PostgresAccountDeletionRequestStore(runtime.dataSource()));
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private static UserPrincipal self(UUID user) {
    return new UserPrincipal(user, null, "authenticated");
  }

  /** standing + transitions + outbox, as one comparable string. */
  private String snapshot() {
    return owner.sql(
            "SELECT coalesce((SELECT string_agg(user_id || ':' || standing || ':' || status_version, ',' ORDER BY user_id) FROM account_lifecycle.account_standing), '')"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.account_standing_transition)"
                + " || '|' || (SELECT count(*) FROM account_lifecycle.outbox)")
        .query(String.class)
        .single();
  }

  private List<String> envelopes(UUID user, String type) {
    return owner
        .sql("SELECT envelope::text FROM account_lifecycle.outbox WHERE aggregate_id = ? AND event_type = ? ORDER BY outbox_seq")
        .params(user.toString(), type)
        .query(String.class)
        .list();
  }

  @Test
  void anActiveAccountMovesToPendingDeletionWithBothSchemaValidEventsSharingOneCorrelation() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");

    RequestAccountDeletionService.Result result = service.request(self(user), user);

    assertThat(result.outcome()).isEqualTo(RequestAccountDeletionService.Outcome.REQUESTED);
    assertThat(result.standing().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(result.standing().statusVersion()).isEqualTo(1);
    assertThat(repo.transitionsFor(user)).extracting(t -> t.newStanding()).containsExactly(AccountStandingState.Active, AccountStandingState.PendingDeletion);

    List<String> status = envelopes(user, "account.status.changed");
    List<String> deletion = envelopes(user, "account.deletion_requested");
    assertThat(status).hasSize(1);
    assertThat(deletion).hasSize(1);
    JsonNode s = AccountEventContract.parse(status.get(0));
    JsonNode d = AccountEventContract.parse(deletion.get(0));
    AccountEventContract.assertStatusChangedParity(s);
    AccountEventContract.assertDeletionRequestedParity(d);
    assertThat(s.get("payload").get("change").asText()).isEqualTo("deletion_requested");
    assertThat(s.get("payload").get("standing").asText()).isEqualTo("pending_deletion");
    assertThat(s.get("aggregateVersion").asLong()).isEqualTo(1);
    assertThat(d.get("correlationId").asText()).isEqualTo(s.get("correlationId").asText());
    assertThat(d.get("aggregateVersion").asLong())
        .as("account.deletion_requested carries the version its request transition wrote (orderable against a cancellation)")
        .isEqualTo(s.get("aggregateVersion").asLong())
        .isEqualTo(result.standing().statusVersion());
  }

  @Test
  void aGloballyLockedAccount_evenAlreadyPending_isRefused_neverAnsweredAlreadyRequested_W2Own2() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    service.request(self(user), user);
    UUID staff = dev.kpssos.platform.account.AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    new dev.kpssos.platform.account.restriction.PostgresAccountRestrictionStore(runtime.dataSource())
        .change(
            user,
            1,
            dev.kpssos.contracts.generated.AccountRestriction.GlobalLock,
            dev.kpssos.contracts.generated.AccountRestrictionChange.Set,
            staff,
            "lock");
    String before = snapshot();

    assertThatThrownBy(() -> service.request(self(user), user))
        .isInstanceOf(dev.kpssos.platform.account.AccountGloballyLockedException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void aRepeatedRequestIsIdempotent_noSecondTransitionNoSecondEvent() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    service.request(self(user), user);
    String before = snapshot();

    RequestAccountDeletionService.Result again = service.request(self(user), user);

    assertThat(again.outcome()).isEqualTo(RequestAccountDeletionService.Outcome.ALREADY_REQUESTED);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void aConcurrentDoubleRequestYieldsExactlyOneTombstoneTransitionAndOneDeletionEvent() throws Exception {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Callable<RequestAccountDeletionService.Result>> calls = List.of(
          () -> service.request(self(user), user),
          () -> service.request(self(user), user),
          () -> service.request(self(user), user),
          () -> service.request(self(user), user));
      long requested = 0;
      for (Future<RequestAccountDeletionService.Result> f : pool.invokeAll(calls)) {
        if (f.get().outcome() == RequestAccountDeletionService.Outcome.REQUESTED) requested++;
      }
      assertThat(requested).isEqualTo(1);
    } finally {
      pool.shutdownNow();
    }
    assertThat(envelopes(user, "account.deletion_requested")).hasSize(1);
    assertThat(envelopes(user, "account.status.changed")).hasSize(1);
    assertThat(repo.transitionsFor(user)).hasSize(2);
  }

  @Test
  void aSuspendedAccountMayRequestDeletion_W2Own1_withBothEventsAndTheOwnerAsTheAuditedActor() {
    UUID suspended = UUID.randomUUID();
    repo.bootstrapActive(suspended, "seed");
    repo.applyTransition(suspended, 0, AccountStandingState.Suspended, "seed");

    RequestAccountDeletionService.Result result = service.request(self(suspended), suspended);

    assertThat(result.outcome()).isEqualTo(RequestAccountDeletionService.Outcome.REQUESTED);
    assertThat(result.standing().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(result.standing().statusVersion()).isEqualTo(2);
    var last = repo.transitionsFor(suspended).get(2);
    assertThat(last.previousStanding()).isEqualTo(AccountStandingState.Suspended);
    assertThat(last.actorReference()).isEqualTo("user:" + suspended);
    assertThat(envelopes(suspended, "account.deletion_requested")).hasSize(1);
    assertThat(AccountEventContract.parse(envelopes(suspended, "account.deletion_requested").get(0)).get("aggregateVersion").asLong())
        .isEqualTo(2);
    JsonNode s = AccountEventContract.parse(envelopes(suspended, "account.status.changed").get(1));
    AccountEventContract.assertStatusChangedParity(s);
    assertThat(s.get("payload").get("change").asText()).isEqualTo("deletion_requested");
  }

  @Test
  void aTerminatedAccountIsRefused_andNothingIsWritten() {
    UUID terminated = UUID.randomUUID();
    repo.bootstrapActive(terminated, "seed");
    dev.kpssos.platform.account.AccountLifecycleSeeds.terminate(runtime.dataSource(), terminated);
    String before = snapshot();

    assertThatThrownBy(() -> service.request(self(terminated), terminated)).isInstanceOf(AccountDeletionRequestNotAllowedException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void theDatabasePrimitiveItselfRefusesPendingAndTerminatedStandings_andAStaleVersion() {
    UUID pending = UUID.randomUUID();
    repo.bootstrapActive(pending, "seed");
    dev.kpssos.platform.account.AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), pending);
    UUID terminated = UUID.randomUUID();
    repo.bootstrapActive(terminated, "seed");
    dev.kpssos.platform.account.AccountLifecycleSeeds.terminate(runtime.dataSource(), terminated);
    UUID active = UUID.randomUUID();
    repo.bootstrapActive(active, "seed");
    PostgresAccountDeletionRequestStore store = new PostgresAccountDeletionRequestStore(runtime.dataSource());
    String before = snapshot();

    assertThatThrownBy(() -> store.requestDeletion(pending, 1, "direct")).isInstanceOf(AccountDeletionRequestNotAllowedException.class);
    assertThatThrownBy(() -> store.requestDeletion(terminated, 2, "direct")).isInstanceOf(AccountDeletionRequestNotAllowedException.class);
    assertThatThrownBy(() -> store.requestDeletion(active, 7, "direct"))
        .isInstanceOf(dev.kpssos.platform.account.StaleAccountStandingVersionException.class);
    assertThatThrownBy(() -> store.requestDeletion(UUID.randomUUID(), 0, "direct"))
        .isInstanceOf(dev.kpssos.platform.account.StaleAccountStandingVersionException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void onlyTheAccountOwnerMayRequest_everyOtherPrincipalIsRefusedWithNoWrite() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    String before = snapshot();

    assertThatThrownBy(() -> service.request(self(UUID.randomUUID()), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(new ServicePrincipal("some-worker"), user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(null, user)).isInstanceOf(ForbiddenException.class);
    assertThatThrownBy(() -> service.request(self(UUID.randomUUID()), UUID.randomUUID())).isInstanceOf(ForbiddenException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void anUnknownAccountIsNotFound_andNothingIsCreated() {
    UUID stranger = UUID.randomUUID();
    String before = snapshot();
    assertThatThrownBy(() -> service.request(self(stranger), stranger)).isInstanceOf(NotFoundException.class);
    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  void theTombstoneIsKept_aLateBootstrapOrRegistrationNeverResurrectsIt() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    service.request(self(user), user);

    assertThat(repo.bootstrapActive(user, "late-backfill").standing()).isEqualTo(AccountStandingState.PendingDeletion);
    String outcome =
        runtime.jdbc()
            .sql("SELECT account_lifecycle.consume_account_registration('account-registration-shadow', ?::uuid, ?::uuid, 'late')")
            .params(UUID.randomUUID().toString(), user.toString())
            .query(String.class)
            .single();
    assertThat(outcome).isEqualTo("bootstrap_existing");
    assertThat(repo.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(repo.transitionsFor(user)).hasSize(2);
  }

  @Test
  void theBackfillRoleCannotRequestDeletion() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    ContextBoundDataSource backfill = p.backfillDataSource();
    assertThatThrownBy(
            () -> backfill.jdbc().sql("SELECT * FROM account_lifecycle.request_account_deletion(?::uuid, 0, 'x')").param(user.toString()).query().listOfRows())
        .hasStackTraceContaining("permission denied");
  }
}
