package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17, real concurrent workers — duplicate delivery of the SAME event_id and
 * concurrent DIFFERENT event_ids for the SAME user. One logical consumption wins; the domain
 * result is always one {@code AccountStanding} + one initial transition. No duplicate audit,
 * no receipt corruption, no deadlock, no standing overwrite.
 */
class AccountRegistrationShadowConcurrencyIT {

  private AccountLifecycleProvisioning account;
  private JdbcClient admin;

  @BeforeEach
  void setUp() {
    account = AccountLifecycleProvisioning.migrated();
    admin = JdbcClient.create(account.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (account != null) {
      account.close();
    }
  }

  private PostgresAccountRegistrationShadowStore freshStore() {
    return new PostgresAccountRegistrationShadowStore(account.runtimeDataSource().dataSource());
  }

  private long transitionsFor(UUID user) {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private long standingRows(UUID user) {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private long receipts(UUID user) {
    return admin
        .sql("SELECT count(*)::bigint FROM account_lifecycle.account_registration_receipt WHERE user_id = ?::uuid")
        .param(user.toString())
        .query(Long.class)
        .single();
  }

  private <T> List<T> runConcurrently(List<Callable<T>> tasks) throws Exception {
    ExecutorService pool = Executors.newFixedThreadPool(tasks.size());
    CyclicBarrier barrier = new CyclicBarrier(tasks.size());
    try {
      List<Future<T>> futures =
          tasks.stream()
              .map(
                  task ->
                      pool.submit(
                          () -> {
                            barrier.await(10, TimeUnit.SECONDS);
                            return task.call();
                          }))
              .toList();
      java.util.ArrayList<T> results = new java.util.ArrayList<>();
      for (Future<T> future : futures) {
        results.add(future.get(30, TimeUnit.SECONDS));
      }
      return results;
    } finally {
      pool.shutdownNow();
    }
  }

  @Test // 4
  void concurrentDeliveryOfTheSameEventIdProducesExactlyOneBusinessEffect() throws Exception {
    UUID eventId = UUID.randomUUID();
    UUID user = RegistrationEventFixtures.deterministicUser(40);
    PostgresAccountRegistrationShadowStore a = freshStore();
    PostgresAccountRegistrationShadowStore b = freshStore();

    List<ShadowConsumeOutcome> outcomes =
        runConcurrently(
            List.of(
                () -> a.consume(ShadowConsumerName.REGISTRATION_SHADOW, eventId, user, "w2d-registered"),
                () -> b.consume(ShadowConsumerName.REGISTRATION_SHADOW, eventId, user, "w2d-registered")));

    assertThat(outcomes).containsExactlyInAnyOrder(ShadowConsumeOutcome.BOOTSTRAP_CREATED, ShadowConsumeOutcome.DUPLICATE);
    assertThat(standingRows(user)).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts(user)).isEqualTo(1);
  }

  @Test // 6
  void concurrentDifferentEventIdsForOneUserYieldOneStandingAndOneAudit() throws Exception {
    UUID user = RegistrationEventFixtures.deterministicUser(41);
    UUID e1 = UUID.randomUUID();
    UUID e2 = UUID.randomUUID();
    PostgresAccountRegistrationShadowStore a = freshStore();
    PostgresAccountRegistrationShadowStore b = freshStore();

    List<ShadowConsumeOutcome> outcomes =
        runConcurrently(
            List.of(
                () -> a.consume(ShadowConsumerName.REGISTRATION_SHADOW, e1, user, "w2d-registered"),
                () -> b.consume(ShadowConsumerName.REGISTRATION_SHADOW, e2, user, "w2d-registered")));

    // both receipts are written (different event_id) but the domain effect is idempotent
    assertThat(outcomes).noneMatch(ShadowConsumeOutcome::isDuplicate);
    assertThat(standingRows(user)).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts(user)).isEqualTo(2);
  }

  @Test
  void concurrentDeliveryNeverDeadlocksAcrossManyDistinctEvents() throws Exception {
    UUID user = RegistrationEventFixtures.deterministicUser(42);
    List<Callable<ShadowConsumeOutcome>> tasks =
        java.util.stream.IntStream.range(0, 8)
            .<Callable<ShadowConsumeOutcome>>mapToObj(
                i -> {
                  PostgresAccountRegistrationShadowStore store = freshStore();
                  UUID eventId = UUID.randomUUID();
                  return () -> store.consume(ShadowConsumerName.REGISTRATION_SHADOW, eventId, user, "w2d-registered");
                })
            .toList();

    List<ShadowConsumeOutcome> outcomes = runConcurrently(tasks);

    assertThat(outcomes).hasSize(8);
    assertThat(standingRows(user)).isEqualTo(1);
    assertThat(transitionsFor(user)).isEqualTo(1);
    assertThat(receipts(user)).isEqualTo(8);
  }
}
