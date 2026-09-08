package dev.kpssos.platform.foundation.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.error.IdempotencyConflictException;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Real PostgreSQL 17 — the Idempotency-Key convention. */
class IdempotencyStoreIT {

  private String dbName;
  private HikariDataSource ds;
  private JdbcClient jdbc;
  private PostgresIdempotencyStore store;

  @BeforeEach
  void setUp() {
    dbName = "idem_" + Long.toHexString(System.nanoTime());
    ds = PostgresSupport.dataSource(PostgresSupport.createDatabase(dbName),
        PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    jdbc = JdbcClient.create(ds);
    jdbc.sql(
        """
        CREATE TABLE platform_idempotency_key (
          idempotency_key TEXT NOT NULL, operation TEXT NOT NULL, fingerprint TEXT NOT NULL,
          response_status INT, response_body JSONB, state TEXT NOT NULL DEFAULT 'IN_PROGRESS',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(), completed_at TIMESTAMPTZ,
          PRIMARY KEY (idempotency_key, operation))
        """).update();
    store = new PostgresIdempotencyStore(ds);
  }

  @AfterEach
  void tearDown() {
    ds.close();
    PostgresSupport.dropDatabaseIfExists(dbName);
  }

  @Test
  void sameKeySameIntentReturnsTheStoredResult() {
    IdempotencyKey key = new IdempotencyKey("abc-1");
    RequestFingerprint fp = RequestFingerprint.of("POST /x", Map.of("a", 1));

    assertThat(store.begin(key, "POST /x", fp).kind()).isEqualTo(IdempotencyOutcome.Kind.NEW);
    store.complete(key, "POST /x", 201, "\"result-1\"");

    IdempotencyOutcome replay = store.begin(key, "POST /x", fp);
    assertThat(replay.kind()).isEqualTo(IdempotencyOutcome.Kind.REPLAY);
    assertThat(replay.storedStatus()).isEqualTo(201);
    assertThat(replay.storedBody()).contains("result-1");
    assertThat(store.count()).isEqualTo(1L);
  }

  @Test
  void sameKeyConflictingIntentFailsClosed() {
    IdempotencyKey key = new IdempotencyKey("abc-2");
    store.begin(key, "POST /x", RequestFingerprint.of("POST /x", Map.of("a", 1)));
    assertThatThrownBy(() -> store.begin(key, "POST /x", RequestFingerprint.of("POST /x", Map.of("a", 999))))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThat(store.count()).isEqualTo(1L);
  }

  @Test
  void concurrentSameKeySameFingerprintResolvesToOneRecord() throws InterruptedException {
    IdempotencyKey key = new IdempotencyKey("race-1");
    RequestFingerprint fp = RequestFingerprint.of("POST /x", Map.of("a", 1));
    int threads = 12;
    CountDownLatch start = new CountDownLatch(1);
    CountDownLatch done = new CountDownLatch(threads);
    ConcurrentLinkedQueue<IdempotencyOutcome.Kind> kinds = new ConcurrentLinkedQueue<>();

    for (int i = 0; i < threads; i++) {
      new Thread(
              () -> {
                try {
                  start.await();
                  kinds.add(store.begin(key, "POST /x", fp).kind());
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

    long newCount = kinds.stream().filter(k -> k == IdempotencyOutcome.Kind.NEW).count();
    assertThat(newCount).isEqualTo(1);
    assertThat(kinds).doesNotContainNull();
    assertThat(store.count()).isEqualTo(1L);
  }
}
