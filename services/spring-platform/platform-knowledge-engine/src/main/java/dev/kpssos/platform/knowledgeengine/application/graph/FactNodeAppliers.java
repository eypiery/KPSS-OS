package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import dev.kpssos.platform.knowledgeengine.identity.LegacyArtifactRef;
import java.util.EnumSet;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * The four FACT NODE op appliers (Core {@code DrizzleFactNodeService},
 * {@code src/services/knowledge-engine/drizzle/fact-node.service.ts}), one class per op.
 */
final class FactNodeAppliers {

  private FactNodeAppliers() {}

  static String entityRef(UUID factNodeId) {
    return LegacyArtifactRef.entityRef(KeArtifactKind.FactNode, factNodeId);
  }

  /** {@code fact_node.create}: one {@code fact_node} row, no published pointer. */
  static final class Create implements GraphOpApplier {

    record Input(UUID conceptId, String volatilityTier, UUID unitOwnerId, UUID domainOwnerId) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("conceptId"), ctx.inputText("volatilityTier"), ctx.inputUuid("unitOwnerId"), ctx.inputUuid("domainOwnerId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.FactNodeCreate;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ApplyContext.requireRule(ctx.mirror.concept(in.conceptId()).isPresent(), "the fact node's concept is not in the mirror");
      ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.FactNode);
      ctx.mirror.insertFactNode(
          ApplyContext.generatedId(generated),
          in.unitOwnerId(),
          in.domainOwnerId(),
          ApplyContext.timestamp(generated, "created_at"),
          ApplyContext.timestamp(generated, "updated_at"),
          in.conceptId(),
          in.volatilityTier());
    }
  }

  /** {@code fact_node.create_version}: one immutable CANDIDATE {@code fact_node_version} row (not a publication). */
  static final class CreateVersion implements GraphOpApplier {

    record Input(UUID factNodeId, String version, String canonicalValue) {}

    static Input decode(ApplyContext ctx) {
      ObjectNode version = ctx.inputObject("input");
      // Core: `{ ...input, factNodeId: id }` — the outer `id` wins over any `input.factNodeId`
      return new Input(ctx.inputUuid("id"), ApplyContext.text(version, "version", "input.input"), ApplyContext.text(version, "canonicalValue", "input.input"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.FactNodeCreateVersion;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ObjectNode generated =
          ctx.generatedRow(KeAuthoringTable.FactNodeVersion, ApplyContext.key("fact_node_id", in.factNodeId(), "version", in.version()));
      ctx.mirror.insertFactNodeVersion(in.factNodeId(), in.version(), in.canonicalValue(), ApplyContext.timestamp(generated, "created_at"));
    }
  }

  /**
   * {@code fact_node.approve_version} (P2-Q; {@code ReviewService.approveFactNodeVersion}): the fact node and the exact
   * candidate version must exist in the mirror; one {@code approve} {@code review_record} (no violated codes,
   * {@code rule_versions = 'n/a'}) for the reviewer. Reviewer-only ({@code requireKeRoleAmong(["reviewer"])}).
   */
  static final class ApproveVersion implements GraphOpApplier {

    static final String RULE_VERSIONS = "n/a";

    record Input(UUID factNodeId, String version, UUID reviewerId) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("factNodeId"), ctx.inputText("version"), ctx.inputUuid("reviewerId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.FactNodeApproveVersion;
    }

    @Override
    public Set<AuthoringRole> allowedRoles() {
      return EnumSet.of(AuthoringRole.REVIEWER);
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ApplyContext.requireRule(ctx.mirror.factNodePointer(in.factNodeId()).isPresent(), "the fact node is not in the mirror");
      ApplyContext.requireRule(ctx.mirror.factNodeVersionExists(in.factNodeId(), in.version()), "the candidate version is not in the mirror");
      ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.ReviewRecord);
      ctx.mirror.insertReviewRecord(
          ApplyContext.generatedId(generated),
          entityRef(in.factNodeId()),
          in.version(),
          in.reviewerId(),
          "approve",
          LegacyMutationFact.emptyArray(),
          RULE_VERSIONS,
          ApplyContext.timestamp(generated, "created_at"));
    }
  }

  /**
   * {@code fact_node.promote_version} (P2-P) — a PUBLISHING op: the pointer must still be the observed one
   * ({@code generated.prior.latestPublishedVersion}), the candidate must exist and carry a real {@code approve} record
   * in the mirror, then the CAS moves the pointer and the fact node is published (the stale-queue fan-out is not an
   * effect and is not mirrored, brief §4 "W5-D1").
   */
  static final class PromoteVersion implements GraphOpApplier {

    record Input(UUID factNodeId, String candidateVersion, String expectedCurrentPublishedVersion, String priorPointer) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputUuid("factNodeId"),
          ctx.inputText("candidateVersion"),
          ctx.inputTextOrNull("expectedCurrentPublishedVersion"),
          ctx.priorTextOrNull("latestPublishedVersion"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.FactNodePromoteVersion;
    }

    @Override
    public boolean mayPublish() {
      return true;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      Optional<Optional<String>> pointer = ctx.mirror.factNodePointer(in.factNodeId());
      ApplyContext.requireRule(pointer.isPresent(), "the fact node is not in the mirror");
      ApplyContext.requirePriorState(
          java.util.Objects.equals(pointer.get().orElse(null), in.priorPointer()), "the mirror pointer differs from generated.prior.latestPublishedVersion");
      ApplyContext.requireRule(java.util.Objects.equals(in.priorPointer(), in.expectedCurrentPublishedVersion()), "prior and expected pointers disagree");
      ApplyContext.requireRule(ctx.mirror.factNodeVersionExists(in.factNodeId(), in.candidateVersion()), "the candidate version is not in the mirror");
      ApplyContext.requireRule(
          ctx.mirror.hasApproval(entityRef(in.factNodeId()), in.candidateVersion()), "the mirror holds no approve record for the candidate version");
      ObjectNode generated = ctx.generatedRow(KeAuthoringTable.FactNode, ApplyContext.key("id", in.factNodeId()));
      ApplyContext.requirePriorState(
          ctx.mirror.promoteFactNodeIfCurrent(in.factNodeId(), in.candidateVersion(), in.priorPointer(), ApplyContext.timestamp(generated, "updated_at")),
          "the pointer CAS lost");
      ctx.publishes(KeArtifactKind.FactNode, in.factNodeId());
    }
  }
}
