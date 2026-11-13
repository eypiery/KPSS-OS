package dev.kpssos.platform.knowledgeengine.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.backfill.LegacyAuthoringSnapshotSource;
import dev.kpssos.platform.knowledgeengine.backfill.SnapshotPage;
import dev.kpssos.platform.knowledgeengine.backfill.SnapshotSourceException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * An in-memory Core authoring snapshot at watermark W ({@link LegacyAuthoringSnapshotSource}, contract
 * {@code knowledge-engine.get-authoring-snapshot.v1} paging rules), served to the REAL W5-F
 * {@code AuthoringBackfillService} in the W5-H resume tests.
 *
 * <p>Built from a SEPARATE reference Knowledge Engine datastore: the corpus pre-op state loaded like a backfill at
 * watermark 0, then the corpus' recorded facts {@code 1..W} applied in order through the real
 * {@link KnowledgeEngineApplyService} (each one reproduces Core's recorded post-state hashes, so the reference mirror IS
 * Core's authoring state at W for every table the corpus records), then every table exported in the row encoding, in key
 * order; the role pseudo-table is the corpus role snapshot. Tables whose Core end state the corpus does not record
 * ({@code validation_rule} = the seed registry, {@code stale_dependency_queue}) are exported as the reference holds them.
 *
 * <p>The reference datastore re-creates the cluster-wide Knowledge Engine roles, so it is built and closed BEFORE a
 * {@link KeShadowHarness} is opened (never while one is open).
 */
public final class KeShadowSnapshot implements LegacyAuthoringSnapshotSource {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final List<KeAuthoringTable> ORDER = AuthoringSnapshotTables.order();

  private final long watermark;
  private final Map<KeAuthoringTable, List<ObjectNode>> tables;

  private KeShadowSnapshot(long watermark, Map<KeAuthoringTable, List<ObjectNode>> tables) {
    this.watermark = watermark;
    this.tables = tables;
  }

  /** The W5-G2 corpus snapshots at each of {@code watermarks} (0 = the pre-op state). */
  public static Map<Integer, KeShadowSnapshot> w5g2At(int... watermarks) {
    return at(KeShadowCorpus.W5G2, watermarks);
  }

  /** Snapshots of {@code corpusResource} at each of {@code watermarks}, from ONE reference datastore. */
  public static Map<Integer, KeShadowSnapshot> at(String corpusResource, int... watermarks) {
    KeShadowCorpus corpus = KeShadowCorpus.load(corpusResource);
    List<LegacyMutationFact> facts = corpus.facts();
    int[] wanted = Arrays.stream(watermarks).distinct().sorted().toArray();
    if (wanted.length == 0 || wanted[0] < 0 || wanted[wanted.length - 1] > facts.size()) {
      throw new IllegalArgumentException("watermarks must be 0.." + facts.size());
    }
    Map<Integer, KeShadowSnapshot> out = new TreeMap<>();
    try (KnowledgeEngineProvisioning reference = KnowledgeEngineProvisioning.migrated();
        ContextBoundDataSource backfill = reference.newBackfillDataSource();
        ContextBoundDataSource runtime = reference.newRuntimeDataSource()) {
      corpus.loadBaseline(backfill);
      KnowledgeEngineApplyService apply = new KnowledgeEngineApplyService(runtime, new OutboxStore(runtime.jdbc(), JSON));
      AuthoringMirrorStore store = new AuthoringMirrorStore(JdbcClient.create(reference.ownerConnection()));
      int applied = 0;
      for (int w : wanted) {
        while (applied < w) {
          LegacyMutationFact fact = facts.get(applied);
          GraphApplyOutcome outcome = apply.apply(fact);
          if (!outcome.applied()) {
            throw new IllegalStateException("the reference mirror could not apply #" + fact.sequence() + ": " + outcome);
          }
          applied++;
        }
        out.put(w, export(w, store, corpus));
      }
    }
    return out;
  }

  private static KeShadowSnapshot export(long watermark, AuthoringMirrorStore store, KeShadowCorpus corpus) {
    Map<KeAuthoringTable, List<ObjectNode>> tables = new EnumMap<>(KeAuthoringTable.class);
    for (KeAuthoringTable table : ORDER) {
      List<ObjectNode> rows = new ArrayList<>(table == AuthoringSnapshotTables.ROLE_MIRROR ? corpus.roleRows() : store.readAll(table));
      rows.sort(
          (a, b) ->
              AuthoringSnapshotTables.compareKeys(table, AuthoringSnapshotTables.keyObject(table, a), AuthoringSnapshotTables.keyObject(table, b)));
      tables.put(table, List.copyOf(rows));
    }
    return new KeShadowSnapshot(watermark, tables);
  }

  public long watermark() {
    return watermark;
  }

  /** The rows of one table (key order). */
  public List<ObjectNode> rows(KeAuthoringTable table) {
    return tables.get(table);
  }

  @Override
  public SnapshotPage firstPage(int limit) {
    return page(0, 0, limit);
  }

  @Override
  public SnapshotPage nextPage(long requestedWatermark, String cursor, int limit) {
    if (requestedWatermark != watermark) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE, "this snapshot holds watermark " + watermark);
    }
    String[] parts = cursor == null ? new String[0] : cursor.split(":");
    if (parts.length != 4 || !"w5h".equals(parts[0]) || !Long.toString(watermark).equals(parts[1])) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "not a cursor of this snapshot");
    }
    try {
      return page(Integer.parseInt(parts[2]), Long.parseLong(parts[3]), limit);
    } catch (RuntimeException e) {
      throw new SnapshotSourceException(KeAuthoringSnapshotFailureCode.INVALIDCURSOR, "not a cursor of this snapshot");
    }
  }

  private SnapshotPage page(int ordinal, long offset, int limit) {
    int bounded = Math.min(Math.max(1, limit), SnapshotPage.MAX_ROWS);
    KeAuthoringTable table = ORDER.get(ordinal);
    List<ObjectNode> rows = tables.get(table);
    int from = Math.toIntExact(offset);
    int to = Math.min(rows.size(), from + bounded);
    List<ObjectNode> slice = new ArrayList<>(to - from);
    for (ObjectNode row : rows.subList(from, to)) {
      slice.add(row.deepCopy());
    }
    String next;
    if (to < rows.size()) {
      next = cursor(ordinal, to);
    } else if (ordinal + 1 < ORDER.size()) {
      next = cursor(ordinal + 1, 0);
    } else {
      next = null;
    }
    return new SnapshotPage(watermark, table, from, slice, next);
  }

  private String cursor(int ordinal, long offset) {
    return "w5h:" + watermark + ":" + ordinal + ":" + offset;
  }
}
