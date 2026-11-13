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
import java.util.Collections;
import java.util.EnumMap;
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

  /**
   * @param runtime the Knowledge Engine runtime DataSource (context {@value KnowledgeEngineModule#CONTEXT_NAME}, the
   *     canonical schema)
   * @param outbox this context's own outbox store over the same DataSource
   */
  public GraphApplyService(ContextBoundDataSource runtime, OutboxStore outbox) {
    Objects.requireNonNull(runtime, "runtime");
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

  /**
   * Applies one fact.
   *
   * @throws IllegalArgumentException when the fact is not a graph op ({@link #supports})
   */
  public GraphApplyOutcome apply(LegacyMutationFact fact) {
    Objects.requireNonNull(fact, "fact");
    GraphOpApplier applier = APPLIERS.get(fact.op());
    if (applier == null) {
      throw new IllegalArgumentException(fact.op().wireValue() + " is not a graph op (W5-G2 applies it)");
    }
    return tx.execute(
        status -> {
          try {
            ApplyContext ctx = new ApplyContext(fact, jdbc);
            authorize(fact, applier);
            applier.apply(ctx);
            List<ContentVersionRecord> minted = publisher.settle(ctx, applier);
            int verified = verify(ctx);
            return new GraphApplyOutcome.Applied(fact.sequence(), fact.eventId(), fact.op(), verified, minted);
          } catch (ApplyRejected rejected) {
            status.setRollbackOnly();
            return incident(fact, rejected.kind, rejected.getMessage(), rejected.rows);
          } catch (InvalidLegacyFactException | KeCanonicalJsonException invalid) {
            status.setRollbackOnly();
            return incident(fact, ParityIncidentKind.INVALID_FACT, invalid.getMessage(), List.of());
          } catch (DataAccessException refused) {
            status.setRollbackOnly();
            return incident(fact, ParityIncidentKind.APPLY_REJECTED, "the mirror refused a write (SQLSTATE " + sqlState(refused) + ")", List.of());
          }
        });
  }

  private void authorize(LegacyMutationFact fact, GraphOpApplier applier) {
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

  private static String sqlState(DataAccessException e) {
    Throwable cause = e.getMostSpecificCause();
    return cause instanceof SQLException sql && sql.getSQLState() != null ? sql.getSQLState() : "unknown";
  }
}
