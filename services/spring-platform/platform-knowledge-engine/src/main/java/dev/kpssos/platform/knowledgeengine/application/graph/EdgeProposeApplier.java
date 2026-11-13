package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.domain.EdgeRules;
import java.util.UUID;

/**
 * {@code edge.propose} ({@code DrizzleGraphService.proposeEdge}): for a {@code requires} edge the M-01 cycle check is
 * re-evaluated over the mirror (B {@link EdgeRules#wouldCreateRequiresCycle}); one {@code edge} row with the
 * Core-generated id. An unratified type is refused by the mirror's {@code edge_type_ratified_check} exactly like Core —
 * but Core emits no fact for it, so reaching that check here is an {@link ParityIncidentKind#APPLY_REJECTED}.
 */
final class EdgeProposeApplier implements GraphOpApplier {

  record Input(UUID fromId, UUID toId, String edgeType, String taxonomyTier) {}

  static Input decode(ApplyContext ctx) {
    return new Input(ctx.inputUuid("fromId"), ctx.inputUuid("toId"), ctx.inputText("edgeType"), ctx.inputText("taxonomyTier"));
  }

  @Override
  public KeAuthoringOp op() {
    return KeAuthoringOp.EdgePropose;
  }

  @Override
  public void apply(ApplyContext ctx) {
    Input in = decode(ctx);
    if ("requires".equals(in.edgeType())) {
      ApplyContext.requireRule(
          !EdgeRules.wouldCreateRequiresCycle(in.fromId().toString(), in.toId().toString(), ctx.mirror::outgoingRequires),
          "M-01: the requires edge closes a cycle in the mirror");
    }
    ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.Edge);
    ctx.mirror.insertEdge(ApplyContext.generatedId(generated), in.fromId(), in.toId(), in.edgeType(), in.taxonomyTier());
  }
}
