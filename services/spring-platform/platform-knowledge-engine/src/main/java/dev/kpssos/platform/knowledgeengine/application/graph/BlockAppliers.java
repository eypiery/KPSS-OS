package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The three BLOCK op appliers (Core {@code DrizzleBlockService}, {@code src/services/knowledge-engine/drizzle/block.service.ts}),
 * one class per op. Block publish through {@code approved→published} is {@link LifecycleTransitionApplier}'s.
 */
final class BlockAppliers {

  private BlockAppliers() {}

  /** Block Types §5.13 SUP-02: a {@code supports_ref} target must exist and be approved or published. */
  static final Set<String> SUPPORTS_REF_VALID_STATUSES = Set.of("approved", "published");

  /** {@code block.create}: SUP-02 re-checked over the mirror; one {@code block} row with no published pointer. */
  static final class Create implements GraphOpApplier {

    record Input(String type, String plane, String subject, String status, String scope, UUID supportsRef, UUID unitOwnerId, UUID domainOwnerId) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputText("type"),
          ctx.inputText("plane"),
          ctx.inputText("subject"),
          ctx.inputText("status"),
          ctx.inputText("scope"),
          ctx.inputUuidOrNull("supportsRef"),
          ctx.inputUuid("unitOwnerId"),
          ctx.inputUuid("domainOwnerId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.BlockCreate;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      if (in.supportsRef() != null) {
        Optional<GraphMirror.BlockState> target = ctx.mirror.block(in.supportsRef());
        ApplyContext.requireRule(
            target.isPresent() && SUPPORTS_REF_VALID_STATUSES.contains(target.get().status()), "SUP-02: the supports_ref target is not approved/published in the mirror");
      }
      ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.Block);
      ctx.mirror.insertBlock(
          ApplyContext.generatedId(generated),
          in.unitOwnerId(),
          in.domainOwnerId(),
          ApplyContext.timestamp(generated, "created_at"),
          ApplyContext.timestamp(generated, "updated_at"),
          in.type(),
          in.plane(),
          in.subject(),
          in.status(),
          in.scope(),
          in.supportsRef());
    }
  }

  /**
   * {@code block.create_version}: one immutable {@code block_version} row carrying the FULL body from the fact (brief
   * §7 W2-3) and its author ({@code createdBy}).
   */
  static final class CreateVersion implements GraphOpApplier {

    record Input(UUID blockId, String version, JsonNode body, UUID createdBy) {}

    static Input decode(ApplyContext ctx) {
      ObjectNode version = ctx.inputObject("input");
      JsonNode body = version.get("body");
      if (body == null) {
        throw new InvalidLegacyFactException("input.input.body is missing");
      }
      // Core: `{ ...input, blockId: id }` — the outer `id` wins over any `input.blockId`
      return new Input(
          ctx.inputUuid("id"),
          ApplyContext.text(version, "version", "input.input"),
          body.deepCopy(),
          ApplyContext.uuid(version, "createdBy", "input.input"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.BlockCreateVersion;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ObjectNode generated = ctx.generatedRow(KeAuthoringTable.BlockVersion, ApplyContext.key("block_id", in.blockId(), "version", in.version()));
      ctx.mirror.insertBlockVersion(in.blockId(), in.version(), in.body(), ApplyContext.timestamp(generated, "created_at"), in.createdBy());
    }
  }

  /**
   * {@code block.promote_update_version} (P2-O) — a PUBLISHING op. The exit gate's fresh {@code validation_result} rows
   * are effects whatever the outcome and are stored verbatim as evidence (the validation engine is not ported in Wave 5,
   * brief risk 9). SUCCESS is read from {@code publication} (brief §7 W2-4: a rejected promotion still emits a fact
   * under this op name, with only its validation effects): on success the block must still be {@code published} at the
   * observed pointer ({@code generated.prior.latestPublishedVersion}), the candidate must exist, and the CAS moves the
   * pointer. D5: no page version follows.
   */
  static final class PromoteUpdateVersion implements GraphOpApplier {

    record Input(UUID blockId, String candidateVersion, String expectedCurrentPublishedVersion, String priorPointer) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputUuid("blockId"),
          ctx.inputText("candidateVersion"),
          ctx.inputText("expectedCurrentPublishedVersion"),
          ctx.priorTextOrNull("latestPublishedVersion"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.BlockPromoteUpdateVersion;
    }

    @Override
    public boolean mayPublish() {
      return true;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ValidationEvidence.store(ctx);
      if (ctx.fact.publication() == null) {
        return; // a rejected promotion: only the validation evidence was written
      }
      Optional<GraphMirror.BlockState> block = ctx.mirror.block(in.blockId());
      ApplyContext.requireRule(block.isPresent(), "the block is not in the mirror");
      ApplyContext.requirePriorState(
          "published".equals(block.get().status()) && in.expectedCurrentPublishedVersion().equals(block.get().pointer())
              && in.expectedCurrentPublishedVersion().equals(in.priorPointer()),
          "the mirror block is not published at generated.prior.latestPublishedVersion");
      ApplyContext.requireRule(ctx.mirror.blockVersionExists(in.blockId(), in.candidateVersion()), "the candidate version is not in the mirror");
      ObjectNode generated = ctx.generatedRow(KeAuthoringTable.Block, ApplyContext.key("id", in.blockId()));
      ApplyContext.requirePriorState(
          ctx.mirror.promoteBlockIfCurrent(in.blockId(), in.candidateVersion(), in.expectedCurrentPublishedVersion(), ApplyContext.timestamp(generated, "updated_at")),
          "the pointer CAS lost");
      ctx.publishes(KeArtifactKind.Block, in.blockId());
    }
  }

  /** Stores the op's {@code validation_result} rows verbatim (every column is carried by the fact). */
  static final class ValidationEvidence {

    private ValidationEvidence() {}

    static void store(ApplyContext ctx) {
      for (ObjectNode row : ctx.fact.validationResults()) {
        Long seq = LegacyMutationFact.integral(row.get("seq"));
        if (seq == null) {
          throw new InvalidLegacyFactException("validationResults[].seq must be an integer");
        }
        JsonNode violated = row.get("violatedCodes");
        JsonNode loci = row.get("loci");
        if (violated == null || !violated.isArray() || loci == null || !loci.isArray()) {
          throw new InvalidLegacyFactException("validationResults[].violatedCodes / loci must be arrays");
        }
        ctx.mirror.insertValidationResult(
            ApplyContext.uuid(row, "id", "validationResults[]"),
            seq,
            ApplyContext.text(row, "entityRef", "validationResults[]"),
            ApplyContext.textOrNull(row, "version", "validationResults[]"),
            ApplyContext.text(row, "overall", "validationResults[]"),
            violated,
            loci,
            ApplyContext.text(row, "registryVersion", "validationResults[]"));
      }
    }
  }
}
