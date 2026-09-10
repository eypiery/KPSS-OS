package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Real PostgreSQL 17 — the crash / retry matrix. In every failure case: no lost
 * initialization, no duplicate initial transition, no poisoned permanent receipt before the
 * business effect, and a post-commit replay is a safe no-op.
 */
class AccountRegistrationShadowCrashRetryIT {

  private AccountLifecycleProvisioning account;
  private ShadowBackboneHarness harness;
  private ContextBoundDataSource runtimeDs;
  private JdbcClient admin;

  private static final AccountRegistrationShadowTelemetry TELEMETRY =
      new AccountRegistrationShadowTelemetry(OpenTelemetry.noop(), TestLoggers.noop());

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    harness = new ShadowBackboneHarness();
    runtimeDs = account.runtimeDataSource();
    admin = JdbcClient.create(account.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (harness != null) {
      harness.close();
    }
    if (account != null) {
      account.close();
    }
  }

  private long standingRows() {
    return admin.sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing").query(Long.class).single();
  }

  private long transitionRows() {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition")
        .query(Long.class)
        .single();
  }

  private long receipts() {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_registration_receipt")
        .query(Long.class)
        .single();
  }

  private RegistrationShadowConsumer consumerWith(AccountRegistrationShadowStore store) {
    return new RegistrationShadowConsumer(
        harness.reader(), new RegistrationEventValidator(new ObjectMapper()), store, TELEMETRY);
  }

  private PostgresAccountRegistrationShadowStore realStore() {
    return new PostgresAccountRegistrationShadowStore(runtimeDs.dataSource());
  }

