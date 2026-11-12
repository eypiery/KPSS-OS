package dev.kpssos.platform.account.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.testsupport.PlatformSchema;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The REAL Wave-1 local event path, wired for W2-D tests:
 *
 * <pre>
 *   fixture -> OutboxStore.append (platform_outbox, "producer" DB)  -- in a tx
 *          -> OutboxRelay.drainOnce  -- the REAL foundation relay
 *          -> PostgresEventBackbone.publish  -- the REAL local backbone (kpss_platform_backbone DB)
 * </pre>
 *
 * The Account Lifecycle consumer then reads {@code platform_event_backbone} through a NARROW
 * read-only role {@link #READER_ROLE} that can neither write the backbone nor reach any
 * business schema. No Kafka / broker / hosted infra.
 */
final class ShadowBackboneHarness implements AutoCloseable {

  static final String READER_ROLE = "kpss_platform_backbone_reader";
  static final String READER_PW = "syn_backbone_reader_pw"; // synthetic — never a real secret

  private final String sourceDb;
  private final String backboneDb;
  private final String backboneUrl;
  private final HikariDataSource sourceDs;
  private final HikariDataSource backboneAdminDs;
  private final HikariDataSource backboneReaderDs;
  private final JdbcClient sourceJdbc;
  private final JdbcClient backboneAdminJdbc;
  private final OutboxStore outboxStore;
  private final PostgresEventBackbone backbone;
  private final OutboxRelay relay;
  private final DataSourceTransactionManager sourceTxManager;
  private final ObjectMapper mapper = new ObjectMapper();
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  ShadowBackboneHarness() {
    String suffix = Long.toHexString(System.nanoTime());
    this.sourceDb = "w2d_src_" + suffix;
    this.backboneDb = "w2d_bb_" + suffix;

    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE));

    String sourceUrl = PostgresSupport.createDatabase(sourceDb);
    String backboneUrl = PostgresSupport.createDatabase(backboneDb);
    this.backboneUrl = backboneUrl;
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(sourceDb));
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(backboneDb));

    this.sourceDs = PostgresSupport.dataSource(sourceUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    this.backboneAdminDs =
        PostgresSupport.dataSource(backboneUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    cleanups.push(sourceDs::close);
    cleanups.push(backboneAdminDs::close);

    this.sourceJdbc = JdbcClient.create(sourceDs);
    this.backboneAdminJdbc = JdbcClient.create(backboneAdminDs);

    // The REAL committed foundation schema (V001..V006) — one source of truth for platform_outbox.
    PlatformSchema.apply(sourceDs);

    this.outboxStore = new OutboxStore(sourceJdbc, mapper);
    this.backbone = new PostgresEventBackbone(backboneAdminDs, mapper); // ensureSchema() creates platform_event_backbone
    this.sourceTxManager = new DataSourceTransactionManager(sourceDs);
    this.relay = new OutboxRelay(outboxStore, backbone, sourceTxManager);

    // Narrow read-only backbone reader — CONNECT + USAGE + SELECT on the one transport table only.
    PostgresSupport.execAdminOn(backboneUrl, "GRANT CONNECT ON DATABASE " + backboneDb + " TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);

    this.backboneReaderDs = PostgresSupport.dataSource(backboneUrl, READER_ROLE, READER_PW);
    cleanups.push(backboneReaderDs::close);
  }

  /** Append a valid envelope in a source transaction, then run the REAL relay to publish it. */
  RelayResult publish(OutboxEnvelope envelope) {
    new TransactionTemplate(sourceTxManager)
        .executeWithoutResult(status -> outboxStore.append(envelope));
    return relay.drainOnce(50);
  }

  /** Append many, then drain once. */
  RelayResult publishAll(java.util.List<OutboxEnvelope> envelopes) {
    new TransactionTemplate(sourceTxManager)
        .executeWithoutResult(status -> envelopes.forEach(outboxStore::append));
    return relay.drainOnce(Math.max(50, envelopes.size() + 1));
  }

  /**
   * Inject a message DIRECTLY into the backbone transport table — for envelopes a strict
   * relay would never carry (a malformed producer). {@code event_type} is the transport
   * column; {@code envelopeJson} is the raw envelope the consumer will strictly parse.
   */
  void injectRawBackboneMessage(String eventType, String envelopeJson) {
    backboneAdminJdbc
        .sql(
            "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                + " VALUES (?::uuid, ?, ?, ?::jsonb)")
        .params(UUID.randomUUID().toString(), eventType, envelopeJson, envelopeJson)
        .update();
  }

  /** Inject with a caller-chosen event_id (transport column) — for the "column says registered, JSON lies" case. */
  void injectRawBackboneMessage(String eventId, String eventType, String envelopeJson) {
    backboneAdminJdbc
        .sql(
            "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)"
                + " VALUES (?::uuid, ?, ?, ?::jsonb)")
        .params(eventId, eventType, envelopeJson, envelopeJson)
        .update();
  }

  RegistrationBackboneReader reader() {
    return new RegistrationBackboneReader(backboneReaderDs);
  }

  HikariDataSource backboneReaderDataSource() {
    return backboneReaderDs;
  }

  /** The JDBC URL of the disposable backbone database (for a cross-runtime producer writing to it). */
  String backboneJdbcUrl() {
    return backboneUrl;
  }

  HikariDataSource backboneAdminDataSource() {
    return backboneAdminDs;
  }

  EventBackbone backbone() {
    return backbone;
  }

  long backboneCount() {
    return backbone.count();
  }

  ObjectMapper mapper() {
    return mapper;
  }

  @Override
  public void close() {
    while (!cleanups.isEmpty()) {
      try {
        cleanups.pop().run();
      } catch (RuntimeException ignored) {
        // best-effort hygiene
      }
    }
  }
}
