package dev.kpssos.platform.knowledgeengine.parity;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.backfill.LegacyAuthoringSnapshotSource;
import dev.kpssos.platform.knowledgeengine.backfill.RoleGrantMirror;
import dev.kpssos.platform.knowledgeengine.backfill.SnapshotPage;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.parity.KeParityFinding.Category;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.ContentVersionEntry;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.GovernanceEntry;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.PublishedHead;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.SpringState;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.TablePolicy;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.TableResult;
import dev.kpssos.platform.knowledgeengine.parity.KeParityReport.TransitionGroup;
import dev.kpssos.platform.knowledgeengine.publication.PublishedBodyBuilder.PublishedBody;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.Function;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The Knowledge Engine WATERMARK RECONCILIATION (W5-I; WAVE5_EXECUTION_BRIEF §4 "W5-I"; WAVE5_KE_QB_PLAN §2.3): the Core
 * authoring snapshot at watermark W against the Spring {@code knowledge_engine} datastore. NON-AUTHORITATIVE and
 * READ-ONLY on both sides; it repairs nothing.
 *
 * <p>The CORE side is only ever the authoring-snapshot export ({@link LegacyAuthoringSnapshotSource}, in production
 * {@code FileLegacyAuthoringSnapshotSource} over the {@code scripts/ke/export-authoring-snapshot.ts} directory): Spring
 * never connects to Core. The SPRING side is read through the caller's {@link JdbcClient} on the Knowledge Engine
 * datastore (the runtime role reads every table involved). Built with {@link #consistent(DataSource)} (the operator CLI
 * does), every Spring read runs in ONE {@code READ ONLY} / {@code REPEATABLE READ} transaction, so a consumer drain or a
 * backfill running meanwhile cannot make the report mix positions; built over a bare {@link JdbcClient}, the reads are
 * separate statements and the caller must keep the datastore quiet.
 *
 * <p>Checks, each producing keys / hashes only:
 *
 * <ol>
 *   <li><b>position</b>: the Spring watermark — the shadow consumer's apply cursor ({@code applied_sequence}), or, with
 *       no cursor, the latest completed backfill — must equal W; a halted stream or a backfill in progress is a drift;
 *   <li><b>per-table row hashes</b>: for every one of the 32 snapshot tables, every row's canonical row hash on both
 *       sides by canonical key (missing / extra / mismatched) plus a per-table digest. The role pseudo-table is compared
 *       with the role snapshot of the latest completed backfill;
 *   <li><b>content versions</b>: every Spring ContentVersion's {@code content_hash} must be the hash of its stored body
 *       and an artifact's publish sequences must be gapless; every artifact published in Core at W must have a latest
 *       ContentVersion whose hash equals the body built from Core's snapshot rows ({@link KeSnapshotArtifactReader});
 *   <li><b>governance state</b>: RFC stages and the unit / domain owners of every owned artifact, side by side;
 *   <li><b>ordered transitions</b>: review records per content ref, concept lifecycle events per concept and governance
 *       events per entity, each ordered by {@code (created_at as an instant, id)}.
 * </ol>
 *
 * <p>A Core snapshot that holds the same canonical key twice in one table (a corrupted or tampered export) is a
 * {@link Category#DUPLICATE_SNAPSHOT_KEY} drift; the first row is kept for the comparison.
 *
 * <p>KNOWN DIFFERENCES (listed, never a parity failure): {@code stale_dependency_queue} (never a fact effect, not
 * mirrored — brief §7 W4-4), the role pseudo-table and the {@code validation_rule} registry (re-snapshot-only reference
 * data the stream never carries — brief §7 W4-2). Facts Core recorded with {@code actorSource = "unresolved"} are
 * counted from the cursor (brief §7 W3-4), never treated as a difference.
 */
public final class KeParityReconciler {

  /** Tables whose differences are known differences, with the reason recorded in the report. */
  static final Map<KeAuthoringTable, String> KNOWN_DIFFERENCE_TABLES =
      Map.of(
          KeAuthoringTable.StaleDependencyQueue, "brief 7 W4-4: never a fact effect, not mirrored by the stream",
          KeAuthoringTable.ProfileRoleAssignment, "brief 7 W4-2: the role mirror is re-snapshot-only",
          KeAuthoringTable.ValidationRule, "brief 7 W4-2: registry reference data is re-snapshot-only");

  private static final List<KeArtifactKind> OWNED_KINDS =
      List.of(KeArtifactKind.Concept, KeArtifactKind.FactNode, KeArtifactKind.Block, KeArtifactKind.Page);

  /**
   * The canonical W5-H consumer name and its one stream — the V018 cursor key. Read here as plain data (never through the
   * {@code shadow} package: nothing outside it may reference the unwired consumer, {@code KeShadowArchTest}).
   */
  public static final String CANONICAL_CONSUMER = "knowledge-engine-shadow";

  public static final String GLOBAL_STREAM = "global";

  private static final Pattern CONSUMER_NAME = Pattern.compile("^[a-z0-9][a-z0-9._-]{2,63}$");

  private final JdbcClient spring;
  private final AuthoringMirrorStore mirror;
  private final RoleGrantMirror roles;
  private final String consumer;
  /** When set, every Spring read runs inside one read-only repeatable-read transaction. */
  private final TransactionTemplate snapshotTx;

  /**
   * A reconciler whose Spring reads all run in ONE {@code READ ONLY}, {@code REPEATABLE READ} transaction on
   * {@code spring} (one consistent PostgreSQL snapshot), against the canonical shadow consumer's cursor.
   */
  public static KeParityReconciler consistent(DataSource spring) {
    Objects.requireNonNull(spring, "spring");
    DataSourceTransactionManager manager = new DataSourceTransactionManager(spring);
    manager.setEnforceReadOnly(true);
    TransactionTemplate tx = new TransactionTemplate(manager);
    tx.setReadOnly(true);
    tx.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
    tx.setName("ke-parity-reconcile");
    return new KeParityReconciler(JdbcClient.create(spring), CANONICAL_CONSUMER, tx);
  }

  /** Reconciles against the canonical shadow consumer's cursor (separate statements: keep the datastore quiet). */
  public KeParityReconciler(JdbcClient spring) {
    this(spring, CANONICAL_CONSUMER);
  }

  /** @param consumer the V018 {@code consumer_name} whose apply cursor is the Spring position */
  public KeParityReconciler(JdbcClient spring, String consumer) {
    this(spring, consumer, null);
  }

  private KeParityReconciler(JdbcClient spring, String consumer, TransactionTemplate snapshotTx) {
    this.spring = Objects.requireNonNull(spring, "spring");
    this.snapshotTx = snapshotTx;
    if (consumer == null || !CONSUMER_NAME.matcher(consumer).matches()) {
      throw new IllegalArgumentException("a shadow consumer name must be 3..64 chars matching ^[a-z0-9][a-z0-9._-]*$");
    }
    this.consumer = consumer;
    this.mirror = new AuthoringMirrorStore(spring);
    this.roles = new RoleGrantMirror(spring);
  }

  /** Reads the whole Core snapshot from {@code core} and reconciles it with the Spring datastore. */
  public KeParityReport reconcile(LegacyAuthoringSnapshotSource core) {
    Objects.requireNonNull(core, "core");
    Map<KeAuthoringTable, Map<String, ObjectNode>> coreRows = new EnumMap<>(KeAuthoringTable.class);
    List<KeParityFinding> duplicates = new ArrayList<>();
    SnapshotPage page = core.firstPage(SnapshotPage.MAX_ROWS);
    long watermark = page.watermark();
    while (true) {
      Map<String, ObjectNode> rows = coreRows.computeIfAbsent(page.table(), t -> new TreeMap<>());
      for (ObjectNode row : page.rows()) {
        String key = AuthoringSnapshotTables.rowKey(page.table(), row);
        if (rows.putIfAbsent(key, row) != null) {
          duplicates.add(
              new KeParityFinding(
                  Category.DUPLICATE_SNAPSHOT_KEY, page.table().wireValue(), key, "the Core snapshot holds this key more than once"));
        }
      }
      if (page.isLast()) {
        break;
      }
      page = core.nextPage(watermark, page.nextCursor(), SnapshotPage.MAX_ROWS);
    }
    long w = watermark;
    return snapshotTx == null
        ? compareWithSpring(w, coreRows, duplicates)
        : snapshotTx.execute(status -> compareWithSpring(w, coreRows, duplicates));
  }

  /** Every Spring read and the comparison (inside the snapshot transaction when there is one). */
  private KeParityReport compareWithSpring(
      long watermark, Map<KeAuthoringTable, Map<String, ObjectNode>> coreRows, List<KeParityFinding> duplicates) {
    List<KeParityFinding> drifts = new ArrayList<>(duplicates);
    List<KeParityFinding> known = new ArrayList<>();

    SpringState state = springState(watermark, drifts);

    Map<KeAuthoringTable, Map<String, ObjectNode>> springRows = new EnumMap<>(KeAuthoringTable.class);
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      List<ObjectNode> rows =
          AuthoringSnapshotTables.isMirrorTable(table)
              ? mirror.readAll(table)
              : state.backfillWatermark() == null ? List.of() : roles.snapshotRows(RoleGrantMirror.sourceFor(state.backfillWatermark()));
      Map<String, ObjectNode> keyed = new TreeMap<>();
      for (ObjectNode row : rows) {
        keyed.put(AuthoringSnapshotTables.rowKey(table, row), row);
      }
      springRows.put(table, keyed);
    }

    List<TableResult> tables = new ArrayList<>();
    for (KeAuthoringTable table : AuthoringSnapshotTables.order()) {
      tables.add(compareTable(table, coreRows.getOrDefault(table, Map.of()), springRows.get(table), drifts, known));
    }

    List<ContentVersionEntry> contentVersions = new ArrayList<>();
    List<PublishedHead> heads = new ArrayList<>();
    compareContentVersions(coreRows, contentVersions, heads, drifts);

    List<GovernanceEntry> governance = compareGovernance(coreRows, springRows, drifts);
    List<TransitionGroup> transitions = compareTransitions(coreRows, springRows, drifts);

    return new KeParityReport(watermark, state, tables, contentVersions, heads, governance, transitions, drifts, known);
  }

  // ---- position -----------------------------------------------------------------------------------------------------

  private record Cursor(long applied, String status, long appliedCount, long unresolved, String baseRunKey) {}

  private record Backfill(String runKey, long watermark) {}

  private SpringState springState(long watermark, List<KeParityFinding> drifts) {
    Optional<Cursor> cursor =
        spring
            .sql(
                "SELECT applied_sequence, status, applied_count, unresolved_actor_count, base_run_key"
                    + " FROM knowledge_engine.knowledge_engine_apply_cursor WHERE consumer_name = ? AND stream_key = ?")
            .params(consumer, GLOBAL_STREAM)
            .query(
                (rs, i) ->
                    new Cursor(
                        rs.getLong("applied_sequence"),
                        rs.getString("status"),
                        rs.getLong("applied_count"),
                        rs.getLong("unresolved_actor_count"),
                        rs.getString("base_run_key")))
            .optional();
    Optional<Backfill> backfill =
        spring
            .sql(
                "SELECT run_key, watermark FROM knowledge_engine.backfill_checkpoint WHERE status = 'completed'"
                    + " ORDER BY watermark DESC, completed_at DESC, run_key DESC LIMIT 1")
            .query((rs, i) -> new Backfill(rs.getString("run_key"), rs.getLong("watermark")))
            .optional();
    boolean inProgress =
        spring.sql("SELECT count(*) FROM knowledge_engine.backfill_checkpoint WHERE status = 'in_progress'").query(Long.class).single() > 0;
    long incidents =
        spring
            .sql("SELECT count(*) FROM knowledge_engine.parity_incident WHERE consumer_name = ?")
            .param(consumer)
            .query(Long.class)
            .single();

    String source;
    Long springWatermark;
    if (cursor.isPresent()) {
      source = SpringState.APPLY_CURSOR;
      springWatermark = cursor.get().applied();
    } else if (backfill.isPresent()) {
      source = SpringState.BACKFILL;
      springWatermark = backfill.get().watermark();
    } else {
      source = SpringState.NONE;
      springWatermark = null;
      drifts.add(new KeParityFinding(Category.NO_SPRING_STATE, "position", "", "no completed backfill and no shadow cursor"));
    }
    if (springWatermark != null && springWatermark != watermark) {
      drifts.add(
          new KeParityFinding(
              Category.WATERMARK_MISMATCH, "position", "", "spring " + source + " is at " + springWatermark + ", the snapshot at " + watermark));
    }
    if (cursor.isPresent() && !"active".equals(cursor.get().status())) {
      drifts.add(new KeParityFinding(Category.SHADOW_HALTED, "position", "", "the shadow stream is " + cursor.get().status()));
    }
    if (inProgress) {
      drifts.add(new KeParityFinding(Category.BACKFILL_IN_PROGRESS, "position", "", "a backfill run is in progress"));
    }
    return new SpringState(
        source,
        springWatermark,
        cursor.map(Cursor::status).orElse(null),
        cursor.map(Cursor::appliedCount).orElse(0L),
        cursor.map(Cursor::unresolved).orElse(0L),
        incidents,
        cursor.map(Cursor::baseRunKey).orElse(backfill.map(Backfill::runKey).orElse(null)),
        backfill.map(Backfill::watermark).orElse(null),
        inProgress);
  }

  // ---- tables -------------------------------------------------------------------------------------------------------

  private static TableResult compareTable(
      KeAuthoringTable table,
      Map<String, ObjectNode> core,
      Map<String, ObjectNode> spring,
      List<KeParityFinding> drifts,
      List<KeParityFinding> known) {
    String knownReason = KNOWN_DIFFERENCE_TABLES.get(table);
    List<KeParityFinding> sink = knownReason == null ? drifts : known;
    Map<String, String> coreHashes = hashes(core);
    Map<String, String> springHashes = hashes(spring);
    TreeSet<String> missing = new TreeSet<>();
    TreeSet<String> mismatched = new TreeSet<>();
    coreHashes.forEach(
        (key, hash) -> {
          String other = springHashes.get(key);
          if (other == null) {
            missing.add(key);
          } else if (!other.equals(hash)) {
            mismatched.add(key);
          }
        });
    TreeSet<String> extra = new TreeSet<>(springHashes.keySet());
    extra.removeAll(coreHashes.keySet());
    String name = table.wireValue();
    String reason = knownReason == null ? "" : " (" + knownReason + ")";
    missing.forEach(k -> sink.add(new KeParityFinding(Category.ROW_MISSING_IN_SPRING, name, k, "the Spring row is missing" + reason)));
    extra.forEach(k -> sink.add(new KeParityFinding(Category.ROW_EXTRA_IN_SPRING, name, k, "Core has no such row" + reason)));
    mismatched.forEach(k -> sink.add(new KeParityFinding(Category.ROW_HASH_MISMATCH, name, k, "the row hashes differ" + reason)));
    return new TableResult(
        name,
        knownReason == null ? TablePolicy.STRICT : TablePolicy.KNOWN_DIFFERENCE,
        knownReason,
        coreHashes.size(),
        springHashes.size(),
        digest(coreHashes),
        digest(springHashes),
        List.copyOf(missing),
        List.copyOf(extra),
        List.copyOf(mismatched));
  }

  private static Map<String, String> hashes(Map<String, ObjectNode> rows) {
    Map<String, String> out = new TreeMap<>();
    rows.forEach((key, row) -> out.put(key, AuthoringSnapshotTables.rowHash(row)));
    return out;
  }

  /** sha256 over {@code key \t hash \n} in key order: equal iff both sides hold the same keys with the same hashes. */
  static String digest(Map<String, String> keyedHashes) {
    StringBuilder text = new StringBuilder();
    new TreeMap<>(keyedHashes).forEach((key, hash) -> text.append(key).append('\t').append(hash).append('\n'));
    return KeContentHash.sha256Hex(text.toString());
  }

  // ---- content versions ---------------------------------------------------------------------------------------------

  private record StoredVersion(String id, String kind, String artifactId, int sequence, String origin, String body, String contentHash) {}

  private void compareContentVersions(
      Map<KeAuthoringTable, Map<String, ObjectNode>> coreRows,
      List<ContentVersionEntry> entries,
      List<PublishedHead> heads,
      List<KeParityFinding> drifts) {
    List<StoredVersion> stored =
        spring
            .sql(
                "SELECT id::text AS id, artifact_kind, artifact_id::text AS artifact_id, publish_sequence, origin, body::text AS body,"
                    + " content_hash FROM knowledge_engine.content_version ORDER BY artifact_kind, artifact_id, publish_sequence")
            .query(
                (rs, i) ->
                    new StoredVersion(
                        rs.getString("id"),
                        rs.getString("artifact_kind"),
                        rs.getString("artifact_id"),
                        rs.getInt("publish_sequence"),
                        rs.getString("origin"),
                        rs.getString("body"),
                        rs.getString("content_hash")))
            .list();
    Map<String, StoredVersion> latest = new TreeMap<>();
    Map<String, Integer> expectedNext = new TreeMap<>();
    for (StoredVersion v : stored) {
      String artifact = v.kind() + ":" + v.artifactId();
      boolean matches;
      try {
        matches = KeContentHash.contentHash(KeCanonicalJson.parseStrict(v.body())).equals(v.contentHash());
      } catch (RuntimeException invalid) {
        matches = false;
      }
      if (!matches) {
        drifts.add(
            new KeParityFinding(
                Category.CONTENT_VERSION_HASH_MISMATCH, "content_version", artifact + "#" + v.sequence(), "content_hash is not the hash of the stored body"));
      }
      int expected = expectedNext.getOrDefault(artifact, 1);
      if (v.sequence() != expected) {
        drifts.add(
            new KeParityFinding(
                Category.CONTENT_VERSION_SEQUENCE_GAP, "content_version", artifact + "#" + v.sequence(), "expected publish_sequence " + expected));
      }
      expectedNext.put(artifact, v.sequence() + 1);
      latest.put(artifact, v);
      entries.add(new ContentVersionEntry(v.id(), v.kind(), v.artifactId(), v.sequence(), v.origin(), v.contentHash(), matches));
    }

    KeSnapshotArtifactReader reader = new KeSnapshotArtifactReader(coreRows);
    for (KeArtifactKind kind : KeArtifactKind.values()) {
      for (String id : reader.publishedIds(kind)) {
        String artifact = kind.wireValue() + ":" + id;
        String coreHash;
        try {
          PublishedBody body = reader.build(kind, id);
          coreHash = body.contentHash();
        } catch (IllegalArgumentException invalid) {
          coreHash = null;
          drifts.add(new KeParityFinding(Category.PUBLISHED_BODY_INVALID, "content_version", artifact, "Core's published state is not a valid body"));
        }
        StoredVersion head = latest.get(artifact);
        heads.add(new PublishedHead(kind.wireValue(), id, coreHash, head == null ? null : head.sequence(), head == null ? null : head.contentHash()));
        if (head == null) {
          drifts.add(new KeParityFinding(Category.PUBLISHED_HEAD_MISSING, "content_version", artifact, "no Spring ContentVersion"));
        } else if (coreHash != null && !coreHash.equals(head.contentHash())) {
          drifts.add(
              new KeParityFinding(
                  Category.PUBLISHED_HEAD_MISMATCH, "content_version", artifact, "Core's published body differs from Spring #" + head.sequence()));
        }
      }
    }
  }

  // ---- governance ---------------------------------------------------------------------------------------------------

  private static List<GovernanceEntry> compareGovernance(
      Map<KeAuthoringTable, Map<String, ObjectNode>> core, Map<KeAuthoringTable, Map<String, ObjectNode>> spring, List<KeParityFinding> drifts) {
    List<GovernanceEntry> out = new ArrayList<>();
    side(out, "rfc.stage", core.get(KeAuthoringTable.Rfc), spring.get(KeAuthoringTable.Rfc), r -> text(r, "stage"));
    for (KeArtifactKind kind : OWNED_KINDS) {
      KeAuthoringTable table = ownedTable(kind);
      side(out, "owners." + kind.wireValue(), core.get(table), spring.get(table), r -> text(r, "unit_owner_id") + "|" + text(r, "domain_owner_id"));
    }
    side(
        out,
        "owners.learning_objective",
        core.get(KeAuthoringTable.LearningObjective),
        spring.get(KeAuthoringTable.LearningObjective),
        r -> text(r, "unit_owner_id") + "|" + text(r, "domain_owner_id"));
    for (GovernanceEntry e : out) {
      if (!e.matches()) {
        drifts.add(new KeParityFinding(Category.GOVERNANCE_STATE_MISMATCH, e.aspect(), e.key(), "the governance value differs"));
      }
    }
    return out;
  }

  private static void side(
      List<GovernanceEntry> out, String aspect, Map<String, ObjectNode> core, Map<String, ObjectNode> spring, Function<ObjectNode, String> value) {
    Map<String, ObjectNode> c = core == null ? Map.of() : core;
    Map<String, ObjectNode> s = spring == null ? Map.of() : spring;
    TreeSet<String> keys = new TreeSet<>(c.keySet());
    keys.addAll(s.keySet());
    for (String key : keys) {
      out.add(
          new GovernanceEntry(
              aspect, key, c.containsKey(key) ? value.apply(c.get(key)) : null, s.containsKey(key) ? value.apply(s.get(key)) : null));
    }
  }

  private static KeAuthoringTable ownedTable(KeArtifactKind kind) {
    return switch (kind) {
      case Concept -> KeAuthoringTable.Concept;
      case FactNode -> KeAuthoringTable.FactNode;
      case Block -> KeAuthoringTable.Block;
      case Page -> KeAuthoringTable.Page;
    };
  }

  // ---- ordered transitions ------------------------------------------------------------------------------------------

  private record TransitionSpec(String kind, KeAuthoringTable table, String subjectColumn, Function<ObjectNode, String> step) {}

  private static final List<TransitionSpec> TRANSITIONS =
      List.of(
          new TransitionSpec(
              "review_record",
              KeAuthoringTable.ReviewRecord,
              "content_ref",
              r -> text(r, "id") + "|" + text(r, "content_version") + "|" + text(r, "outcome") + "|" + text(r, "reviewer_id")),
          new TransitionSpec("concept_lifecycle_event", KeAuthoringTable.ConceptLifecycleEvent, "concept_id", r -> text(r, "id") + "|" + text(r, "op")),
          new TransitionSpec("governance_event", KeAuthoringTable.GovernanceEvent, "entity_ref", r -> text(r, "id") + "|" + text(r, "event_type")));

  /**
   * {@code created_at} as an INSTANT (a raw-string order is not chronological when the fractional-second precision
   * varies), unparseable / missing values last; then the raw text and the id as tie-breakers.
   */
  private static final Comparator<ObjectNode> BY_TIME_THEN_ID =
      Comparator.comparing((ObjectNode r) -> instant(text(r, "created_at")), Comparator.nullsLast(Comparator.naturalOrder()))
          .thenComparing(r -> String.valueOf(text(r, "created_at")))
          .thenComparing(r -> String.valueOf(text(r, "id")));

  /** {@code timestamp} as an instant ({@code 'T'} or space separator, with an offset), or null when it is not one. */
  static Instant instant(String timestamp) {
    if (timestamp == null) {
      return null;
    }
    try {
      return OffsetDateTime.parse(timestamp.strip().replace(' ', 'T')).toInstant();
    } catch (DateTimeParseException notAnOffsetTimestamp) {
      return null;
    }
  }

  private static List<TransitionGroup> compareTransitions(
      Map<KeAuthoringTable, Map<String, ObjectNode>> core, Map<KeAuthoringTable, Map<String, ObjectNode>> spring, List<KeParityFinding> drifts) {
    List<TransitionGroup> out = new ArrayList<>();
    for (TransitionSpec spec : TRANSITIONS) {
      Map<String, List<String>> c = ordered(core.get(spec.table()), spec);
      Map<String, List<String>> s = ordered(spring.get(spec.table()), spec);
      Set<String> subjects = new TreeSet<>(c.keySet());
      subjects.addAll(s.keySet());
      for (String subject : subjects) {
        TransitionGroup group = new TransitionGroup(spec.kind(), subject, c.getOrDefault(subject, List.of()), s.getOrDefault(subject, List.of()));
        out.add(group);
        if (!group.matches()) {
          drifts.add(new KeParityFinding(Category.TRANSITION_ORDER_MISMATCH, spec.kind(), subject, "the ordered history differs"));
        }
      }
    }
    return out;
  }

  private static Map<String, List<String>> ordered(Map<String, ObjectNode> rows, TransitionSpec spec) {
    Map<String, List<ObjectNode>> bySubject = new TreeMap<>();
    if (rows != null) {
      for (ObjectNode row : rows.values()) {
        bySubject.computeIfAbsent(String.valueOf(text(row, spec.subjectColumn())), k -> new ArrayList<>()).add(row);
      }
    }
    Map<String, List<String>> out = new TreeMap<>();
    bySubject.forEach((subject, list) -> out.put(subject, list.stream().sorted(BY_TIME_THEN_ID).map(spec.step()).toList()));
    return out;
  }

  private static String text(JsonNode row, String column) {
    JsonNode value = row.get(column);
    return value == null || value.isNull() ? null : value.asText();
  }
}
