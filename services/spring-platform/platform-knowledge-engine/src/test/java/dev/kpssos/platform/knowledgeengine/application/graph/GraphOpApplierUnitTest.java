package dev.kpssos.platform.knowledgeengine.application.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.api.Test;

/**
 * Pure, one case per graph op: each applier's input decoding over the REAL Core facts of the corpus (the exact values
 * the apply will write), its prior-state / generated-value reads, and its fail-closed refusal of a fact whose required
 * input is missing. The database writes of every op are proven by {@link GraphApplyCorpusIT}.
 */
class GraphOpApplierUnitTest {

  private static final W5g1Corpus CORPUS = W5g1Corpus.load();

  /** Each op's decoder, plus one input field it cannot do without. */
  private record Case(KeAuthoringOp op, Function<ApplyContext, Object> decode, String requiredInput) {}

  private static final List<Case> CASES =
      List.of(
          new Case(KeAuthoringOp.ConceptCreate, ConceptAppliers.Create::decode, "canonicalName"),
          new Case(KeAuthoringOp.ConceptAddAlias, ConceptAppliers.AddAlias::decode, "alias"),
          new Case(KeAuthoringOp.ConceptRename, ConceptAppliers.Rename::decode, "newCanonicalName"),
          new Case(KeAuthoringOp.ConceptMerge, ConceptAppliers.Merge::decode, "winningConceptId"),
          new Case(KeAuthoringOp.ConceptSplit, ConceptAppliers.Split::decode, "reason"),
          new Case(KeAuthoringOp.ConceptDeprecate, ConceptAppliers.Deprecate::decode, "conceptId"),
          new Case(KeAuthoringOp.ConceptRedirect, ConceptAppliers.Redirect::decode, "fromConceptId"),
          new Case(KeAuthoringOp.FactNodeCreate, FactNodeAppliers.Create::decode, "volatilityTier"),
          new Case(KeAuthoringOp.FactNodeCreateVersion, FactNodeAppliers.CreateVersion::decode, "input"),
          new Case(KeAuthoringOp.FactNodeApproveVersion, FactNodeAppliers.ApproveVersion::decode, "reviewerId"),
          new Case(KeAuthoringOp.FactNodePromoteVersion, FactNodeAppliers.PromoteVersion::decode, "candidateVersion"),
          new Case(KeAuthoringOp.BlockCreate, BlockAppliers.Create::decode, "plane"),
          new Case(KeAuthoringOp.BlockCreateVersion, BlockAppliers.CreateVersion::decode, "id"),
          new Case(KeAuthoringOp.BlockPromoteUpdateVersion, BlockAppliers.PromoteUpdateVersion::decode, "expectedCurrentPublishedVersion"),
          new Case(KeAuthoringOp.LifecycleTransition, LifecycleTransitionApplier::decode, "entityRef"),
          new Case(KeAuthoringOp.PageCompose, PageAppliers.Compose::decode, "scope"),
          new Case(KeAuthoringOp.PageAppendBlock, PageAppliers.AppendBlock::decode, "position"),
          new Case(KeAuthoringOp.EdgePropose, EdgeProposeApplier::decode, "edgeType"));

  static Stream<Arguments> cases() {
    return CASES.stream().map(c -> Arguments.of(c.op().wireValue(), c));
  }

  private static ApplyContext ctx(LegacyMutationFact fact) {
    return new ApplyContext(fact, null); // decoding never touches the database
  }

  private static List<LegacyMutationFact> factsOf(KeAuthoringOp op) {
    return CORPUS.facts().stream().filter(f -> f.op() == op).toList();
  }

  @Test
  void there_is_exactly_one_case_and_one_applier_per_graph_op() {
    assertThat(CASES.stream().map(Case::op)).containsExactlyInAnyOrderElementsOf(GraphApplyService.supportedOps());
    assertThat(GraphApplyService.supportedOps()).hasSize(18);
    assertThat(EnumSet.complementOf(EnumSet.copyOf(GraphApplyService.supportedOps())))
        .containsExactlyInAnyOrder(
            KeAuthoringOp.ReviewSubmitOutcome,
            KeAuthoringOp.ReviewAssertExit,
            KeAuthoringOp.ValidationRun,
            KeAuthoringOp.GovernanceProposeRfc,
            KeAuthoringOp.GovernanceAdvanceRfcStage,
            KeAuthoringOp.GovernanceRecordAdr,
            KeAuthoringOp.GovernanceGrantException,
            KeAuthoringOp.GovernanceGrantOverride,
            KeAuthoringOp.GovernanceTransferOwnership,
            KeAuthoringOp.GovernanceRecordAuditLog);
  }

  @ParameterizedTest(name = "{0}")
  @MethodSource("cases")
  void decodes_every_recorded_fact_of_the_op_and_refuses_a_missing_input(String name, Case c) {
    List<LegacyMutationFact> facts = factsOf(c.op());
    assertThat(facts).as("the corpus covers " + name).isNotEmpty();
    for (LegacyMutationFact fact : facts) {
      Object decoded = c.decode().apply(ctx(fact));
      assertThat(decoded).isNotNull();
      // the decoded record carries values of the fact's input (spot check: every uuid / text in it appears there)
      String input = KeCanonicalJson.canonicalize(fact.input());
      for (var component : decoded.getClass().getRecordComponents()) {
        Object value = invoke(component, decoded);
        if (value instanceof UUID || (value instanceof String s && !s.isEmpty())) {
          String generated = KeCanonicalJson.canonicalize(fact.generated());
          assertThat(input.contains(value.toString()) || generated.contains(value.toString()))
              .as(name + "." + component.getName() + " comes from the fact")
              .isTrue();
        }
      }
      ObjectNode stripped = KeCanonicalJson.parseStrict(KeCanonicalJson.canonicalize(fact.input())).deepCopy();
      stripped.remove(c.requiredInput());
      LegacyMutationFact broken = withInput(fact, stripped);
      assertThatThrownBy(() -> c.decode().apply(ctx(broken))).as(name + " without " + c.requiredInput()).isInstanceOf(InvalidLegacyFactException.class);
    }
  }