  @Test // 16 — handler failure before the transaction: retryable, no poisoned receipt
  void aHandlerFailureBeforeTheTransactionIsRetryableAndLeavesNoReceipt() {
    UUID user = RegistrationEventFixtures.deterministicUser(50);
    harness.publish(RegistrationEventFixtures.registered(user));

    AtomicBoolean fail = new AtomicBoolean(true);
    AccountRegistrationShadowStore flaky =
        new AccountRegistrationShadowStore() {
          private final PostgresAccountRegistrationShadowStore delegate = realStore();

          @Override
          public ShadowConsumeOutcome consume(ShadowConsumerName c, UUID e, UUID u, String r) {
            if (fail.getAndSet(false)) {
              throw new RuntimeException("synthetic handler failure before any DB work");
            }
            return delegate.consume(c, e, u, r);
          }

          @Override
          public boolean hasReceipt(ShadowConsumerName c, UUID e) {
            return delegate.hasReceipt(c, e);
          }

          @Override
          public long receiptCount(ShadowConsumerName c) {
            return delegate.receiptCount(c);
          }
        };

    RegistrationShadowConsumer consumer = consumerWith(flaky);
    RegistrationShadowResult first = consumer.drainOnce(10);
    assertThat(first.haltedOnFailure()).isTrue();
    assertThat(first.failed()).isEqualTo(1);
    assertThat(standingRows()).isZero();
    assertThat(receipts()).isZero();

    // the cursor did not advance past the failed message — a retry succeeds
    RegistrationShadowResult retry = consumer.drainOnce(10);
    assertThat(retry.consumed()).isEqualTo(1);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionRows()).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 17 — the account DB is unavailable during the handler: no consumed receipt
  void anAccountDbOutageDuringConsumeLeavesNoReceiptAndIsRetryable() {
    UUID user = RegistrationEventFixtures.deterministicUser(51);
    harness.publish(RegistrationEventFixtures.registered(user));

    // a runtime datasource whose pool we can close to simulate "DB unavailable"
    ContextBoundDataSource brokenRuntime = account.runtimeDataSource();
    HikariDataSource pool = (HikariDataSource) brokenRuntime.dataSource();
    PostgresAccountRegistrationShadowStore brokenStore = new PostgresAccountRegistrationShadowStore(pool);
    pool.close();

    RegistrationShadowConsumer consumer = consumerWith(brokenStore);
    RegistrationShadowResult outage = consumer.drainOnce(10);
    assertThat(outage.haltedOnFailure()).isTrue();
    assertThat(standingRows()).isZero();
    assertThat(receipts()).isZero();

    // recovery: a fresh healthy store drains it
    RegistrationShadowConsumer healthy = consumerWith(realStore());
    healthy.drainOnce(10);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 18 — failure AFTER the business effect but before the local commit: full rollback
  void aFailureAfterTheEffectButBeforeCommitRollsBackEverything() {
    UUID eventId = UUID.randomUUID();
    UUID user = RegistrationEventFixtures.deterministicUser(52);

    JdbcClient jdbc = JdbcClient.create(runtimeDs.dataSource());
    TransactionTemplate tx = new TransactionTemplate(new DataSourceTransactionManager(runtimeDs.dataSource()));

    assertThatThrownBy(
            () ->
                tx.executeWithoutResult(
                    status -> {
                      String outcome =
                          jdbc.sql("SELECT account_lifecycle.consume_account_registration(?, ?::uuid, ?::uuid, ?)")
                              .params(
                                  ShadowConsumerName.REGISTRATION_SHADOW.value(),
                                  eventId.toString(),
                                  user.toString(),
                                  "w2d-registered")
                              .query(String.class)
                              .single();
                      assertThat(outcome).isEqualTo("bootstrap_created");
                      throw new RuntimeException("synthetic failure between the effect and the commit");
                    }))
        .isInstanceOf(RuntimeException.class);

    assertThat(standingRows()).as("the bootstrap rolled back").isZero();
    assertThat(transitionRows()).as("the initial transition rolled back").isZero();
    assertThat(receipts()).as("the receipt rolled back").isZero();

    // the event is still on the backbone and is safely consumable afterward
    harness.injectRawBackboneMessage(
        eventId.toString(), "account.registered", RegistrationEventFixtures.rawJson(user, java.util.Map.of("eventId", eventId.toString())));
    consumerWith(realStore()).drainOnce(10);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 19 + 20 — commit succeeds, the "ack" (cursor) is lost, redelivery is a safe no-op
  void aCommittedConsumptionRedeliveredAfterACrashIsASafeNoOp() {
    UUID user = RegistrationEventFixtures.deterministicUser(53);
    harness.publish(RegistrationEventFixtures.registered(user));

    RegistrationShadowConsumer consumer = consumerWith(realStore());
    consumer.drainOnce(10); // committed
    long standingAfter = standingRows();
    long transitionsAfter = transitionRows();

    consumer.resetCursor(); // process died before persisting progress
    RegistrationShadowResult redelivery = consumer.drainOnce(10);

    assertThat(redelivery.duplicates()).isEqualTo(1);
    assertThat(standingRows()).isEqualTo(standingAfter);
    assertThat(transitionRows()).isEqualTo(transitionsAfter);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // 21 — receipt is durable across a fresh reader/consumer instance
  void theReceiptSurvivesAFreshConsumerInstance() {
    UUID user = RegistrationEventFixtures.deterministicUser(54);
    harness.publish(RegistrationEventFixtures.registered(user));

    consumerWith(realStore()).drainOnce(10);
    assertThat(receipts()).isEqualTo(1);

    // a brand-new reader + consumer + store (as after a process restart)
    RegistrationShadowConsumer restarted =
        new RegistrationShadowConsumer(
            new RegistrationBackboneReader(harness.backboneReaderDataSource()),
            new RegistrationEventValidator(new ObjectMapper()),
            realStore(),
            TELEMETRY);
    RegistrationShadowResult afterRestart = restarted.drainOnce(10);

    assertThat(afterRestart.duplicates()).isEqualTo(1);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(transitionRows()).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }

  @Test // BACKBONE FAILURE — reader unavailable: the drain fails, backlog stays, no loss
  void aBackboneReaderOutageIsObservableAndLosesNothing() {
    UUID user = RegistrationEventFixtures.deterministicUser(55);
    harness.publish(RegistrationEventFixtures.registered(user));

    HikariDataSource readerPool = harness.backboneReaderDataSource();
    RegistrationShadowConsumer consumer =
        new RegistrationShadowConsumer(
            new RegistrationBackboneReader(readerPool),
            new RegistrationEventValidator(new ObjectMapper()),
            realStore(),
            TELEMETRY);
    readerPool.close();

    assertThatThrownBy(() -> consumer.drainOnce(10)).isInstanceOf(RuntimeException.class);
    assertThat(standingRows()).isZero();

    // recovery: a new reader drains the still-present event
    RegistrationShadowConsumer recovered =
        new RegistrationShadowConsumer(
            new RegistrationBackboneReader(
                PostgresSupport.dataSource(
                    harness.backboneAdminDataSource().getJdbcUrl(),
                    ShadowBackboneHarness.READER_ROLE,
                    ShadowBackboneHarness.READER_PW)),
            new RegistrationEventValidator(new ObjectMapper()),
            realStore(),
            TELEMETRY);
    recovered.drainOnce(10);
    assertThat(standingRows()).isEqualTo(1);
    assertThat(receipts()).isEqualTo(1);
  }
}
