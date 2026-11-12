package dev.kpssos.platform.account.init;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.lazy.IdentityConfirmation;
import dev.kpssos.platform.account.lazy.LazyAccountStandingInitializer;
import dev.kpssos.platform.account.lazy.SyntheticIdentityConfirmation;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Wave 2 gap S3: lazy initialization of an unknown {@code sub}. A confirmed
 * identity gets the accepted {@code bootstrap_active_standing} baseline; an unconfirmed or
 * indeterminate one is denied with NO write; a tombstone is never touched; and racing the W2-C
 * backfill or the W2-D registration consumer still yields exactly one standing row and exactly one
 * initial transition per subject.
 */
class LazyInitializationRaceIT {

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

  private long rows(String table) {
    return owner.sql("SELECT count(*)::bigint FROM account_lifecycle." + table).query(Long.class).single();
  }

  private long transitionsFor(UUID user) {
    return owner
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  @Test
  void aConfirmedUnknownSubjectIsLazilyActivated_unconfirmedAndIndeterminateAreDeniedWithNoWrite() {
    UUID confirmed = UUID.randomUUID();
    UUID unconfirmed = UUID.randomUUID();
    UUID unknown = UUID.randomUUID();
    SyntheticIdentityConfirmation port =
        new SyntheticIdentityConfirmation().with(confirmed, IdentityConfirmation.CONFIRMED).with(unconfirmed, IdentityConfirmation.UNCONFIRMED);
    LazyAccountStandingInitializer lazy = new LazyAccountStandingInitializer(repo, port);

    LazyAccountStandingInitializer.Resolution ok = lazy.resolve(confirmed);
    assertThat(ok.disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.ESTABLISHED);
    assertThat(ok.standing().orElseThrow().standing()).isEqualTo(AccountStandingState.Active);
    assertThat(ok.standing().orElseThrow().statusVersion()).isZero();
    assertThat(repo.transitionsFor(confirmed)).singleElement().satisfies(t -> assertThat(t.reason()).isEqualTo("lazy-confirmed-identity"));

    long standingBefore = rows("account_standing");
    long transitionsBefore = rows("account_standing_transition");
    assertThat(lazy.resolve(unconfirmed).disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.DENIED_UNCONFIRMED);
    assertThat(lazy.resolve(unknown).disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.DENIED_INDETERMINATE);
    assertThat(rows("account_standing")).isEqualTo(standingBefore);
    assertThat(rows("account_standing_transition")).isEqualTo(transitionsBefore);
    assertThat(rows("outbox")).as("a lazy baseline is not a status change").isZero();

    assertThat(lazy.resolve(confirmed).disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.EXISTING);
    assertThat(transitionsFor(confirmed)).isEqualTo(1);
  }

  @Test
  void aTombstonedAccountIsNeverResurrected_evenIfTheProviderStillConfirmsIt() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    dev.kpssos.platform.account.AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user); // V014: the dedicated primitive
    LazyAccountStandingInitializer lazy =
        new LazyAccountStandingInitializer(repo, new SyntheticIdentityConfirmation().with(user, IdentityConfirmation.CONFIRMED));

    LazyAccountStandingInitializer.Resolution r = lazy.resolve(user);

    assertThat(r.disposition()).isEqualTo(LazyAccountStandingInitializer.Disposition.EXISTING);
    assertThat(r.standing().orElseThrow().standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(transitionsFor(user)).isEqualTo(2);
  }

  @Test
  void racingTheBackfillYieldsExactlyOneStandingAndOneInitialTransitionPerSubject() throws Exception {
    int n = 24;
    SyntheticIdentityConfirmation port = new SyntheticIdentityConfirmation();
    List<UUID> subjects = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      UUID subject = SyntheticIdentityEnumeration.deterministicUuid(500 + i);
      subjects.add(subject);
      port.with(subject, IdentityConfirmation.CONFIRMED);
    }
    SyntheticIdentityEnumeration.Builder source = SyntheticIdentityEnumeration.builder();
    subjects.forEach(s -> source.add(s, "active"));

    ContextBoundDataSource backfill = p.backfillDataSource();
    AccountInitializationTelemetry telemetry = new AccountInitializationTelemetry(OpenTelemetry.noop(), TestLoggers.noop());
    AccountInitializationRunner runner =
        new AccountInitializationRunner(new PostgresAccountInitializationStore(backfill.dataSource()), EnumerationBounds.small(), telemetry);
    LazyAccountStandingInitializer lazy = new LazyAccountStandingInitializer(repo, port);

    CountDownLatch start = new CountDownLatch(1);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Callable<Object>> work = new ArrayList<>();
      work.add(() -> {
        start.await();
        return runner.run(BatchId.of("lazy-race-backfill"), source.build(), 3);
      });
      for (int t = 0; t < 3; t++) {
        work.add(() -> {
          start.await();
          for (UUID s : subjects) lazy.resolve(s);
          return null;
        });
      }
      List<Future<Object>> futures = new ArrayList<>();
      for (Callable<Object> c : work) futures.add(pool.submit(c));
      start.countDown();
      for (Future<Object> f : futures) f.get();
    } finally {
      pool.shutdownNow();
    }

    for (UUID s : subjects) {
      assertThat(repo.findByUserId(s).orElseThrow().standing()).isEqualTo(AccountStandingState.Active);
      assertThat(transitionsFor(s)).as("exactly one initial audit fact for %s", s).isEqualTo(1);
    }
    assertThat(rows("account_standing")).isEqualTo(n);
  }

  @Test
  void racingTheRegistrationConsumerYieldsExactlyOneStandingAndOneInitialTransitionPerSubject() throws Exception {
    int n = 24;
    SyntheticIdentityConfirmation port = new SyntheticIdentityConfirmation();
    List<UUID> subjects = new ArrayList<>();
    for (int i = 0; i < n; i++) {
      UUID subject = UUID.randomUUID();
      subjects.add(subject);
      port.with(subject, IdentityConfirmation.CONFIRMED);
    }
    LazyAccountStandingInitializer lazy = new LazyAccountStandingInitializer(repo, port);
    JdbcClient app = runtime.jdbc();

    CountDownLatch start = new CountDownLatch(1);
    ExecutorService pool = Executors.newFixedThreadPool(4);
    try {
      List<Future<?>> futures = new ArrayList<>();
      futures.add(pool.submit(() -> {
        start.await();
        for (UUID s : subjects) {
          app.sql("SELECT account_lifecycle.consume_account_registration('account-registration-shadow', ?::uuid, ?::uuid, 'w2d-registered')")
              .params(UUID.randomUUID().toString(), s.toString())
              .query(String.class)
              .single();
        }
        return null;
      }));
      for (int t = 0; t < 3; t++) {
        futures.add(pool.submit(() -> {
          start.await();
          for (UUID s : subjects) lazy.resolve(s);
          return null;
        }));
      }
      start.countDown();
      for (Future<?> f : futures) f.get();
    } finally {
      pool.shutdownNow();
    }

    for (UUID s : subjects) {
      assertThat(transitionsFor(s)).as("exactly one initial audit fact for %s", s).isEqualTo(1);
    }
    assertThat(rows("account_standing")).isEqualTo(n);
    assertThat(rows("account_registration_receipt")).isEqualTo(n);
  }
}