  @Test
  void only_fact_node_approval_is_reviewer_only_and_only_the_three_publishing_ops_may_publish() {
    Map<KeAuthoringOp, GraphOpApplier> appliers =
        Map.of(
            KeAuthoringOp.FactNodeApproveVersion, new FactNodeAppliers.ApproveVersion(),
            KeAuthoringOp.ConceptCreate, new ConceptAppliers.Create(),
            KeAuthoringOp.FactNodePromoteVersion, new FactNodeAppliers.PromoteVersion(),
            KeAuthoringOp.BlockPromoteUpdateVersion, new BlockAppliers.PromoteUpdateVersion(),
            KeAuthoringOp.LifecycleTransition, new LifecycleTransitionApplier(),
            KeAuthoringOp.EdgePropose, new EdgeProposeApplier());
    assertThat(appliers.get(KeAuthoringOp.FactNodeApproveVersion).allowedRoles()).containsExactly(AuthoringRole.REVIEWER);
    assertThat(appliers.get(KeAuthoringOp.ConceptCreate).allowedRoles()).containsExactlyInAnyOrder(AuthoringRole.values());
    assertThat(appliers.get(KeAuthoringOp.FactNodePromoteVersion).mayPublish()).isTrue();
    assertThat(appliers.get(KeAuthoringOp.BlockPromoteUpdateVersion).mayPublish()).isTrue();
    assertThat(appliers.get(KeAuthoringOp.LifecycleTransition).mayPublish()).isTrue();
    assertThat(appliers.get(KeAuthoringOp.EdgePropose).mayPublish()).isFalse();
    assertThat(appliers.get(KeAuthoringOp.ConceptCreate).mayPublish()).isFalse();
  }

  @Test
  void lifecycle_decoding_maps_the_entity_ref_and_refuses_a_table_without_a_status() {
    LegacyMutationFact fact = factsOf(KeAuthoringOp.LifecycleTransition).get(0);
    LifecycleTransitionApplier.Input in = LifecycleTransitionApplier.decode(ctx(fact));
    assertThat(in.kind()).isEqualTo(KeArtifactKind.Concept);
    assertThat(in.from()).isEqualTo(in.priorStatus());
    ObjectNode input = fact.input();
    input.put("entityRef", "fact_node:" + UUID.randomUUID());
    assertThatThrownBy(() -> LifecycleTransitionApplier.decode(ctx(withInput(fact, input)))).isInstanceOf(InvalidLegacyFactException.class);
    input.put("entityRef", "no-colon");
    assertThatThrownBy(() -> LifecycleTransitionApplier.decode(ctx(withInput(fact, input)))).isInstanceOf(InvalidLegacyFactException.class);
  }

  @Test
  void generated_values_are_read_by_key_and_a_missing_one_fails_closed() {
    LegacyMutationFact create = factsOf(KeAuthoringOp.ConceptCreate).get(0);
    ApplyContext ctx = ctx(create);
    ObjectNode row = ctx.onlyGeneratedRow(dev.kpssos.contracts.generated.KeAuthoringTable.Concept);
    assertThat(ApplyContext.timestamp(row, "created_at")).endsWith("Z");
    assertThat(ctx.generatedRow(dev.kpssos.contracts.generated.KeAuthoringTable.Concept, ApplyContext.key("id", ApplyContext.generatedId(row))))
        .isEqualTo(row);
    assertThatThrownBy(() -> ctx.onlyGeneratedRow(dev.kpssos.contracts.generated.KeAuthoringTable.Page)).isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(() -> ctx.prior("canonicalName")).isInstanceOf(InvalidLegacyFactException.class);

    LegacyMutationFact rename = factsOf(KeAuthoringOp.ConceptRename).get(0);
    assertThat(ctx(rename).priorText("canonicalName")).isNotBlank();
    LegacyMutationFact firstPromote = factsOf(KeAuthoringOp.FactNodePromoteVersion).get(0);
    assertThat(ctx(firstPromote).priorTextOrNull("latestPublishedVersion")).isNull();
  }

  private static Object invoke(java.lang.reflect.RecordComponent component, Object record) {
    try {
      return component.getAccessor().invoke(record);
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException(e);
    }
  }

  /** The fact with a different {@code payload.input} (re-parsed through the strict reader). */
  private static LegacyMutationFact withInput(LegacyMutationFact fact, JsonNode input) {
    String text =
        CORPUS.factTexts().stream().filter(t -> LegacyMutationFact.parse(t).eventId().equals(fact.eventId())).findFirst().orElseThrow();
    ObjectNode envelope = (ObjectNode) KeCanonicalJson.parseStrict(text);
    ((ObjectNode) envelope.get("payload")).set("input", input);
    return LegacyMutationFact.of(envelope);
  }
}
