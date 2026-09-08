package dev.kpssos.platform.foundation.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.error.IdempotencyConflictException;
import dev.kpssos.platform.foundation.testsupport.PlatformSchema;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real PostgreSQL 17 — the Idempotency-Key convention with durable reservation ownership (§M9.6 R6). */
class IdempotencyStoreIT {

  private String dbName;
  private HikariDataSource ds;
  private JdbcClient jdbc;
  private PostgresIdempotencyStore store;
  private PostgresIdempotencyStore shortTtlStore;

  private static final String OP = "POST /x";

  @BeforeEach
  void setUp() {
    dbName = "idem_" + Long.toHexString(System.nanoTime());
    ds = PostgresSupport.dataSource(PostgresSupport.createDatabase(dbName),
        PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    PlatformSchema.apply(ds);
    jdbc = JdbcClient.create(ds);
    store = new PostgresIdempotencyStore(ds, propsWithTtl(Duration.ofMinutes(5)));
    shortTtlStore = new PostgresIdempotencyStore(ds, propsWithTtl(Duration.ofSeconds(10)));
  }

  @AfterEach
  void tearDown() {
    ds.close();
    PostgresSupport.dropDatabaseIfExists(dbName);
  }

  private static FoundationProperties propsWithTtl(Duration ttl) {
    FoundationProperties base = dev.kpssos.platform.foundation.testsupport.TestProperties.foundation();
    return new FoundationProperties(
        base.serviceName(), base.serviceVersion(), base.environment(), base.deploymentRole(),
        base.boundedContext(), base.auth(), base.workload(), base.migration(), base.outbox(),
        base.backbone(), base.worker(), new FoundationProperties.Idempotency(ttl), base.probe());
  }

  private RequestFingerprint fp(Object body) {
    return RequestFingerprint.of(OP, body);
  }

  private IdempotencyKey key(String v) {
    return new IdempotencyKey(v);
  }

  private void expireReservation(String keyValue) {
    jdbc.sql(
            "UPDATE platform_idempotency_key SET reservation_expires_at = now() - interval '1 minute'"
                + " WHERE idempotency_key = ? AND operation = ?")
        .params(keyValue, OP)
        .update();
  }

  // ---- R6J #1 concurrent begin -------------------------------------------------

  @Test
  void concurrentBeginSameKeyFingerprintResolvesToOneOwner() throws InterruptedException {
    IdempotencyKey k = key("race-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    int threads = 12;
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch done = new CountDownLatch(threads);
    ConcurrentLinkedQueue<IdempotencyOutcome.Kind> kinds = new ConcurrentLinkedQueue<>();

    for (int i = 0; i < threads; i++) {
      new Thread(
              () -> {
                try {
                  start.await();
                  kinds.add(store.begin(k, OP, f).kind());
                } catch (InterruptedException e) {
                  Thread.currentThread().interrupt();
                } catch (RuntimeException e) {
                  kinds.add(null);
                } finally {
                  done.countDown();
                }
              })
          .start();
    }
    start.countDown();
    assertThat(done.await(15, TimeUnit.SECONDS)).isTrue();

    long owners = kinds.stream().filter(x -> x == IdempotencyOutcome.Kind.NEW).count();
    assertThat(owners).isEqualTo(1);
    assertThat(kinds).doesNotContainNull();
    assertThat(kinds).allMatch(x -> x == IdempotencyOutcome.Kind.NEW || x == IdempotencyOutcome.Kind.IN_PROGRESS);
    assertThat(store.count()).isEqualTo(1L);
  }

  // ---- R6J #2 different fingerprint -----------------------------------------

  @Test
  void differentFingerprintFailsClosed() {
    IdempotencyKey k = key("fp-1");
    store.begin(k, OP, fp(Map.of("a", 1)));
    assertThatThrownBy(() -> store.begin(k, OP, fp(Map.of("a", 999))))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThat(store.count()).isEqualTo(1L);
  }

  // ---- R6J #3 owner completes -> replay -------------------------------------

  @Test
  void ownerCompletesAndReplayWorks() {
    IdempotencyKey k = key("owner-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    IdempotencyOutcome begin = store.begin(k, OP, f);
    assertThat(begin.kind()).isEqualTo(IdempotencyOutcome.Kind.NEW);
    assertThat(begin.reservationToken()).isNotBlank();

    store.complete(k, OP, begin.reservationToken(), 201, "\"result-1\"");

    IdempotencyOutcome replay = store.begin(k, OP, f);
    assertThat(replay.kind()).isEqualTo(IdempotencyOutcome.Kind.REPLAY);
    assertThat(replay.storedStatus()).isEqualTo(201);
    assertThat(replay.storedBody()).contains("result-1");
  }

  // ---- R6J #4 non-owner token completion -> rejected ----------------------

  @Test
  void nonOwnerTokenCompletionIsRejected() {
    IdempotencyKey k = key("nonowner-1");
    store.begin(k, OP, fp(Map.of("a", 1)));
    String foreignToken = java.util.UUID.randomUUID().toString();
    assertThatThrownBy(() -> store.complete(k, OP, foreignToken, 200, "\"x\""))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThat(state(k)).isEqualTo("IN_PROGRESS");
  }

  // ---- R6J #5 expired owner token completion -> rejected -----------------

  @Test
  void expiredOwnerTokenCompletionIsRejected() {
    IdempotencyKey k = key("expired-1");
    IdempotencyOutcome begin = store.begin(k, OP, fp(Map.of("a", 1)));
    expireReservation(k.value());
    assertThatThrownBy(() -> store.complete(k, OP, begin.reservationToken(), 200, "\"x\""))
        .isInstanceOf(IdempotencyConflictException.class);
  }

  // ---- R6J #6/#7/#8 expired reservation reclaim -------------------------

  @Test
  void expiredReservationIsAtomicallyReclaimedByExactlyOneAndOldOwnerIsFenced() throws InterruptedException {
    IdempotencyKey k = key("reclaim-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    IdempotencyOutcome first = store.begin(k, OP, f);
    expireReservation(k.value());

    int threads = 8;
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch done = new CountDownLatch(threads);
    ConcurrentLinkedQueue<IdempotencyOutcome> outcomes = new ConcurrentLinkedQueue<>();
    for (int i = 0; i < threads; i++) {
      new Thread(
              () -> {
                try {
                  start.await();
                  outcomes.add(store.begin(k, OP, f));
                } catch (Exception e) {
                  // ignore
                } finally {
                  done.countDown();
                }
              })
          .start();
    }
    start.countDown();
    assertThat(done.await(15, TimeUnit.SECONDS)).isTrue();

    long reclaimers = outcomes.stream().filter(o -> o.kind() == IdempotencyOutcome.Kind.RECLAIMED).count();
    assertThat(reclaimers).as("exactly one concurrent reclaimer wins").isEqualTo(1);
    String newToken =
        outcomes.stream()
            .filter(o -> o.kind() == IdempotencyOutcome.Kind.RECLAIMED)
            .findFirst()
            .orElseThrow()
            .reservationToken();
    assertThat(newToken).isNotEqualTo(first.reservationToken());
    assertThat(store.count()).isEqualTo(1L);

    // #7 old owner can never complete after the reclaim.
    assertThatThrownBy(() -> store.complete(k, OP, first.reservationToken(), 200, "\"old\""))
        .isInstanceOf(IdempotencyConflictException.class);

    // #8 the new owner completes -> replay for everyone.
    store.complete(k, OP, newToken, 201, "\"new-result\"");
    assertThat(store.begin(k, OP, f).kind()).isEqualTo(IdempotencyOutcome.Kind.REPLAY);
  }

  // ---- R6J #9 response-loss duplicate complete by same owner -> idempotent -

  @Test
  void sameOwnerDuplicateCompletionIsIdempotent() {
    IdempotencyKey k = key("dup-ok-1");
    IdempotencyOutcome begin = store.begin(k, OP, fp(Map.of("a", 1)));
    store.complete(k, OP, begin.reservationToken(), 201, "{\"result\":\"r1\"}");
    // caller lost the response and retries with the SAME token + SAME semantic result
    store.complete(k, OP, begin.reservationToken(), 201, "{\"result\": \"r1\"}");
    assertThat(store.count()).isEqualTo(1L);
    assertThat(state(k)).isEqualTo("COMPLETED");
  }

  // ---- R6J #10 same token, conflicting response -> fail closed -----------

  @Test
  void sameTokenConflictingCompletionFailsClosed() {
    IdempotencyKey k = key("dup-conflict-1");
    IdempotencyOutcome begin = store.begin(k, OP, fp(Map.of("a", 1)));
    store.complete(k, OP, begin.reservationToken(), 201, "\"r1\"");
    assertThatThrownBy(() -> store.complete(k, OP, begin.reservationToken(), 200, "\"DIFFERENT\""))
        .isInstanceOf(IdempotencyConflictException.class);
  }

  // ---- R6J #11 crash-abandoned IN_PROGRESS becomes reclaimable ----------

  @Test
  void crashAbandonedReservationBecomesReclaimableAfterTtl() throws InterruptedException {
    IdempotencyKey k = key("crash-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    IdempotencyOutcome crashed = shortTtlStore.begin(k, OP, f); // 10s TTL, then "process dies"
    assertThat(crashed.kind()).isEqualTo(IdempotencyOutcome.Kind.NEW);

    // Before expiry: still IN_PROGRESS.
    assertThat(shortTtlStore.begin(k, OP, f).kind()).isEqualTo(IdempotencyOutcome.Kind.IN_PROGRESS);

    expireReservation(k.value());
    IdempotencyOutcome recovered = shortTtlStore.begin(k, OP, f);
    assertThat(recovered.kind()).isEqualTo(IdempotencyOutcome.Kind.RECLAIMED);
    assertThat(recovered.reservationToken()).isNotEqualTo(crashed.reservationToken());

    // The crashed process's token can never complete now.
    assertThatThrownBy(() -> shortTtlStore.complete(k, OP, crashed.reservationToken(), 200, "\"z\""))
        .isInstanceOf(IdempotencyConflictException.class);
  }

  // ---- R6J #11b legacy IN_PROGRESS with NULL provenance -> reclaimable --

  @Test
  void legacyInProgressRowWithNullProvenanceIsReclaimable() {
    IdempotencyKey k = key("legacy-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    // Simulate a pre-V002 row: IN_PROGRESS with no reservation token/expiry.
    jdbc.sql(
            "INSERT INTO platform_idempotency_key (idempotency_key, operation, fingerprint, state)"
                + " VALUES (?, ?, ?, 'IN_PROGRESS')")
        .params(k.value(), OP, f.value())
        .update();

    IdempotencyOutcome outcome = store.begin(k, OP, f);
    assertThat(outcome.kind()).isEqualTo(IdempotencyOutcome.Kind.RECLAIMED);
    assertThat(outcome.reservationToken()).isNotBlank();
  }

  // ---- R6J #12 no permanent IN_PROGRESS leak --------------------------

  @Test
  void noPermanentInProgressLeak() {
    IdempotencyKey k = key("leak-1");
    RequestFingerprint f = fp(Map.of("a", 1));
    store.begin(k, OP, f);
    expireReservation(k.value());
    IdempotencyOutcome reclaimed = store.begin(k, OP, f);
    store.complete(k, OP, reclaimed.reservationToken(), 200, "\"done\"");

    long stuck =
        jdbc.sql("SELECT count(*)::bigint FROM platform_idempotency_key WHERE state = 'IN_PROGRESS'")
            .query(Long.class)
            .single();
    assertThat(stuck).isZero();
  }

  private String state(IdempotencyKey k) {
    return jdbc.sql("SELECT state FROM platform_idempotency_key WHERE idempotency_key = ? AND operation = ?")
        .params(k.value(), OP)
        .query(String.class)
        .single();
  }
}
