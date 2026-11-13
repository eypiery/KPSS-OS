package dev.kpssos.platform.knowledgeengine.application.graph;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants;
import dev.kpssos.platform.knowledgeengine.domain.ConceptLifecycleInvariants.RedirectProposal;
import dev.kpssos.platform.knowledgeengine.domain.ContentLifecycle;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * The seven CONCEPT op appliers (Core {@code DrizzleConceptService} / {@code DrizzleConceptLifecycleService},
 * {@code src/services/knowledge-engine/drizzle/concept.service.ts}), one class per op.
 */
final class ConceptAppliers {

  private ConceptAppliers() {}

  /**
   * The append-only {@code concept_lifecycle_event} row every concept lifecycle op writes
   * ({@code ConceptRepository.appendLifecycleEvent}): the Core-generated id and {@code created_at} come from the fact's
   * only generated event row; {@code actor} is the op's actor ({@code fact.actor.userId}, the user Core attributed the
   * op to — the Server Action passes the same identity as the service's {@code actor} argument).
   */
  static void appendEvent(ApplyContext ctx, UUID conceptId, String op, ObjectNode payload, String reason) {
    ObjectNode event = ctx.onlyGeneratedRow(KeAuthoringTable.ConceptLifecycleEvent);
    ctx.mirror.insertLifecycleEvent(
        ApplyContext.generatedId(event), conceptId, op, payload, ctx.fact.actorUserId(), reason, ApplyContext.timestamp(event, "created_at"));
  }

  private static GraphMirror.ConceptState requireConcept(ApplyContext ctx, UUID id, String which) {
    return ctx.mirror
        .concept(id)
        .orElseThrow(() -> new ApplyRejected(ParityIncidentKind.DOMAIN_RULE_DIVERGENCE, "the " + which + " concept is not in the mirror"));
  }

  /** {@code concept.create}: one {@code concept} row — the input, the Core-generated id and clocks, status {@code draft}. */
  static final class Create implements GraphOpApplier {

    record Input(String canonicalName, String shortDefinition, String subject, UUID unitOwnerId, UUID domainOwnerId) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputText("canonicalName"),
          ctx.inputText("shortDefinition"),
          ctx.inputText("subject"),
          ctx.inputUuid("unitOwnerId"),
          ctx.inputUuid("domainOwnerId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptCreate;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ObjectNode generated = ctx.onlyGeneratedRow(KeAuthoringTable.Concept);
      ctx.mirror.insertConcept(
          ApplyContext.generatedId(generated),
          in.unitOwnerId(),
          in.domainOwnerId(),
          ApplyContext.timestamp(generated, "created_at"),
          ApplyContext.timestamp(generated, "updated_at"),
          in.canonicalName(),
          in.shortDefinition(),
          in.subject(),
          "draft");
    }
  }

  /** {@code concept.add_alias}: one {@code concept_alias} row. */
  static final class AddAlias implements GraphOpApplier {

    record Input(UUID conceptId, String alias) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("conceptId"), ctx.inputText("alias"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptAddAlias;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ctx.mirror.insertAlias(in.conceptId(), in.alias());
    }
  }

  /**
   * {@code concept.rename}: the old name becomes an alias, a CAS on the canonical name ({@code generated.prior
   * .canonicalName}) and a {@code rename} event with payload {@code {oldCanonicalName, newCanonicalName}}.
   */
  static final class Rename implements GraphOpApplier {

    record Input(UUID conceptId, String newCanonicalName, String reason, String priorCanonicalName) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("conceptId"), ctx.inputText("newCanonicalName"), ctx.inputText("reason"), ctx.priorText("canonicalName"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptRename;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      GraphMirror.ConceptState current = requireConcept(ctx, in.conceptId(), "renamed");
      ApplyContext.requirePriorState(
          current.canonicalName().equals(in.priorCanonicalName()), "the mirror canonical_name differs from generated.prior.canonicalName");
      ctx.mirror.insertAlias(in.conceptId(), in.priorCanonicalName());
      ObjectNode concept = ctx.generatedRow(KeAuthoringTable.Concept, ApplyContext.key("id", in.conceptId()));
      ApplyContext.requirePriorState(
          ctx.mirror.renameConceptIfCurrent(in.conceptId(), in.priorCanonicalName(), in.newCanonicalName(), ApplyContext.timestamp(concept, "updated_at")),
          "the canonical_name CAS lost");
      ObjectNode payload = JsonNodeFactory.instance.objectNode();
      payload.put("oldCanonicalName", in.priorCanonicalName());
      payload.put("newCanonicalName", in.newCanonicalName());
      appendEvent(ctx, in.conceptId(), "rename", payload, in.reason());
    }
  }

