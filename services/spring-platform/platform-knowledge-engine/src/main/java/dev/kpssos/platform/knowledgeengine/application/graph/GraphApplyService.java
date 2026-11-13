package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.ContentVersionRecord;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineModule;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineSchema;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringMirrorStore;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringSnapshotTables;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJsonException;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The Knowledge Engine GRAPH APPLY (W5-G1; WAVE5_EXECUTION_BRIEF §4 "W5-G1 / G2"; WAVE5_KE_QB_PLAN §2.3): applies ONE
 * Core legacy mutation fact of a graph op (the 18 concept / fact node / block / lifecycle / page / edge values of the
 * closed {@code KeAuthoringOp} enum that W5-D1 emits) to the Spring {@code knowledge_engine} mirror, in shadow mode —
 * with the ids, clocks and CAS-observed prior state from the fact; Spring never generates either.
 *
 * <p>One apply, inside ONE transaction on the runtime context DataSource ({@code kpss_knowledge_engine_app}):
 *
 * <ol>
 *   <li><b>authorization re-check</b>: the actor must hold, in the latest role-mirror snapshot
 *       ({@code knowledge_engine_role_grant}), the role Core authorized the op with, and that role must be one the Core
 *       action layer lets run the op — a denial is an {@link ParityIncidentKind#AUTHORIZATION_DENIED} incident;
 *   <li><b>the op's applier</b>: Core's domain checks re-evaluated over the mirror, the prior state asserted, the same
 *       writes ({@link GraphOpApplier});
 *   <li><b>shadow publication</b>: a publishing op mints the next {@code LEGACY_SHADOW} ContentVersion, its map row and
 *       its outbox event, after checking the body hash ({@link ShadowPublisher});
 *   <li><b>inline parity</b>: every effect's post-state row hash is recomputed from the mirror and compared, and no
 *       other row may have been touched ({@link EffectVerifier}).
 * </ol>
 *
 * Any failure rolls the WHOLE apply back and returns a typed {@link GraphApplyOutcome.Incident} — never an exception
 * swallow, never a partial write. Ordering, receipts, idempotency across redelivery and incident persistence are the
 * shadow consumer's (W5-H); the apply joins a transaction the caller already holds on the same DataSource as a nested
 * one (a savepoint), so an incident rolls back only the apply and leaves the caller free to record it.
 */
public final class GraphApplyService {

  private static final Map<KeAuthoringOp, GraphOpApplier> APPLIERS = new EnumMap<>(KeAuthoringOp.class);

  static {
    for (GraphOpApplier applier :
        List.of(
            new ConceptAppliers.Create(),
            new ConceptAppliers.AddAlias(),
            new ConceptAppliers.Rename(),
            new ConceptAppliers.Merge(),
            new ConceptAppliers.Split(),
            new ConceptAppliers.Deprecate(),
            new ConceptAppliers.Redirect(),
            new FactNodeAppliers.Create(),
            new FactNodeAppliers.CreateVersion(),
            new FactNodeAppliers.ApproveVersion(),
            new FactNodeAppliers.PromoteVersion(),
            new BlockAppliers.Create(),
            new BlockAppliers.CreateVersion(),
            new BlockAppliers.PromoteUpdateVersion(),
            new LifecycleTransitionApplier(),
            new PageAppliers.Compose(),
            new PageAppliers.AppendBlock(),
            new EdgeProposeApplier())) {
      if (APPLIERS.put(applier.op(), applier) != null) {
        throw new IllegalStateException("two appliers for " + applier.op().wireValue());
      }
    }
  }

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;
  private final AuthoringMirrorStore rows;
  private final RoleGrantCheck roles;
  private final ShadowPublisher publisher;
  /** The appliers THIS instance dispatches to: the 18 graph appliers, plus any {@link KeOpApplier} extensions. */
  private final Map<KeAuthoringOp, GraphOpApplier> appliers;
  private final Map<KeAuthoringOp, List<KeApplyGuard>> guards;

  /**
   * The graph-op apply (W5-G1): only the 18 graph ops; a fact of any other op is refused with
   * {@link IllegalArgumentException}.
   *
   * @param runtime the Knowledge Engine runtime DataSource (context {@value KnowledgeEngineModule#CONTEXT_NAME}, the
   *     canonical schema)
   * @param outbox this context's own outbox store over the same DataSource
   */
  public GraphApplyService(ContextBoundDataSource runtime, OutboxStore outbox) {
    this(runtime, outbox, List.of(), List.of());
  }

  /**
   * The SHARED dispatcher (W5-G2): the 18 graph appliers plus the given {@link KeOpApplier} extensions (the review,
   * validation and governance ops) and {@link KeApplyGuard}s, all under the same transaction, authorization re-check,
   * shadow publisher and effect verifier. An extension may not take over a graph op, and no op may have two appliers.
   */
  public GraphApplyService(
      ContextBoundDataSource runtime, OutboxStore outbox, Collection<? extends KeOpApplier> extensions, Collection<? extends KeApplyGuard> guards) {
    Objects.requireNonNull(runtime, "runtime");
    Map<KeAuthoringOp, GraphOpApplier> all = new EnumMap<>(APPLIERS);
    for (KeOpApplier extension : Objects.requireNonNull(extensions, "extensions")) {
      if (all.put(extension.op(), new ExtensionApplier(extension)) != null) {
        throw new IllegalStateException("two appliers for " + extension.op().wireValue());
      }
    }
    this.appliers = Collections.unmodifiableMap(all);
    Map<KeAuthoringOp, List<KeApplyGuard>> byOp = new EnumMap<>(KeAuthoringOp.class);
    for (KeApplyGuard guard : Objects.requireNonNull(guards, "guards")) {
      if (!all.containsKey(guard.op())) {
        throw new IllegalStateException("a guard for " + guard.op().wireValue() + ", which has no applier");
      }
      byOp.computeIfAbsent(guard.op(), op -> new ArrayList<>()).add(guard);
    }
    this.guards = Collections.unmodifiableMap(byOp);
    if (!KnowledgeEngineModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the graph apply runs only on the " + KnowledgeEngineModule.CONTEXT_NAME + " DataSource");
    }
    KnowledgeEngineSchema.requireCanonical(runtime.schema());
    this.jdbc = runtime.jdbc();
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(runtime.dataSource()));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_DEFAULT);
    this.rows = new AuthoringMirrorStore(jdbc);
    this.roles = new RoleGrantCheck(jdbc);
    this.publisher = new ShadowPublisher(jdbc, Objects.requireNonNull(outbox, "outbox"));
  }

  /** The graph ops this service applies (the other ten {@code KeAuthoringOp} values are W5-G2's). */
  public static Set<KeAuthoringOp> supportedOps() {
    return Collections.unmodifiableSet(APPLIERS.keySet());
  }

  public static boolean supports(KeAuthoringOp op) {
    return APPLIERS.containsKey(op);
  }

  /** The ops THIS instance applies (the graph ops, plus its extensions). */
  public Set<KeAuthoringOp> handledOps() {
    return Collections.unmodifiableSet(EnumSet.copyOf(appliers.keySet()));
  }

  /**
   * Applies one fact.
   *
   * <p>No {@link RuntimeException} escapes (brief §7 W4-3, closed in W5-G2): anything the typed catches do not cover —
   * a defect, a driver or transaction failure — rolls the apply back and becomes an
   * {@link ParityIncidentKind#UNEXPECTED_FAILURE} incident, so the shadow consumer always gets an outcome to record.
   * ({@link Error}s still propagate.)
   *
   * @throws IllegalArgumentException when this instance has no applier for the fact's op ({@link #handledOps()}) — a
   *     wiring error, raised before anything runs
   */
  public GraphApplyOutcome apply(LegacyMutationFact fact) {
    Objects.requireNonNull(fact, "fact");
    GraphOpApplier applier = appliers.get(fact.op());
    if (applier == null) {
      throw new IllegalArgumentException(fact.op().wireValue() + " is not a graph op (W5-G2 applies it)");
    }
    try {
      return tx.execute(
          status -> {
            try {
              ApplyContext ctx = new ApplyContext(fact, jdbc);
              authorize(fact, applier);
              applier.apply(ctx);
              for (KeApplyGuard guard : guards.getOrDefault(fact.op(), List.of())) {
                guard.check(ctx);
              }
              List<ContentVersionRecord> minted = publisher.settle(ctx, applier);
              int verified = verify(ctx);
              return new GraphApplyOutcome.Applied(
                  fact.sequence(), fact.eventId(), fact.op(), verified, minted, "unresolved".equals(fact.actorSource()));
            } catch (ApplyRejected rejected) {
              status.setRollbackOnly();
              return incident(fact, rejected.kind, rejected.getMessage(), rejected.rows);
            } catch (InvalidLegacyFactException | KeCanonicalJsonException invalid) {
              status.setRollbackOnly();
              return incident(fact, ParityIncidentKind.INVALID_FACT, invalid.getMessage(), List.of());
            } catch (DataAccessException refused) {
              status.setRollbackOnly();
              return incident(fact, ParityIncidentKind.APPLY_REJECTED, "the mirror refused a write (SQLSTATE " + sqlState(refused) + ")", List.of());
            } catch (RuntimeException unexpected) {
              status.setRollbackOnly();
              return unexpected(fact, unexpected);
            }
          });
    } catch (RuntimeException unexpected) {
      // the transaction itself failed (begin / savepoint / commit / rollback): nothing of the apply is kept
      return unexpected(fact, unexpected);
    }
  }

  private static GraphApplyOutcome unexpected(LegacyMutationFact fact, RuntimeException e) {
    return incident(fact, ParityIncidentKind.UNEXPECTED_FAILURE, "the apply failed unexpectedly (" + e.getClass().getName() + ")", List.of());
  }

  private void authorize(LegacyMutationFact fact, GraphOpApplier applier) {
    if (!applier.roleGated()) {
      return; // brief §7 W3-4: Core runs this op without a KE-role gate; an unresolved actor is applied and reported
    }
    AuthoringRole role = fact.actorRole();
    if (!applier.allowedRoles().contains(role)) {
      throw new ApplyRejected(ParityIncidentKind.AUTHORIZATION_DENIED, "role " + role.wire() + " may not run " + fact.op().wireValue());
    }
    if (!roles.grantedRoles(fact.actorUserId()).contains(role)) {
      String source = fact.actorSource();
      throw new ApplyRejected(
          ParityIncidentKind.AUTHORIZATION_DENIED,
          "the role mirror grants the actor no " + role.wire() + " role" + ("unresolved".equals(source) ? " (Core recorded an unresolved actor)" : ""));
    }
  }

  /** Recomputes the post-state hash of every effect / touched row and compares (throws on any difference). */
  private int verify(ApplyContext ctx) {
    Map<String, ObjectNode> keys = new HashMap<>();
    Map<String, KeAuthoringTable> tables = new HashMap<>();
    Set<String> touched = new LinkedHashSet<>();
    for (ApplyContext.Touched t : ctx.touched()) {
      keys.put(t.rowId(), t.key());
      tables.put(t.rowId(), t.table());
      touched.add(t.rowId());
    }
    for (LegacyMutationFact.Effect effect : ctx.fact.effects()) {
      if (!keys.containsKey(effect.rowId())) {
        JsonNode key = KeCanonicalJson.parseStrict(effect.key());
        if (!key.isObject()) {
          throw new InvalidLegacyFactException("an effect key is not a JSON object");
        }
        keys.put(effect.rowId(), (ObjectNode) key);
        tables.put(effect.rowId(), effect.table());
      }
    }
    Map<String, String> actual = new HashMap<>();
    for (Map.Entry<String, ObjectNode> entry : keys.entrySet()) {
      KeAuthoringTable table = tables.get(entry.getKey());
      if (!AuthoringSnapshotTables.isMirrorTable(table)) {
        throw new InvalidLegacyFactException("an effect names the role mirror pseudo-table");
      }
      actual.put(entry.getKey(), rows.readByKey(table, entry.getValue()).map(AuthoringSnapshotTables::rowHash).orElse(null));
    }
    List<String> differing = EffectVerifier.mismatches(ctx.fact.effects(), actual, touched);
    if (!differing.isEmpty()) {
      throw new ApplyRejected(
          ParityIncidentKind.EFFECT_MISMATCH, differing.size() + " row(s) differ from the fact's effects (post-state hash or touched set)", differing);
    }
    return ctx.fact.effects().size();
  }

  private static GraphApplyOutcome incident(LegacyMutationFact fact, ParityIncidentKind kind, String detail, List<String> rows) {
    return new GraphApplyOutcome.Incident(
        new ParityIncident(kind, fact.op(), fact.sequence(), fact.eventId(), detail == null ? kind.name() : detail, rows));
  }

  /** A {@link KeOpApplier} extension seen as an applier of this dispatcher (never publishing). */
  private record ExtensionApplier(KeOpApplier extension) implements GraphOpApplier {
    @Override
    public KeAuthoringOp op() {
      return extension.op();
    }

    @Override
    public Set<AuthoringRole> allowedRoles() {
      return extension.allowedRoles();
    }

    @Override
    public boolean roleGated() {
      return extension.roleGated();
    }

    @Override
    public void apply(ApplyContext ctx) {
      extension.apply(ctx);
    }
  }

  private static String sqlState(DataAccessException e) {
    Throwable cause = e.getMostSpecificCause();
    return cause instanceof SQLException sql && sql.getSQLState() != null ? sql.getSQLState() : "unknown";
  }
}
