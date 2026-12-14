package dev.kpssos.platform.planner.shadow;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import dev.kpssos.platform.planner.PlannerProvisioning;
import dev.kpssos.platform.planner.application.PlannerFactApplier;
import dev.kpssos.platform.planner.application.PlannerShadowApplier;
import dev.kpssos.platform.planner.backfill.PlannerBackfill;
import dev.kpssos.platform.planner.backfill.PlannerBackfillSummary;
import dev.kpssos.platform.planner.persistence.PlannerStores;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerPreparationPort;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.port.PlannerTopicResolutionPort;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W8-F test harness ({@code PlannerShadowHarness}, WAVE8_EXECUTION_BRIEF §4 W8-F): a disposable, migrated Planner datastore
 * on the shared real PostgreSQL 17 container (V001..V020 as in the tree), a SEPARATE backbone database holding the REAL
 * {@code platform_event_backbone} table ({@link PostgresEventBackbone#ensureSchema()}) read through a narrow SELECT-only
 * role, W8-E's JDBC stores over the runtime role (the shadow) and over the backfill role (W8-E's REAL {@link
 * PlannerBackfill}, which writes the completed checkpoint the shadow opens its cursor at), and fake cross-context ports
 * (attribution; topic resolution by key prefix). Canonical envelopes are inserted into the backbone one transaction each,
 * or several in ONE transaction (a shared {@code append_xid}). Synthetic values only.
 */
public final class PlannerShadowHarness implements AutoCloseable {

  static final String READER_ROLE = "kpss_planner_backbone_reader";
  static final String READER_PW = "syn_planner_backbone_reader_pw"; // synthetic — never a real secret

  public static final UUID CURRICULUM_VERSION_ID = UUID.fromString("00000000-0000-4000-8000-0000008f0e01");
  public static final UUID EXAM_VERSION_ID = UUID.fromString("00000000-0000-4000-8000-0000008f0e02");

  public final PlannerProvisioning db;
  public final ContextBoundDataSource runtime;
  public final ContextBoundDataSource backfill;
  public final HikariDataSource backboneAdmin;
  public final HikariDataSource backboneReader;
  public final PlannerStores runtimeStores;
  public final PlannerStores backfillStores;
  /** Per-learner attribution override (default: attributed to {@link #preparationOf}). */
  public final Map<UUID, PlannerPreparationScope> scopes = new ConcurrentHashMap<>();
  public final PlannerPreparationPort preparations;
  public final PlannerTopicResolutionPort topics;
  public final AtomicInteger topicReads = new AtomicInteger();
  private final Deque<Runnable> cleanups = new ArrayDeque<>();

  public PlannerShadowHarness() {
    this.db = PlannerProvisioning.migrated();
    cleanups.push(db::close);
    this.runtime = db.newRuntimeDataSource();
    cleanups.push(runtime::close);
    this.backfill = db.newBackfillDataSource();
    cleanups.push(backfill::close);

    String backboneDb = "pln_bb_" + Long.toHexString(System.nanoTime());
    PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE);
    PostgresSupport.execAdmin("CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + READER_PW + "'");
    cleanups.push(() -> PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + READER_ROLE));
    String backboneUrl = PostgresSupport.createDatabase(backboneDb);
    cleanups.push(() -> PostgresSupport.dropDatabaseIfExists(backboneDb));
    this.backboneAdmin = PostgresSupport.dataSource(backboneUrl, PostgresSupport.adminUser(), PostgresSupport.adminPassword());
    cleanups.push(backboneAdmin::close);
    new PostgresEventBackbone(backboneAdmin, PlannerFacts.JSON); // ensureSchema(): the REAL platform_event_backbone table
    PostgresSupport.execAdminOn(backboneUrl, "GRANT CONNECT ON DATABASE " + backboneDb + " TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
    PostgresSupport.execAdminOn(backboneUrl, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    this.backboneReader = PostgresSupport.dataSource(backboneUrl, READER_ROLE, READER_PW);
    cleanups.push(backboneReader::close);

    this.runtimeStores = PlannerStores.over(runtime.dataSource());
    this.backfillStores = PlannerStores.over(backfill.dataSource());
    this.preparations =
        user -> scopes.getOrDefault(user, new PlannerPreparationScope.Attributed(preparationOf(user), CURRICULUM_VERSION_ID, EXAM_VERSION_ID));
    this.topics =
        (pin, subject, topic) -> {
          topicReads.incrementAndGet();
          return topic.startsWith("unknown")
              ? PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY)
              : PlannerTopicResolution.resolved(topicId(subject, topic));
        };
  }

  public static UUID preparationOf(UUID user) {
    return UUID.nameUUIDFromBytes(("w8f-test-preparation:" + user).getBytes(StandardCharsets.UTF_8));
  }

  public static UUID topicId(String subject, String topic) {
    return UUID.nameUUIDFromBytes(("w8f-test-topic:" + subject + "/" + topic).getBytes(StandardCharsets.UTF_8));
  }

  // ------------------------------------------------------------------------------------------------ assembly

  public PlannerFactApplier applier() {
    return PlannerFactApplier.over(runtimeStores, preparations, topics, Clock.systemUTC());
  }

  public PlannerBackboneReader reader() {
    return new PlannerBackboneReader(backboneReader);
  }

  public PlannerShadowConsumer consumer() {
    return consumer(applier(), 20);
  }

  public PlannerShadowConsumer consumer(int maxHoldPasses) {
    return consumer(applier(), maxHoldPasses);
  }

  public PlannerShadowConsumer consumer(PlannerShadowApplier applier, int maxHoldPasses) {
    return new PlannerShadowConsumer(reader(), runtime, applier, runtimeStores.shadowCursors(), PlannerShadowConsumer.CONSUMER_NAME, maxHoldPasses);
  }

  // ------------------------------------------------------------------------------------------------ backfill

  /** W8-E's REAL backfill (backfill role) of {@code learners}' current baseline under {@code runKey}; all eligible. */
  public PlannerBackfillSummary backfill(String runKey, LearnerPlannerBaseline... learners) {
    List<LearnerPlannerBaseline> sorted = new ArrayList<>(List.of(learners));
    sorted.sort(Comparator.comparing(l -> l.userId().toString()));
    PlannerBackfill run =
        PlannerBackfill.over(
            (after, limit) -> after == null ? new PlannerBaselinePage(null, sorted, null) : new PlannerBaselinePage(after, List.of(), null),
            user -> PlannerEligibility.ELIGIBLE,
            preparations,
            topics,
            backfillStores,
            Clock.systemUTC(),
            PlannerBaselinePage.MAX_LEARNERS);
    return run.run(runKey);
  }

  /** An in-progress backfill checkpoint for the learner (the shadow is then NOT READY for it). */
  public void startBackfill(String runKey, UUID user, long plannerFactStream) {
    Instant now = Instant.now();
    backfillStores.backfill().startOrResumeRun(runKey, now);
    backfillStores.backfill().beginLearner(runKey, user, new PlannerWatermark(0, plannerFactStream), now);
  }

  // ------------------------------------------------------------------------------------------------ backbone

  /** Each envelope in its OWN backbone transaction, in the given order. */
  public void publish(ObjectNode... envelopes) {
    for (ObjectNode e : envelopes) {
      publishRaw(e.path("eventId").asText(), e.path("type").asText(), PlannerFacts.canonical(e));
    }
  }

  /** Each envelope in its OWN backbone transaction, in the given order. */
  public void publishEach(List<ObjectNode> envelopes) {
    publish(envelopes.toArray(ObjectNode[]::new));
  }

  /** Several envelopes in ONE backbone transaction (one shared {@code append_xid}). */
  public void publishInOneTransaction(List<ObjectNode> envelopes) throws Exception {
    try (Connection c = backboneAdmin.getConnection()) {
      c.setAutoCommit(false);
      for (ObjectNode e : envelopes) {
        insert(c, e.path("eventId").asText(), e.path("type").asText(), PlannerFacts.canonical(e));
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

  /** The learner's incidents as {@code kind|stream_position|detail}, oldest first. */
  public List<String> incidents(UUID user) {
    return owner()
        .sql("SELECT kind || '|' || coalesce(stream_position::text, '-') || '|' || detail FROM planner.planner_parity_incident"
            + " WHERE user_id = ? ORDER BY recorded_at, id")
        .param(user)
        .query(String.class)
        .list();
  }

  /** The learner's receipted positions, ascending. */
  public List<Long> receipts(UUID user) {
    return owner()
        .sql("SELECT stream_position FROM planner.planner_shadow_receipt WHERE user_id = ? ORDER BY stream_position")
        .param(user)
        .query(Long.class)
        .list();
  }

  /** The learner's mirrored rows as {@code row id -> row_sha256} (days and tasks). */
  public Map<UUID, String> mirrorRowShas(UUID user) {
    Map<UUID, String> out = new java.util.TreeMap<>();
    runtimeStores.mirrors().daysOf(user).forEach(d -> out.put(d.legacyDayId(), d.rowSha256()));
    runtimeStores.mirrors().tasksOf(user).forEach(t -> out.put(t.legacyTaskId(), t.rowSha256()));
    return out;
  }

  public PlannerShadowCursorStore.CursorRow cursor(UUID user) {
    return runtimeStores.shadowCursors().find(PlannerShadowConsumer.CONSUMER_NAME, user).orElseThrow();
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
