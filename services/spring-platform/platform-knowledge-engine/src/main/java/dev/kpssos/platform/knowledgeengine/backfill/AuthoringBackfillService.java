package dev.kpssos.platform.knowledgeengine.backfill;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineSchema;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillCheckpointStore.Checkpoint;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejection.Reason;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.publication.BaselinePublicationException;
import dev.kpssos.platform.knowledgeengine.publication.BaselinePublicationService;
import dev.kpssos.platform.knowledgeengine.publication.BaselinePublicationService.BaselineContext;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The Knowledge Engine AUTHORING BACKFILL (W5-F; MIGRATION_ROADMAP §M15; WAVE5_KE_QB_PLAN §2.3 "Snapshot / backfill"):
 * imports the Core authoring snapshot at watermark W ({@link LegacyAuthoringSnapshotSource}, contract
 * {@code knowledge-engine.get-authoring-snapshot.v1}) into the {@code knowledge_engine} mirror with every id PRESERVED,
 * mirrors the role assignments ({@link RoleGrantMirror}), then records the MIGRATION BASELINE of every artifact
 * ({@link BaselinePublicationService}).
 *
 * <p><b>Runs only on the backfill DataSource</b> (context {@value #BACKFILL_CONTEXT}, role
 * {@code kpss_knowledge_engine_backfill}): SELECT + INSERT on the mirror, never UPDATE / DELETE.
 *
 * <p><b>Order and completeness.</b> Pages arrive in the contract's FK order; every page must continue the snapshot (same
 * W; same table at the next offset, or the NEXT table at offset 0 — so all 32 tables are seen, none skipped) and its
 * rows must be strictly ascending by key. The one self-reference ({@code block.supports_ref}) is resolved here: the
 * whole {@code block} table is one commit unit, inserted in reference order.
 *
 * <p><b>Restartable and idempotent.</b> Each page (the block table: the whole table; the baseline: a batch of artifacts)
 * is ONE transaction that also advances {@code backfill_checkpoint} — a crash anywhere leaves the checkpoint at the
 * last committed unit and a re-run resumes there. Every insert is {@code ON CONFLICT DO NOTHING} followed by a
 * read-back whose row hash must equal the snapshot row hash, so re-importing a committed row is a verified no-op, and a
 * completed run key is a no-op as a whole.
 *
 * <p><b>Fail closed (brief §1 C8).</b> Spring is stricter than Core: a row the database refuses (CHECK, NOT NULL,
 * foreign key, type), a key that already holds DIFFERENT content (append-only rows are never rewritten), a lossy
 * read-back, or an unpublishable published artifact stops the run: the unit is rolled back, the checkpoint stays, and
 * {@link BackfillRejectedException} REPORTS every refused row of the unit. Nothing is relaxed or rewritten.
 */
public final class AuthoringBackfillService {

  /** The {@link ContextBoundDataSource} context the backfill must run on. */
  public static final String BACKFILL_CONTEXT = "knowledge-engine-backfill";

  private static final Pattern LOWER_UUID = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  private static final List<KeArtifactKind> KINDS =
      List.of(KeArtifactKind.Concept, KeArtifactKind.FactNode, KeArtifactKind.Block, KeArtifactKind.Page);
  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;

  /**
   * Tuning.
   *
   * @param pageLimit snapshot page size requested from the source (1-1000)
   * @param publicationBatch artifacts per baseline commit unit (>= 1)
   */
  public record Options(int pageLimit, int publicationBatch) {
    public static final Options DEFAULTS = new Options(SnapshotPage.MAX_ROWS, 200);

    public Options {
      if (pageLimit < 1 || pageLimit > SnapshotPage.MAX_ROWS || publicationBatch < 1) {
        throw new IllegalArgumentException("pageLimit must be 1-1000 and publicationBatch >= 1");
      }
    }
  }

  /** One commit unit, handed to the {@link CommitHook} just before it commits (inside its transaction). */
  public record CommitUnit(int ordinal, String phase, String detail) {}

  /** Called inside each unit's transaction just before COMMIT; throwing rolls the unit back (crash injection). */
  @FunctionalInterface
  public interface CommitHook {
    CommitHook NONE = unit -> {};

    void beforeCommit(CommitUnit unit);
  }

