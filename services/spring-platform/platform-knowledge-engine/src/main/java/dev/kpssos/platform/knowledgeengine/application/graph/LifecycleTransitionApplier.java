package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.domain.ContentLifecycle;
import java.util.UUID;

/**
 * {@code lifecycle.transition} ({@code DrizzleLifecycleService.transition}) — a PUBLISHING op when it moves an artifact
 * to {@code published}. The AP-26 transition table is re-checked (B {@link ContentLifecycle}); the CAS from the observed
 * status ({@code generated.prior.status} = {@code input.from}) runs on the concept / block / page row. A block moving
 * to {@code published} also takes its pointer to the most recently created version
 * ({@code BlockRepository.publishLatestVersionIfCurrent}). Fact nodes and learning objectives have no status column:
 * Core throws for them, so no fact can name one.
 */
final class LifecycleTransitionApplier implements GraphOpApplier {

  record Input(KeArtifactKind kind, UUID artifactId, String from, String to, String priorStatus) {}

  static Input decode(ApplyContext ctx) {
    String entityRef = ctx.inputText("entityRef");
    int colon = entityRef.indexOf(':');
    if (colon <= 0) {
      throw new InvalidLegacyFactException("input.entityRef is not <table>:<id>");
    }
    KeArtifactKind kind =
        switch (entityRef.substring(0, colon)) {
          case "concept" -> KeArtifactKind.Concept;
          case "block" -> KeArtifactKind.Block;
          case "page" -> KeArtifactKind.Page;
          default -> throw new InvalidLegacyFactException("lifecycle.transition names a table without a status column: " + entityRef.substring(0, colon));
        };
    return new Input(
        kind,
        ApplyContext.toUuid(entityRef.substring(colon + 1), "input.entityRef id"),
        ctx.inputText("from"),
        ctx.inputText("to"),
        ctx.priorText("status"));
  }

  @Override
  public KeAuthoringOp op() {
    return KeAuthoringOp.LifecycleTransition;
  }

  @Override
  public boolean mayPublish() {
    return true;
  }

  @Override
  public void apply(ApplyContext ctx) {
    Input in = decode(ctx);
    ApplyContext.requireRule(ContentLifecycle.isAllowedTransition(in.from(), in.to()), "AP-26: " + in.from() + "->" + in.to() + " is not an allowed transition");
    ApplyContext.requireRule(in.from().equals(in.priorStatus()), "generated.prior.status differs from input.from");
    KeAuthoringTable table =
        switch (in.kind()) {
          case Concept -> KeAuthoringTable.Concept;
          case Block -> KeAuthoringTable.Block;
          case Page -> KeAuthoringTable.Page;
          case FactNode -> throw new InvalidLegacyFactException("a fact node has no status column");
        };
    ObjectNode generated = ctx.generatedRow(table, ApplyContext.key("id", in.artifactId()));
    String updatedAt = ApplyContext.timestamp(generated, "updated_at");
    boolean applied =
        switch (in.kind()) {
          case Concept -> ctx.mirror.setConceptStatusIfCurrent(in.artifactId(), in.from(), in.to(), updatedAt);
          case Block ->
              "published".equals(in.to())
                  ? ctx.mirror.publishLatestBlockVersionIfCurrent(in.artifactId(), in.from(), updatedAt)
                  : ctx.mirror.setBlockStatusIfCurrent(in.artifactId(), in.from(), in.to(), updatedAt);
          case Page -> ctx.mirror.setPageStatusIfCurrent(in.artifactId(), in.from(), in.to(), updatedAt);
          case FactNode -> false;
        };
    ApplyContext.requirePriorState(applied, "the mirror " + table.wireValue() + " status differs from generated.prior.status");
    if ("published".equals(in.to())) {
      ctx.publishes(in.kind(), in.artifactId());
    }
  }
}
