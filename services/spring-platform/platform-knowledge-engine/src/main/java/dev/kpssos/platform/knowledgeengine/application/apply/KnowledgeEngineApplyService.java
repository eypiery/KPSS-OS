package dev.kpssos.platform.knowledgeengine.application.apply;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.application.governance.GovernanceAppliers;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.review.PromotionGateGuard;
import dev.kpssos.platform.knowledgeengine.application.review.ReviewAppliers;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * The Knowledge Engine SHADOW APPLY of ALL 28 {@code KeAuthoringOp} values (W5-G1 + W5-G2; WAVE5_EXECUTION_BRIEF §4
 * "W5-G1 / G2"): the shared {@link GraphApplyService} dispatcher with the 18 graph appliers, the three review /
 * validation appliers ({@link ReviewAppliers}), the seven governance appliers ({@link GovernanceAppliers}) and the
 * exit-gate guard of {@code block.promote_update_version} ({@link PromotionGateGuard}). Every op runs through the same
 * transaction, authorization re-check over {@code knowledge_engine_role_grant}, shadow publisher and inline effect
 * verifier; every failure is a typed {@link dev.kpssos.platform.knowledgeengine.application.graph.ParityIncident} and
 * nothing — not even an unexpected {@link RuntimeException} — escapes {@link #apply} (brief §7 W4-3).
 *
 * <p>This is the entry point the W5-H shadow consumer calls for each backbone fact (H owns receipts, redelivery
 * idempotency, the sequence / gap check, {@code parity_incident} persistence and the module wiring; this slice wires
 * nothing). The registry of the mirror ({@code validation_rule}) must be backfilled: the review gates and the
 * exception / override checks read it.
 */
public final class KnowledgeEngineApplyService {

  private static final List<KeOpApplier> EXTENSIONS;

  static {
    List<KeOpApplier> all = new ArrayList<>(ReviewAppliers.all());
    all.addAll(GovernanceAppliers.all());
    EXTENSIONS = List.copyOf(all);
  }

  private final GraphApplyService dispatcher;

  /**
   * @param runtime the Knowledge Engine runtime DataSource (context {@code knowledge-engine}, the canonical schema)
   * @param outbox this context's own outbox store over the same DataSource
   */
  public KnowledgeEngineApplyService(ContextBoundDataSource runtime, OutboxStore outbox) {
    this.dispatcher = new GraphApplyService(runtime, outbox, EXTENSIONS, List.of(new PromotionGateGuard()));
  }

  /** Every op this service applies — the whole closed {@code KeAuthoringOp} enum. */
  public static Set<KeAuthoringOp> supportedOps() {
    Set<KeAuthoringOp> ops = EnumSet.copyOf(GraphApplyService.supportedOps());
    EXTENSIONS.forEach(e -> ops.add(e.op()));
    return Collections.unmodifiableSet(ops);
  }

  /** The review / validation / governance ops (W5-G2's ten). */
  public static Set<KeAuthoringOp> reviewAndGovernanceOps() {
    Set<KeAuthoringOp> ops = EnumSet.noneOf(KeAuthoringOp.class);
    EXTENSIONS.forEach(e -> ops.add(e.op()));
    return Collections.unmodifiableSet(ops);
  }

  /**
   * Applies one fact of any op: committed with every effect reproduced, or a typed incident (the apply rolled back). Joins
   * a transaction the caller holds on the same DataSource as a nested one (a savepoint).
   */
  public GraphApplyOutcome apply(LegacyMutationFact fact) {
    return dispatcher.apply(Objects.requireNonNull(fact, "fact"));
  }
}