  /** How a run ended. */
  public enum Outcome {
    /** The run imported (or resumed and finished) the snapshot and its baseline. */
    COMPLETED,
    /** The run key was already completed at this watermark: nothing was read into or written to the database. */
    ALREADY_COMPLETED
  }

  /** The counters of one {@link #run} call (this invocation only, not the whole run key's history). */
  public record BackfillResult(
      String runKey,
      long watermark,
      Outcome outcome,
      long rowsInserted,
      long rowsVerified,
      long roleGrantsInserted,
      long contentVersionsMinted,
      long mapRowsRecorded,
      int unitsCommitted) {}

  private final ContextBoundDataSource dataSource;
  private final LegacyAuthoringSnapshotSource source;
  private final Clock clock;
  private final Options options;
  private final CommitHook hook;
  private final JdbcClient jdbc;
  private final TransactionTemplate tx;
  private final BackfillCheckpointStore checkpoints;
  private final AuthoringMirrorStore mirror;
  private final RoleGrantMirror roles;
  private final BaselinePublicationService publication;

  public AuthoringBackfillService(
      ContextBoundDataSource backfillDataSource,
      LegacyAuthoringSnapshotSource source,
      ObjectMapper objectMapper,
      Clock clock,
      Options options,
      CommitHook hook) {
    this.dataSource = Objects.requireNonNull(backfillDataSource, "backfillDataSource");
    if (!BACKFILL_CONTEXT.equals(backfillDataSource.contextName())) {
      throw new IllegalArgumentException("the Knowledge Engine backfill runs only on the " + BACKFILL_CONTEXT + " DataSource");
    }
    KnowledgeEngineSchema.requireCanonical(backfillDataSource.schema());
    this.source = Objects.requireNonNull(source, "source");
    this.clock = Objects.requireNonNull(clock, "clock");
    this.options = options == null ? Options.DEFAULTS : options;
    this.hook = hook == null ? CommitHook.NONE : hook;
    this.jdbc = backfillDataSource.jdbc();
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(backfillDataSource.dataSource()));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    this.checkpoints = new BackfillCheckpointStore(jdbc);
    this.mirror = new AuthoringMirrorStore(jdbc);
    this.roles = new RoleGrantMirror(jdbc);
    this.publication = new BaselinePublicationService(jdbc, new OutboxStore(jdbc, Objects.requireNonNull(objectMapper, "objectMapper")));
  }

  /** The ContextBoundDataSource this service writes through. */
  public ContextBoundDataSource dataSource() {
    return dataSource;
  }

  // ===================================================================================================================
  // run
  // ===================================================================================================================

  /**
   * Runs (or resumes) the backfill of {@code runKey}.
   *
   * @throws BackfillRejectedException fail closed: the refused unit was rolled back and is reported
   * @throws SnapshotSourceException the source can no longer serve the run's watermark ({@code SNAPSHOT_STALE}) or the
   *     stored cursor ({@code INVALID_CURSOR})
   * @throws IllegalStateException another run holds the run key, or a completed run key is re-run against another W
   */
  public BackfillResult run(String runKey) {
    if (runKey == null || runKey.isBlank() || runKey.length() > 200) {
      throw new IllegalArgumentException("runKey must be 1-200 characters");
    }
    Run run = new Run(runKey);
    Checkpoint existing = checkpoints.find(runKey).orElse(null);
    if (existing != null && existing.completed()) {
      long sourceWatermark = source.firstPage(1).watermark();
      if (sourceWatermark != existing.watermark()) {
        throw new IllegalStateException(
            "run key " + runKey + " completed at watermark " + existing.watermark() + " but the source holds watermark "
                + sourceWatermark + "; a new snapshot needs a new run key");
      }
      return run.result(existing.watermark(), Outcome.ALREADY_COMPLETED);
    }

    SnapshotPage pending = null;
    if (existing == null) {
      pending = source.firstPage(options.pageLimit());
      Instant startedAt = now();
      long watermark = pending.watermark();
      tx.executeWithoutResult(s -> checkpoints.createIfAbsent(runKey, watermark, startedAt));
      existing = checkpoints.find(runKey).orElseThrow();
      if (existing.watermark() != watermark || existing.completed()) {
        throw new IllegalStateException("run key " + runKey + " was created concurrently by another run");
      }
    }
    run.watermark = existing.watermark();
    run.startedAt = existing.startedAt();
    run.lastTable = existing.lastTable();
    run.lastKey = existing.lastKey();

    if (!BackfillCheckpointStore.PUBLICATION_PHASE.equals(run.lastTable)) {
      ImportState state;
      if (run.lastTable == null) {
        state = ImportState.initial();
        if (pending == null) {
          pending = source.firstPage(options.pageLimit());
        }
        if (pending.watermark() != run.watermark) {
          throw new SnapshotSourceException(
              KeAuthoringSnapshotFailureCode.SNAPSHOTSTALE,
              "the source now holds watermark " + pending.watermark() + ", the run imports watermark " + run.watermark);
        }
      } else {
        state = ImportState.parse(run.lastKey);
        pending = state.cursor == null ? null : source.nextPage(run.watermark, state.cursor, options.pageLimit());
      }
      importSnapshot(run, state, pending);
    }
    publishBaseline(run);
    commitUnit(run, "complete", "run completed", () -> checkpoints.complete(runKey, now()));
    return run.result(run.watermark, Outcome.COMPLETED);
  }

  // ===================================================================================================================
  // import
  // ===================================================================================================================

  private void importSnapshot(Run run, ImportState state, SnapshotPage first) {
    SnapshotPage pending = first;
    while (pending != null) {
      List<SnapshotPage> unit = new ArrayList<>();
      ImportState next = state.copy();
      advance(run, next, pending);
      unit.add(pending);
      SnapshotPage following = pending.isLast() ? null : source.nextPage(run.watermark, pending.nextCursor(), options.pageLimit());
      if (pending.table() == AuthoringSnapshotTables.SELF_REFERENCING) {
        while (following != null && following.table() == AuthoringSnapshotTables.SELF_REFERENCING) {
          advance(run, next, following);
          unit.add(following);
          following = following.isLast() ? null : source.nextPage(run.watermark, following.nextCursor(), options.pageLimit());
        }
      }
      KeAuthoringTable table = pending.table();
      List<ObjectNode> rows = new ArrayList<>();
      unit.forEach(p -> rows.addAll(p.rows()));
      SnapshotPage lastOfUnit = unit.get(unit.size() - 1);
      next.cursor = lastOfUnit.nextCursor();
      String detail = table.wireValue() + " @" + unit.get(0).tableRowOffset() + " (" + rows.size() + " rows)";
      String newKey = next.toJson();
      commitUnit(
          run,
          "import",
          detail,
          status -> {
            List<BackfillRejection> rejections = new ArrayList<>();
            if (table == AuthoringSnapshotTables.ROLE_MIRROR) {
              importRoleRows(run, rows, status, rejections);
            } else {
              List<ObjectNode> ordered = table == AuthoringSnapshotTables.SELF_REFERENCING ? referenceOrder(rows, rejections) : rows;
              importMirrorRows(run, table, ordered, status, rejections);
            }
            if (!rejections.isEmpty()) {
              throw new BackfillRejectedException(rejections);
            }
            checkpoints.advance(run.runKey, table.wireValue(), newKey, rows.size(), now());
          },
          table.wireValue(),
          newKey);
      state = next;
      pending = following;
    }
    if (state.table != AuthoringSnapshotTables.last() || state.cursor != null) {
      throw new BackfillRejectedException(
          List.of(new BackfillRejection("snapshot", null, Reason.PAGE_SEQUENCE, "the snapshot ended before its last table")));
    }
  }

  /** Validates that {@code page} continues the snapshot and advances {@code state} past it (no database access). */
  private static void advance(Run run, ImportState state, SnapshotPage page) {
    String unit = page.table().wireValue();
    if (page.watermark() != run.watermark) {
      throw sequence(unit, "page watermark " + page.watermark() + " is not the run watermark " + run.watermark);
    }
    if (state.table == null) {
      if (page.table() != AuthoringSnapshotTables.first() || page.tableRowOffset() != 0) {
        throw sequence(unit, "the snapshot must start with " + AuthoringSnapshotTables.first().wireValue() + " at offset 0");
      }
      state.enter(page.table());
    } else if (page.table() == state.table) {
      if (page.tableRowOffset() != state.tableRows) {
        throw sequence(unit, "expected offset " + state.tableRows + ", got " + page.tableRowOffset());
      }
    } else if (page.table() == AuthoringSnapshotTables.next(state.table)) {
      if (page.tableRowOffset() != 0) {
        throw sequence(unit, "a new table must start at offset 0");
      }
      state.enter(page.table());
    } else {
      throw sequence(unit, "expected " + state.table.wireValue() + " or the next table, got " + unit);
    }
    if (page.isLast() && page.table() != AuthoringSnapshotTables.last()) {
      throw sequence(unit, "the last page must belong to " + AuthoringSnapshotTables.last().wireValue());
    }
    List<BackfillRejection> rejections = new ArrayList<>();
    for (ObjectNode row : page.rows()) {
      ObjectNode key;
      try {
        key = AuthoringSnapshotTables.keyObject(page.table(), row);
      } catch (IllegalArgumentException e) {
        rejections.add(new BackfillRejection(unit, null, Reason.MALFORMED_ROW, e.getMessage()));
        continue;
      }
      String rowKey = KeCanonicalJson.canonicalize(key);
      if (state.lastRowKey != null && AuthoringSnapshotTables.compareKeys(page.table(), state.lastRowKeyObject(), key) >= 0) {
        rejections.add(new BackfillRejection(unit, rowKey, Reason.OUT_OF_ORDER, "not strictly after " + state.lastRowKey));
      }
      state.lastRowKey = rowKey;
      state.tableRows++;
    }
    if (!rejections.isEmpty()) {
      throw new BackfillRejectedException(rejections);
    }
  }

  private static BackfillRejectedException sequence(String unit, String detail) {
    return new BackfillRejectedException(List.of(new BackfillRejection(unit, null, Reason.PAGE_SEQUENCE, detail)));
  }

  private void importMirrorRows(
      Run run, KeAuthoringTable table, List<ObjectNode> rows, TransactionStatus status, List<BackfillRejection> rejections) {
    Set<String> expected = new HashSet<>(mirror.columnNames(table));
    String unit = table.wireValue();
    for (ObjectNode row : rows) {
      ObjectNode key = AuthoringSnapshotTables.keyObject(table, row);
      String rowKey = KeCanonicalJson.canonicalize(key);
      Set<String> actual = new HashSet<>();
      row.fieldNames().forEachRemaining(actual::add);
      if (!actual.equals(expected)) {
        Set<String> missing = new HashSet<>(expected);
        missing.removeAll(actual);
        Set<String> extra = new HashSet<>(actual);
        extra.removeAll(expected);
        rejections.add(
            new BackfillRejection(unit, rowKey, Reason.COLUMN_MISMATCH, "missing " + new java.util.TreeSet<>(missing) + ", unknown " + new java.util.TreeSet<>(extra)));
        continue;
      }
      String json;
      try {
        json = KeCanonicalJson.canonicalize(row);
      } catch (IllegalArgumentException e) {
        rejections.add(new BackfillRejection(unit, rowKey, Reason.MALFORMED_ROW, e.getMessage()));
        continue;
      }
      Object savepoint = status.createSavepoint();
      try {
        boolean inserted = mirror.insertIfAbsent(table, json);
        var back = mirror.readByKey(table, key);
        if (back.isEmpty()) {
          status.rollbackToSavepoint(savepoint);
          rejections.add(new BackfillRejection(unit, rowKey, Reason.UNIQUE_CONFLICT, "another row already holds one of the row's unique keys"));
        } else if (!AuthoringSnapshotTables.rowHash(back.get()).equals(AuthoringSnapshotTables.rowHash(row))) {
          status.rollbackToSavepoint(savepoint);
          rejections.add(
              inserted
                  ? new BackfillRejection(unit, rowKey, Reason.ENCODING_MISMATCH, "the stored row reads back with a different row hash")
                  : new BackfillRejection(unit, rowKey, Reason.CONFLICTING_EXISTING_ROW, "the preserved key holds different content; it is never rewritten"));
        } else if (inserted) {
          run.rowsInserted++;
        } else {
          run.rowsVerified++;
        }
      } catch (DataAccessException e) {
        status.rollbackToSavepoint(savepoint);
        rejections.add(new BackfillRejection(unit, rowKey, Reason.CONSTRAINT_VIOLATION, describe(e)));
      } finally {
        status.releaseSavepoint(savepoint);
      }
    }
  }

  private void importRoleRows(Run run, List<ObjectNode> rows, TransactionStatus status, List<BackfillRejection> rejections) {
    String unit = AuthoringSnapshotTables.ROLE_MIRROR.wireValue();
    String roleSource = RoleGrantMirror.sourceFor(run.watermark);
    for (ObjectNode row : rows) {
      String rowKey = AuthoringSnapshotTables.rowKey(AuthoringSnapshotTables.ROLE_MIRROR, row);
      JsonNode user = row.get("user_id");
      JsonNode role = row.get("role");
      if (row.size() != 2 || user == null || role == null || !user.isTextual() || !role.isTextual()
          || !LOWER_UUID.matcher(user.textValue()).matches()) {
        rejections.add(new BackfillRejection(unit, rowKey, Reason.COLUMN_MISMATCH, "a role row is exactly {user_id: lowercase uuid, role: text}"));
        continue;
      }
      UUID userId = UUID.fromString(user.textValue());
      Object savepoint = status.createSavepoint();
      try {
        boolean inserted = roles.insertIfAbsent(userId, role.textValue(), roleSource, run.startedAt);
        if (!roles.exists(userId, role.textValue(), roleSource, run.startedAt)) {
          status.rollbackToSavepoint(savepoint);
          rejections.add(new BackfillRejection(unit, rowKey, Reason.UNIQUE_CONFLICT, "the role grant could not be recorded"));
        } else if (inserted) {
          run.roleGrantsInserted++;
        } else {
          run.rowsVerified++;
        }
      } catch (DataAccessException e) {
        status.rollbackToSavepoint(savepoint);
        rejections.add(new BackfillRejection(unit, rowKey, Reason.CONSTRAINT_VIOLATION, describe(e)));
      } finally {
        status.releaseSavepoint(savepoint);
      }
    }
  }

  /**
   * The block rows in an insert order that satisfies {@code block.supports_ref} (a referenced block of the snapshot is
   * inserted first; a self-reference is allowed; a reference outside the snapshot is left to the foreign key). Rows in
   * a reference cycle are reported.
   */
  static List<ObjectNode> referenceOrder(List<ObjectNode> rows, List<BackfillRejection> rejections) {
    Map<String, ObjectNode> byId = new LinkedHashMap<>();
    for (ObjectNode row : rows) {
      JsonNode id = row.get("id");
      byId.put(id == null ? null : id.asText(), row);
    }
    List<ObjectNode> ordered = new ArrayList<>(rows.size());
    Set<String> emitted = new HashSet<>();
    List<ObjectNode> remaining = new ArrayList<>(rows);
    boolean progress = true;
    while (!remaining.isEmpty() && progress) {
      progress = false;
      List<ObjectNode> still = new ArrayList<>();
      for (ObjectNode row : remaining) {
        JsonNode ref = row.get("supports_ref");
        String id = row.get("id").asText();
        String target = ref == null || ref.isNull() ? null : ref.asText();
        if (target == null || target.equals(id) || !byId.containsKey(target) || emitted.contains(target)) {
          ordered.add(row);
          emitted.add(id);
          progress = true;
        } else {
          still.add(row);
        }
      }
      remaining = still;
    }
    for (ObjectNode row : remaining) {
      rejections.add(
          new BackfillRejection(
              KeAuthoringTable.Block.wireValue(),
              AuthoringSnapshotTables.rowKey(KeAuthoringTable.Block, row),
              Reason.SELF_REFERENCE_CYCLE,
              "supports_ref is part of a reference cycle"));
    }
    return ordered;
  }

  // ===================================================================================================================
  // baseline publication
  // ===================================================================================================================

  private void publishBaseline(Run run) {
    int kindIndex = 0;
    UUID after = null;
    if (BackfillCheckpointStore.PUBLICATION_PHASE.equals(run.lastTable)) {
      JsonNode position = KeCanonicalJson.parseStrict(run.lastKey);
      JsonNode kind = position.get("kind");
      kindIndex = kind == null || kind.isNull() ? KINDS.size() : KINDS.indexOf(KeArtifactKind.fromWire(kind.textValue()));
      JsonNode afterNode = position.get("after");
      after = afterNode == null || afterNode.isNull() ? null : UUID.fromString(afterNode.textValue());
    }
    BaselineContext ctx = new BaselineContext(run.watermark, run.startedAt, "ke-backfill-w" + run.watermark);
    while (kindIndex < KINDS.size()) {
      int startKind = kindIndex;
      UUID startAfter = after;
      int[] nextKind = {kindIndex};
      UUID[] nextAfter = {after};
      long[] counts = new long[3];
      Object[] key = new Object[1];
      commitUnit(
          run,
          "publication",
          KINDS.get(startKind).wireValue() + " after " + startAfter,
          status -> {
            List<BackfillRejection> rejections = new ArrayList<>();
            int collected = 0;
            int k = startKind;
            UUID a = startAfter;
            while (collected < options.publicationBatch() && k < KINDS.size()) {
              KeArtifactKind kind = KINDS.get(k);
              int want = options.publicationBatch() - collected;
              List<UUID> ids = publication.artifactIds(kind, a, want);
              for (UUID id : ids) {
                publishOne(kind, id, ctx, status, rejections, counts);
                a = id;
              }
              collected += ids.size();
              if (ids.size() < want) {
                k++;
                a = null;
              }
            }
            if (!rejections.isEmpty()) {
              throw new BackfillRejectedException(rejections);
            }
            ObjectNode position = NODES.objectNode();
            if (k < KINDS.size()) {
              position.put("kind", KINDS.get(k).wireValue());
            } else {
              position.putNull("kind");
            }
            if (a == null) {
              position.putNull("after");
            } else {
              position.put("after", a.toString());
            }
            String newKey = KeCanonicalJson.canonicalize(position);
            checkpoints.advance(run.runKey, BackfillCheckpointStore.PUBLICATION_PHASE, newKey, collected, now());
            nextKind[0] = k;
            nextAfter[0] = a;
            key[0] = newKey;
          },
          null,
          null);
      run.contentVersionsMinted += counts[0];
      run.mapRowsRecorded += counts[1];
      run.lastTable = BackfillCheckpointStore.PUBLICATION_PHASE;
      run.lastKey = (String) key[0];
      kindIndex = nextKind[0];
      after = nextAfter[0];
    }
  }

  private void publishOne(
      KeArtifactKind kind, UUID id, BaselineContext ctx, TransactionStatus status, List<BackfillRejection> rejections, long[] counts) {
    String unit = "publication:" + kind.wireValue();
    Object savepoint = status.createSavepoint();
    try {
      BaselinePublicationService.Outcome outcome = publication.publish(kind, id, ctx);
      if (outcome.contentVersionInserted()) {
        counts[0]++;
      }
      if (outcome.mapRowInserted()) {
        counts[1]++;
      }
    } catch (BaselinePublicationException e) {
      status.rollbackToSavepoint(savepoint);
      Reason reason =
          switch (e.reason()) {
            case UNPUBLISHABLE_ARTIFACT -> Reason.UNPUBLISHABLE_ARTIFACT;
            case CONFLICTING_CONTENT_VERSION -> Reason.CONFLICTING_CONTENT_VERSION;
            case CONFLICTING_MAP_ROW -> Reason.CONFLICTING_MAP_ROW;
          };
      rejections.add(new BackfillRejection(unit, id.toString(), reason, e.getMessage()));
    } catch (DataAccessException e) {
      status.rollbackToSavepoint(savepoint);
      rejections.add(new BackfillRejection(unit, id.toString(), Reason.CONSTRAINT_VIOLATION, describe(e)));
    } finally {
      status.releaseSavepoint(savepoint);
    }
  }

  // ===================================================================================================================
  // units
  // ===================================================================================================================

  private interface UnitBody {
    void run(TransactionStatus status);
  }

  private void commitUnit(Run run, String phase, String detail, Runnable body) {
    commitUnit(run, phase, detail, status -> body.run(), null, null);
  }

  /**
   * Runs one unit in ONE transaction: locks the checkpoint, proves no other run advanced it since this run read it,
   * runs the body (which advances the checkpoint), calls the hook, commits. Any exception rolls the whole unit back.
   * {@code newTable} / {@code newKey}, when given, become the run's expected checkpoint position after the commit.
   */
  private void commitUnit(Run run, String phase, String detail, UnitBody body, String newTable, String newKey) {
    CommitUnit unit = new CommitUnit(run.units + 1, phase, detail);
    tx.executeWithoutResult(
        status -> {
          Checkpoint locked =
              checkpoints.lock(run.runKey).orElseThrow(() -> new IllegalStateException("backfill checkpoint vanished"));
          if (locked.completed()
              || !Objects.equals(locked.lastTable(), run.lastTable)
              || !Objects.equals(locked.lastKey(), run.lastKey)) {
            throw new IllegalStateException("backfill run key " + run.runKey + " was advanced by another run");
          }
          body.run(status);
          hook.beforeCommit(unit);
        });
    run.units++;
    if (newTable != null) {
      run.lastTable = newTable;
      run.lastKey = newKey;
    }
  }

  private Instant now() {
    return clock.instant().truncatedTo(ChronoUnit.MICROS);
  }

  /** A bounded, value-free description of a database refusal: SQLSTATE, constraint and the primary message. */
  static String describe(DataAccessException e) {
    Throwable cause = e;
    while (cause != null) {
      if (cause instanceof PSQLException psql) {
        ServerErrorMessage server = psql.getServerErrorMessage();
        if (server != null) {
          return server.getSQLState()
              + (server.getConstraint() == null ? "" : " " + server.getConstraint())
              + ": "
              + server.getMessage();
        }
        return psql.getSQLState() + ": database refused the row";
      }
      if (cause instanceof SQLException sql) {
        return sql.getSQLState() + ": database refused the row";
      }
      cause = cause.getCause();
    }
    return "database refused the row";
  }

  // ===================================================================================================================
  // state
  // ===================================================================================================================

  private static final class Run {
    final String runKey;
    long watermark;
    Instant startedAt;
    String lastTable;
    String lastKey;
    int units;
    long rowsInserted;
    long rowsVerified;
    long roleGrantsInserted;
    long contentVersionsMinted;
    long mapRowsRecorded;

    Run(String runKey) {
      this.runKey = runKey;
    }

    BackfillResult result(long w, Outcome outcome) {
      return new BackfillResult(
          runKey, w, outcome, rowsInserted, rowsVerified, roleGrantsInserted, contentVersionsMinted, mapRowsRecorded, units);
    }
  }

  /**
   * The import resume position, stored as canonical JSON in {@code backfill_checkpoint.last_key}:
   * {@code {"cursor": <source cursor or null>, "lastRowKey": <canonical key or null>, "table": <table>, "tableRows": n}}.
   */
  static final class ImportState {
    KeAuthoringTable table;
    long tableRows;
    String lastRowKey;
    String cursor;

    static ImportState initial() {
      return new ImportState();
    }

    void enter(KeAuthoringTable next) {
      table = next;
      tableRows = 0;
      lastRowKey = null;
    }

    ObjectNode lastRowKeyObject() {
      return (ObjectNode) KeCanonicalJson.parseStrict(lastRowKey);
    }

    ImportState copy() {
      ImportState c = new ImportState();
      c.table = table;
      c.tableRows = tableRows;
      c.lastRowKey = lastRowKey;
      c.cursor = cursor;
      return c;
    }

    String toJson() {
      ObjectNode node = NODES.objectNode();
      if (cursor == null) {
        node.putNull("cursor");
      } else {
        node.put("cursor", cursor);
      }
      if (lastRowKey == null) {
        node.putNull("lastRowKey");
      } else {
        node.put("lastRowKey", lastRowKey);
      }
      node.put("table", table.wireValue());
      node.put("tableRows", tableRows);
      return KeCanonicalJson.canonicalize(node);
    }

    static ImportState parse(String json) {
      JsonNode node = KeCanonicalJson.parseStrict(json);
      ImportState s = new ImportState();
      s.table = KeAuthoringTable.fromWire(node.get("table").textValue());
      s.tableRows = node.get("tableRows").asLong();
      s.lastRowKey = node.get("lastRowKey").isNull() ? null : node.get("lastRowKey").textValue();
      s.cursor = node.get("cursor").isNull() ? null : node.get("cursor").textValue();
      return s;
    }
  }
}
