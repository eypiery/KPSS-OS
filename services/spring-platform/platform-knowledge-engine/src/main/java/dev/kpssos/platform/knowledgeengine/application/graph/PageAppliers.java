package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.domain.ContentLifecycle;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The two PAGE op appliers (Core {@code DrizzlePageService}, {@code src/services/knowledge-engine/drizzle/page.service.ts}),
 * one class per op. Page publish is {@link LifecycleTransitionApplier}'s.
 */
final class PageAppliers {

  private PageAppliers() {}

  /** {@code page.compose}: one {@code page} row in {@code draft}. */
  static final class Compose implements GraphOpApplier {

    record Input(String scope, UUID unitOwnerId, UUID domainOwnerId) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputText("scope"), ctx.inputUuid("unitOwnerId"), ctx.inputUuid("domainOwnerId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.PageCompose;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.Page);
      ctx.mirror.insertPage(
          ApplyContext.generatedId(generated),
          in.unitOwnerId(),
          in.domainOwnerId(),
          ApplyContext.timestamp(generated, "created_at"),
          ApplyContext.timestamp(generated, "updated_at"),
          "draft",
          in.scope());
    }
  }

  /**
   * {@code page.append_block}: Content Spec §10.3 (the block is approved or published) and M-03 (no {@code contradicts}
   * edge between the block and a block already on the page) re-checked over the mirror; one {@code page_block} row
   * pinning the block version at the position.
   */
  static final class AppendBlock implements GraphOpApplier {

    record Input(UUID pageId, UUID blockId, String blockVersion, int position, String resolutionMode) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputUuid("pageId"), ctx.inputUuid("blockId"), ctx.inputText("blockVersion"), ctx.inputInt("position"), ctx.inputText("resolutionMode"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.PageAppendBlock;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      Optional<GraphMirror.BlockState> block = ctx.mirror.block(in.blockId());
      ApplyContext.requireRule(
          block.isPresent() && ContentLifecycle.isPublishableStatus(block.get().status()), "§10.3: the block is not approved/published in the mirror");
      List<UUID> existing = ctx.mirror.pageBlockIds(in.pageId());
      if (!existing.isEmpty()) {
        Set<UUID> contradicted = new HashSet<>(ctx.mirror.neighboursByType(in.blockId(), "contradicts"));
        ApplyContext.requireRule(existing.stream().noneMatch(contradicted::contains), "M-03: the block contradicts a block already on the page");
      }
      ctx.mirror.insertPageBlock(in.pageId(), in.blockId(), in.blockVersion(), in.position(), in.resolutionMode());
    }
  }
}
