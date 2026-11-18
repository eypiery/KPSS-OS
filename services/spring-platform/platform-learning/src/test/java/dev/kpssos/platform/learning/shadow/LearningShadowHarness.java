package dev.kpssos.platform.learning.shadow;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.application.LearningOperationService;
import dev.kpssos.platform.learning.application.LearningShadowApplier;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.persistence.JdbcBackfillCheckpointStore;
import dev.kpssos.platform.learning.persistence.JdbcEvidenceStore;
import dev.kpssos.platform.learning.persistence.JdbcGlkStore;
import dev.kpssos.platform.learning.persistence.JdbcGlobalSrStore;
import dev.kpssos.platform.learning.persistence.JdbcLegacyMirrorStore;
import dev.kpssos.platform.learning.persistence.JdbcPreparationProgressStore;
import dev.kpssos.platform.learning.persistence.JdbcShadowCursorStore;
import dev.kpssos.platform.learning.persistence.JdbcSrMergeAuditStore;
import dev.kpssos.platform.learning.port.MigratedPreparationPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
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
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-F test harness (WAVE7_EXECUTION_BRIEF §4 W7-F "LearningShadowHarness"): a disposable, migrated Learning datastore on
 * the shared real PostgreSQL 17 container (V001..V019 as committed), a SEPARATE backbone database holding the REAL
 * {@code platform_event_backbone} table ({@link PostgresEventBackbone#ensureSchema()}) read through a narrow SELECT-only
 * role, W7-E's JDBC stores over the runtime role, the backfill checkpoint written through the backfill role, and fake
 * cross-context ports (attribution; W7-D2's synthetic sealed mapping). Canonical envelopes are inserted into the
 * backbone one transaction each, or several in ONE transaction (a shared {@code append_xid}).
 */
public final class LearningShadowHarness implements AutoCloseable {

  static final String READER_ROLE = "kpss_learning_backbone_reader";
  static final String READER_PW = "syn_learning_backbone_reader_pw"; // synthetic — never a real secret

  public static final UUID PREPARATION_ID = UUID.fromString("00000000-0000-4000-8000-00000007e001");
  public static final UUID EXAM_VERSION_ID = UUID.fromString("00000000-0000-4000-8000-00000007e002");

  public final LearningProvisioning db;
  public final ContextBoundDataSource runtime;
  public final ContextBoundDataSource backfill;
  public final HikariDataSource backboneAdmin;
  public final HikariDataSource backboneReader;
  public final LegacyMirrorStore mirrors;
  public final EvidenceStore evidence;
  public final PreparationProgressStore progress;
  public final GlkStore glk;
  public final GlobalSrStore globalSr;
  public final SrMergeAuditStore audits;
  public final ShadowCursorStore cursors;
  public final BackfillCheckpointStore checkpoints;
  public final SyntheticConceptResolution concepts;
  /** Per-learner attribution (default: attributed to {@link #PREPARATION_ID}). */
  public final Map<UUID, PreparationScope> scopes = new ConcurrentHashMap<>();
  public final MigratedPreparationPort preparations;
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  private LearningShadowHarness(SyntheticConceptResolution concepts) {
    this.db = LearningProvisioning.migrated();
    cleanups.push(db::close);
    this.runtime = db.newRuntimeDataSource();
    cleanups.push(runtime::close);
    this.backfill = db.newBackfillDataSource();
    cleanups.push(backfill::close);

    String backboneDb = "lrn_bb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE));
    String backboneUrl = PostgresSupport.createDatabase(backboneDb);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(backboneDb));
    this.backboneAdmin = PostgresSupport.dataSource(backboneUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    cleanups.push(backboneAdmin::close);
    new PostgresEventBackbone(backboneAdmin, LearningFacts.JSON); // ensureSchema(): the REAL platform_event_backbone table
    PostgresSupport.execAdminOn(backboneUrl, "GRANT CONNECT ON DATABASE " + backboneDb + " TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    this.backboneReader = PostgresSupport.dataSource(backboneUrl, READER_ROLE, READER_PW);
    cleanups.push(backboneReader::close);

    this.mirrors = new JdbcLegacyMirrorStore(runtime.dataSource());
    this.evidence = new JdbcEvidenceStore(runtime.dataSource());
    this.progress = new JdbcPreparationProgressStore(runtime.dataSource());
    this.glk = new JdbcGlkStore(runtime.dataSource());
    this.globalSr = new JdbcGlobalSrStore(runtime.dataSource());
    this.audits = new JdbcSrMergeAuditStore(runtime.dataSource());
    this.cursors = new JdbcShadowCursorStore(runtime.dataSource());
    this.checkpoints = new JdbcBackfillCheckpointStore(backfill.dataSource());
    this.concepts = concepts;
    this.preparations =
        user -> scopes.getOrDefault(user, new PreparationScope.Attributed(PREPARATION_ID, SyntheticConceptResolution.CURRICULUM_VERSION_ID, EXAM_VERSION_ID));
  }

  /** READY synthetic mapping (T9 fixture (a)). */
  public static LearningShadowHarness ready() {
    return new LearningShadowHarness(SyntheticConceptResolution.ready());
  }

  /** Sealed but NOT_READY synthetic mapping (T9 fixture (b)). */
  public static LearningShadowHarness notReady() {
    return new LearningShadowHarness(SyntheticConceptResolution.notReady());
  }

  /** W7-E's read-only parity reads over the runtime role (the replay-parity comparison reads through these). */
  public dev.kpssos.platform.learning.store.LearningParityReadStore parityReads() {
    return new dev.kpssos.platform.learning.persistence.JdbcLearningParityReadStore(runtime.dataSource());
  }

  /** W7-E's REAL baseline backfill over the backfill role, reading {@code baseline}; every learner eligible. */
  public dev.kpssos.platform.learning.backfill.LearningBackfillService backfillService(
      dev.kpssos.platform.learning.port.ProgressBaselinePort baseline) {
    return new dev.kpssos.platform.learning.backfill.LearningBackfillService(
        baseline,
        user -> dev.kpssos.platform.learning.port.LearnerEligibility.ELIGIBLE,
        preparations,
        concepts,
        dev.kpssos.platform.learning.persistence.LearningStores.over(backfill.dataSource()),
        ConceptStage.v1(),
        Clock.systemUTC(),
        20);
  }

  /** W7-F's §C5 operation over W7-E's stores and {@link ConceptStage#v1()}. */
  public LearningOperationService operations() {
    return new LearningOperationService(
        mirrors, evidence, progress, glk, globalSr, audits, preparations, concepts, ConceptStage.v1(), Clock.systemUTC());
  }

  public LearningBackboneReader reader() {
    return new LearningBackboneReader(backboneReader);
  }

  public LearningShadowConsumer consumer() {
    return consumer(operations(), 20);
  }

  public LearningShadowConsumer consumer(int maxHoldPasses) {
    return consumer(operations(), maxHoldPasses);
  }

  public LearningShadowConsumer consumer(LearningShadowApplier applier, int maxHoldPasses) {
    return new LearningShadowConsumer(reader(), runtime, applier, cursors, LearningShadowConsumer.CONSUMER_NAME, maxHoldPasses);
  }

  // ------------------------------------------------------------------------------------------------ checkpoints

  /** A completed backfill checkpoint for the learner at {@code learningFactStream} (through the backfill role). */
  public void completeBackfill(String runKey, UUID user, long learningFactStream) {
    Instant now = Instant.now();
    checkpoints.startOrResumeRun(runKey, now);
    checkpoints.beginLearner(runKey, user, new StreamWatermark(0, 0, learningFactStream), now);
    checkpoints.completeLearner(runKey, user, now);
  }

  /** An in-progress backfill checkpoint for the learner (the shadow is then NOT READY for it). */
  public void startBackfill(String runKey, UUID user, long learningFactStream) {
    Instant now = Instant.now();
    checkpoints.startOrResumeRun(runKey, now);
    checkpoints.beginLearner(runKey, user, new StreamWatermark(0, 0, learningFactStream), now);
  }

  // ------------------------------------------------------------------------------------------------ backbone

  /** Each envelope in its OWN backbone transaction, in the given order. */
  public void publish(ObjectNode... envelopes) {
    for (ObjectNode e : envelopes) {
      publishRaw(e.path("eventId").asText(), e.path("type").asText(), LearningFacts.canonical(e));
    }
  }

  /** Several envelopes in ONE backbone transaction (one shared {@code append_xid}). */
  public void publishInOneTransaction(List<ObjectNode> envelopes) throws Exception {
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      for (ObjectNode e : envelopes) {
        insert(c, e.path("eventId").asText(), e.path("type").asText(), LearningFacts.canonical(e));
      }
      c.commit();
    }
  }

  /** One raw backbone row (own transaction). */
  public void publishRaw(String eventId, String eventType, String canonicalEnvelope) {
    JdbcClient.create(backboneAdmin)
        .sql("INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)")
        .params(eventId, eventType, canonicalEnvelope, canonicalEnvelope)
        .update();
  }

  /** An open backbone transaction holding one row (the caller commits / rolls back): the late-commit case. */
  public Connection openTransactionWith(ObjectNode envelope) throws Exception {
    Connection c = backboneAdmin.getConnection();
    c.setAutoCommit(false);
    insert(c, envelope.path("eventId").asText(), envelope.path("type").asText(), LearningFacts.canonical(envelope));
    return c;
  }

  private static void insert(Connection c, String eventId, String type, String text) throws Exception {
    try (PreparedStatement ps =
        c.prepareStatement("INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)")) {
      ps.setString(1, eventId);
      ps.setString(2, type);
      ps.setString(3, text);
      ps.setString(4, text);
      ps.executeUpdate();
    }
  }

  /** The backbone rows grouped by {@code append_xid}: the per-transaction row counts, in xid order. */
  public List<Long> backboneTransactionSizes() {
    return JdbcClient.create(backboneAdmin)
        .sql("SELECT count(*) FROM platform_event_backbone GROUP BY append_xid ORDER BY append_xid")
        .query(Long.class)
        .list();
  }

  // ------------------------------------------------------------------------------------------------ reads (owner)

  public JdbcClient owner() {
    return db.owner();
  }

  public Optional<LegacyMirrorStore.MirrorRow> mirror(LearningDataset dataset, UUID user, String ref) {
    return mirrors.find(dataset, user, ref);
  }

  public List<EvidenceStore.EvidenceRow> chain(EvidenceKind kind, String ref) {
    return evidence.chain(kind, ref);
  }

  /** The learner's incidents as {@code kind|stream_position|detail}, oldest first. */
  public List<String> incidents(UUID user) {
    return owner()
        .sql("SELECT kind || '|' || coalesce(stream_position::text, '-') || '|' || detail FROM learning.learning_parity_incident"
            + " WHERE user_id = ? ORDER BY recorded_at, id")
        .param(user)
        .query(String.class)
        .list();
  }

  /**
   * The consumer-level incidents (D-W7-F-incident-2: invalid envelopes naming no learner) as {@code
   * kind|backbone_event_id|backbone_append_xid|detail}, in backbone order.
   */
  public List<String> consumerIncidents() {
    return owner()
        .sql("SELECT kind || '|' || backbone_event_id || '|' || backbone_append_xid || '|' || detail FROM learning.learning_consumer_incident"
            + " WHERE consumer_name = ? ORDER BY backbone_append_xid, backbone_event_id")
        .param(LearningShadowConsumer.CONSUMER_NAME)
        .query(String.class)
        .list();
  }

  /** The learner's receipts as {@code position -> affected_topic_keys}. */
  public Map<Long, List<String>> receipts(UUID user) {
    Map<Long, List<String>> out = new java.util.TreeMap<>();
    owner()
        .sql("SELECT stream_position, affected_topic_keys FROM learning.learning_shadow_receipt WHERE user_id = ? ORDER BY stream_position")
        .param(user)
        .query(
            (rs, n) -> {
              String[] keys = (String[]) rs.getArray(2).getArray();
              out.put(rs.getLong(1), List.of(keys));
              return null;
            })
        .list();
    return out;
  }

  public ShadowCursorStore.CursorRow cursor(UUID user) {
    return cursors.find(LearningShadowConsumer.CONSUMER_NAME, user).orElseThrow();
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