  /**
   * {@code concept.merge} (P2-E): the read-only checks re-evaluated over the mirror (both exist, neither terminal, no
   * direct edge between them, no conflicting redirect), the observed statuses / redirect asserted
   * ({@code generated.prior}), then — in Core's order — the loser's CAS to {@code deprecated}, the five repoints (fact
   * nodes, block concepts with the collision DELETE, glossary, learning objectives, edges with the collision DELETEs),
   * the redirect upsert and a {@code merge} event with payload {@code {winningConceptId}}.
   */
  static final class Merge implements GraphOpApplier {

    record Input(UUID losingConceptId, UUID winningConceptId, String reason, String priorLosingStatus, String priorWinningStatus, UUID priorRedirect) {}

    static Input decode(ApplyContext ctx) {
      String redirect = ctx.priorTextOrNull("redirectToConceptId");
      return new Input(
          ctx.inputUuid("losingConceptId"),
          ctx.inputUuid("winningConceptId"),
          ctx.inputText("reason"),
          ctx.priorText("losingConceptStatus"),
          ctx.priorText("winningConceptStatus"),
          redirect == null ? null : ApplyContext.toUuid(redirect, "generated.prior.redirectToConceptId"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptMerge;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      ApplyContext.requireRule(!in.losingConceptId().equals(in.winningConceptId()), "a concept cannot be merged into itself");
      GraphMirror.ConceptState loser = requireConcept(ctx, in.losingConceptId(), "losing");
      GraphMirror.ConceptState winner = requireConcept(ctx, in.winningConceptId(), "winning");
      ApplyContext.requirePriorState(loser.lifecycleStatus().equals(in.priorLosingStatus()), "the losing concept status differs from generated.prior");
      ApplyContext.requirePriorState(winner.lifecycleStatus().equals(in.priorWinningStatus()), "the winning concept status differs from generated.prior");
      ApplyContext.requireRule(!ContentLifecycle.isTerminalState(loser.lifecycleStatus()), "the losing concept is terminal");
      ApplyContext.requireRule(!ContentLifecycle.isTerminalState(winner.lifecycleStatus()), "the winning concept is terminal");
      List<String> direct = ctx.mirror.directEdgeTypes(in.losingConceptId(), in.winningConceptId());
      ApplyContext.requireRule(direct.isEmpty(), "a direct " + String.join("/", direct) + " edge joins the two concepts (graph conflict)");
      Optional<UUID> redirect = ctx.mirror.redirectTarget(in.losingConceptId());
      ApplyContext.requirePriorState(redirect.orElse(null) == null ? in.priorRedirect() == null : redirect.get().equals(in.priorRedirect()),
          "the losing concept's redirect differs from generated.prior.redirectToConceptId");
      ApplyContext.requireRule(redirect.isEmpty() || redirect.get().equals(in.winningConceptId()), "the losing concept already redirects elsewhere");

      ObjectNode concept = ctx.generatedRow(KeAuthoringTable.Concept, ApplyContext.key("id", in.losingConceptId()));
      ApplyContext.requirePriorState(
          ctx.mirror.setConceptStatusIfCurrent(in.losingConceptId(), in.priorLosingStatus(), "deprecated", ApplyContext.timestamp(concept, "updated_at")),
          "the losing concept status CAS lost");
      ctx.mirror.repointFactNodes(in.losingConceptId(), in.winningConceptId());
      ctx.mirror.repointBlockConcepts(in.losingConceptId(), in.winningConceptId());
      ctx.mirror.repointGlossary(in.losingConceptId(), in.winningConceptId());
      ctx.mirror.repointLearningObjectives(in.losingConceptId(), in.winningConceptId());
      ctx.mirror.repointEdges(in.losingConceptId(), in.winningConceptId());
      ctx.mirror.upsertRedirect(in.losingConceptId(), in.winningConceptId());
      ObjectNode payload = JsonNodeFactory.instance.objectNode();
      payload.put("winningConceptId", in.winningConceptId().toString());
      appendEvent(ctx, in.losingConceptId(), "merge", payload, in.reason());
    }
  }

  /** {@code concept.split}: only a {@code split} lifecycle event, payload {@code {}} (no reassignment, Content Spec §7.5). */
  static final class Split implements GraphOpApplier {

    record Input(UUID conceptId, String reason) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("conceptId"), ctx.inputText("reason"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptSplit;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      requireConcept(ctx, in.conceptId(), "split");
      appendEvent(ctx, in.conceptId(), "split", JsonNodeFactory.instance.objectNode(), in.reason());
    }
  }

  /**
   * {@code concept.deprecate}: a CAS from the observed status ({@code generated.prior.lifecycleStatus}) to
   * {@code deprecated} and a {@code deprecate} event with payload {@code {previousStatus}}.
   */
  static final class Deprecate implements GraphOpApplier {

    record Input(UUID conceptId, String reason, String priorStatus) {}

    static Input decode(ApplyContext ctx) {
      return new Input(ctx.inputUuid("conceptId"), ctx.inputText("reason"), ctx.priorText("lifecycleStatus"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptDeprecate;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      requireConcept(ctx, in.conceptId(), "deprecated");
      ObjectNode concept = ctx.generatedRow(KeAuthoringTable.Concept, ApplyContext.key("id", in.conceptId()));
      ApplyContext.requirePriorState(
          ctx.mirror.setConceptStatusIfCurrent(in.conceptId(), in.priorStatus(), "deprecated", ApplyContext.timestamp(concept, "updated_at")),
          "the mirror lifecycle_status differs from generated.prior.lifecycleStatus");
      ObjectNode payload = JsonNodeFactory.instance.objectNode();
      payload.put("previousStatus", in.priorStatus());
      appendEvent(ctx, in.conceptId(), "deprecate", payload, in.reason());
    }
  }

  /**
   * {@code concept.redirect}: M-09 RE-EVALUATED over the mirror's redirect chain (the B port of
   * {@code classifyRedirectProposal}, the same bounded 10-hop read as Core's {@code buildRedirectLookup}); a cycle, or
   * a target different from Core's {@code generated.finalTarget}, is a domain divergence. Then the redirect upsert and a
   * {@code redirect} event with payload {@code {toConceptId: <final target>, requestedTarget}}.
   */
  static final class Redirect implements GraphOpApplier {

    private static final int MAX_HOPS = 10;

    record Input(UUID fromConceptId, UUID toConceptId, String reason, UUID finalTarget) {}

    static Input decode(ApplyContext ctx) {
      return new Input(
          ctx.inputUuid("fromConceptId"),
          ctx.inputUuid("toConceptId"),
          ctx.inputText("reason"),
          ApplyContext.toUuid(ctx.generatedText("finalTarget"), "generated.finalTarget"));
    }

    @Override
    public KeAuthoringOp op() {
      return KeAuthoringOp.ConceptRedirect;
    }

    @Override
    public void apply(ApplyContext ctx) {
      Input in = decode(ctx);
      Map<String, String> chain = new HashMap<>();
      UUID current = in.toConceptId();
      for (int hop = 0; hop < MAX_HOPS; hop++) {
        Optional<UUID> next = ctx.mirror.redirectTarget(current);
        if (next.isEmpty()) {
          break;
        }
        chain.put(current.toString(), next.get().toString());
        if (chain.containsKey(next.get().toString()) && !next.get().equals(current)) {
          break;
        }
        current = next.get();
      }
      RedirectProposal proposal =
          ConceptLifecycleInvariants.classifyRedirectProposal(in.fromConceptId().toString(), in.toConceptId().toString(), chain::get);
      ApplyContext.requireRule(!(proposal instanceof RedirectProposal.Cycle), "M-09: the mirror's redirect chain makes this redirect a cycle");
      UUID target = proposal instanceof RedirectProposal.MustFlatten flatten ? UUID.fromString(flatten.flattenTo()) : in.toConceptId();
      ApplyContext.requireRule(target.equals(in.finalTarget()), "M-09: the mirror resolves a different target than Core's generated.finalTarget");

      ctx.mirror.upsertRedirect(in.fromConceptId(), target);
      ObjectNode payload = JsonNodeFactory.instance.objectNode();
      payload.put("toConceptId", target.toString());
      payload.put("requestedTarget", in.toConceptId().toString());
      appendEvent(ctx, in.fromConceptId(), "redirect", payload, in.reason());
    }
  }
}
