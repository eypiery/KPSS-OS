package dev.kpssos.platform.knowledgeengine.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillCheckpointStore;
import dev.kpssos.platform.knowledgeengine.backfill.LegacyAuthoringSnapshotSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The W5-H test assembly (the Account {@code ShadowBackboneHarness} precedent), on the shared real PostgreSQL 17:
 *
 * <ul>
 *   <li>a disposable Knowledge Engine datastore migrated with the REAL committed migrations (V001 → V018), its runtime
 *       and backfill roles ({@link KnowledgeEngineProvisioning});
 *   <li>a disposable platform backbone database whose {@code platform_event_backbone} table is created by the REAL
 *       foundation {@link PostgresEventBackbone}; facts are published the way the Core relay (W5-E) does it — one fact per
 *       backbone transaction, {@code canonical_envelope} = the RFC 8785 text — and read through a NARROW read-only role;
 *   <li>a corpus' pre-op state loaded through the backfill role, and a completed backfill checkpoint at watermark 0;
 *   <li>re-backfills run the REAL W5-F {@link AuthoringBackfillService} over an in-memory snapshot
 *       ({@link KeShadowSnapshot}, built BEFORE the harness is opened).
 * </ul>
 *
 * The consumer is assembled exactly like an operator entry point would ({@link KeShadowConsumer#create}).
 */
public final class KeShadowHarness implements AutoCloseable {

  static final String READER_ROLE = "kpss_ke_backbone_reader";
  static final String READER_PW = "syn_ke_backbone_reader_pw"; // synthetic — never a real secret
  public static final String BASELINE_RUN = "w5h-baseline";

  private static final ObjectMapper JSON = new ObjectMapper();

  public final KnowledgeEngineProvisioning ke;
  public final ContextBoundDataSource runtime;
  public final ContextBoundDataSource backfill;
  public final KeShadowCorpus corpus;
  public final List<String> texts;
  public final List<LegacyMutationFact> facts;
  private final HikariDataSource backboneAdmin;
  private final HikariDataSource backboneReader;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private KeShadowHarness(String corpusResource, boolean loadBaseline, boolean completeBaseline) {
    this.ke = KnowledgeEngineProvisioning.migrated();
    cleanups.push(ke::close);
    this.runtime = ke.newRuntimeDataSource();
    cleanups.push(runtime::close);
    this.backfill = ke.newBackfillDataSource();
    cleanups.push(backfill::close);

    String backboneDb = "ke_bb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE));
    String backboneUrl = PostgresSupport.createDatabase(backboneDb);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(backboneDb));
    this.backboneAdmin = PostgresSupport.dataSource(backboneUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    cleanups.push(backboneAdmin::close);
    new PostgresEventBackbone(backboneAdmin, JSON); // ensureSchema(): the REAL platform_event_backbone table
    PostgresSupport.execAdminOn(backboneUrl, "GRANT CONNECT ON DATABASE " + backboneDb + " TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    this.backboneReader = PostgresSupport.dataSource(backboneUrl, READER_ROLE, READER_PW);
    cleanups.push(backboneReader::close);

    this.corpus = KeShadowCorpus.load(corpusResource);
    this.texts = corpus.factTexts();
    this.facts = corpus.facts();
    if (loadBaseline) {
      corpus.loadBaseline(backfill);
    }
    if (completeBaseline) {
      completeBackfill(BASELINE_RUN, 0);
    }
  }

  /** The W5-G2 corpus, its baseline loaded and the backfill run {@value #BASELINE_RUN} completed at watermark 0. */
  public static KeShadowHarness w5g2() {
    return new KeShadowHarness(KeShadowCorpus.W5G2, true, true);
  }

  /** The W5-G2 corpus with its baseline rows loaded but NO completed backfill checkpoint. */
  public static KeShadowHarness w5g2WithoutCheckpoint() {
    return new KeShadowHarness(KeShadowCorpus.W5G2, true, false);
  }

  /**
   * A FRESH, EMPTY Knowledge Engine datastore (migrated, no mirror row, no checkpoint) with the W5-G2 facts at hand — the
   * fresh-mirror rebuild a halt at an UPDATE fact needs ({@link #rebackfill} then imports a snapshot into it).
   */
  public static KeShadowHarness w5g2EmptyMirror() {
    return new KeShadowHarness(KeShadowCorpus.W5G2, false, false);
  }

  /** Records a backfill run as completed at {@code watermark} (through the backfill role, as W5-F does). */
  public void completeBackfill(String runKey, long watermark) {
    BackfillCheckpointStore checkpoints = new BackfillCheckpointStore(backfill.jdbc());
    checkpoints.createIfAbsent(runKey, watermark, KeShadowCorpus.MIGRATION_TIME);
    checkpoints.complete(runKey, Instant.now());
  }

  /** Starts a backfill run and leaves it in progress. */
  public void startBackfill(String runKey, long watermark) {
    new BackfillCheckpointStore(backfill.jdbc()).createIfAbsent(runKey, watermark, KeShadowCorpus.MIGRATION_TIME);
  }

  /**
   * A REAL re-backfill: runs the W5-F {@link AuthoringBackfillService} (insert-only, row-hash read-back, baseline
   * publication, checkpoint) over this mirror through the backfill role, importing {@code snapshot} under {@code runKey}.
   *
   * @throws dev.kpssos.platform.knowledgeengine.backfill.BackfillRejectedException fail closed (the checkpoint stays
   *     {@code in_progress})
   */
  public AuthoringBackfillService.BackfillResult rebackfill(LegacyAuthoringSnapshotSource snapshot, String runKey) {
    return new AuthoringBackfillService(
            backfill, snapshot, JSON, Clock.systemUTC(), AuthoringBackfillService.Options.DEFAULTS, AuthoringBackfillService.CommitHook.NONE)
        .run(runKey);
  }

  /** The backfill checkpoint of {@code runKey}, if any. */
  public Optional<BackfillCheckpointStore.Checkpoint> checkpoint(String runKey) {
    return new BackfillCheckpointStore(backfill.jdbc()).find(runKey);
  }

  /** Publishes the fact texts, each in its OWN backbone transaction, in the given order (as the W5-E relay does). */
  public void publish(List<String> factTexts) {
    for (String text : factTexts) {
      publishRaw(LegacyMutationFact.parse(text).eventId(), text);
    }
  }

  /** Publishes the facts of the given 1-based sequences (in that order). */
  public void publishSequences(int... sequences) {
    for (int s : sequences) {
      publish(List.of(texts.get(s - 1)));
    }
  }

  /** Publishes the facts of sequences {@code from..to} inclusive. */
  public void publishRange(int from, int to) {
    for (int s = from; s <= to; s++) {
      publishSequences(s);
    }
  }

  /** One raw backbone row (own transaction); the event id column is caller-chosen. */
  public void publishRaw(String eventId, String envelopeText) {
    JdbcClient.create(backboneAdmin)
        .sql("INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)")
        .params(eventId, KeBackboneReader.EVENT_TYPE, envelopeText, envelopeText)
        .update();
  }

  /** {@code count} raw rows (random event ids, a non-fact envelope) in ONE backbone transaction. */
  public void publishRawInOneTransaction(int count) throws Exception {
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      for (int i = 0; i < count; i++) {
        insert(c, UUID.randomUUID().toString(), "{\"raw\":" + i + "}");
      }
      c.commit();
    }
  }

  /** Several facts in ONE backbone transaction (one shared append_xid). */
  public void publishInOneTransaction(List<String> factTexts) throws Exception {
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      for (String text : factTexts) {
        insert(c, LegacyMutationFact.parse(text).eventId(), text);
      }
      c.commit();
    }
  }

  /** Opens a backbone transaction that inserts the fact and is NOT committed (caller commits / closes). */
  public Connection holdOpen(String factText) throws Exception {
    Connection c = backboneAdmin.getConnection();
    c.setAutoCommit(false);
    insert(c, LegacyMutationFact.parse(factText).eventId(), factText);
    return c;
  }

  private static void insert(Connection c, String eventId, String text) throws Exception {
    try (PreparedStatement ps =
        c.prepareStatement("INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)")) {
      ps.setString(1, eventId);
      ps.setString(2, KeBackboneReader.EVENT_TYPE);
      ps.setString(3, text);
      ps.setString(4, text);
      ps.executeUpdate();
    }
  }

  public KeBackboneReader reader() {
    return new KeBackboneReader(backboneReader);
  }

  public KnowledgeEngineApplyService applyService() {
    return new KnowledgeEngineApplyService(runtime, new OutboxStore(runtime.jdbc(), JSON));
  }

  public PostgresKeShadowStore store() {
    return new PostgresKeShadowStore(runtime);
  }

  /** The production assembly ({@link KeShadowConsumer#create}). */
  public KeShadowConsumer consumer() {
    return KeShadowConsumer.create(reader(), runtime, new OutboxStore(runtime.jdbc(), JSON));
  }

  /** A consumer with a custom apply port / store (fault injection). */
  public KeShadowConsumer consumer(KeShadowApplyPort port, KeShadowStore store) {
    return new KeShadowConsumer(reader(), runtime, port, store, ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW);
  }

  /** Admin (migration owner) access to the Knowledge Engine database. */
  public JdbcClient owner() {
    return JdbcClient.create(ke.ownerConnection());
  }

  public Map<dev.kpssos.contracts.generated.KeAuthoringTable, Map<String, String>> mirrorRows() {
    return KeShadowCorpus.mirrorRows(new AuthoringMirrorStore(owner()));
  }

  public long count(String table) {
    return owner().sql("SELECT count(*)::bigint FROM knowledge_engine." + table).query(Long.class).single();
  }

  public KeShadowCursor cursor() {
    return store().find(ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW, KeShadowConsumer.GLOBAL_STREAM).orElseThrow();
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
