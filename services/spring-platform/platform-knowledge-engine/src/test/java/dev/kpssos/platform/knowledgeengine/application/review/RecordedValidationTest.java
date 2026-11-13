package dev.kpssos.platform.knowledgeengine.application.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

/**
 * Pure — the re-evaluation of a RECORDED validation run over the rule registry ({@link RecordedValidation}) and the exit
 * gate over it ({@link ReviewGates}): every run of the REAL W5-G2 corpus is accepted under its op's phase, and every
 * row Core's engine could not have produced is a divergence (an unknown code, a contradicting {@code overall}, a code of
 * a level the phase does not — or no longer — evaluate, a missing locus); the reconstructed {@code notEvaluated} levels
 * follow the engine's L1 / L4 short-circuits.
 */
class RecordedValidationTest {

  private static final W5g2Corpus CORPUS = W5g2Corpus.load();
  private static final Map<String, ValidationRuleRegistry.Rule> REGISTRY = CORPUS.registry();
  private static final String REF = "block:00000000-0000-4000-8000-00000005b101";

  @Test
  void the_registry_is_the_seeded_core_registry() {
    assertThat(REGISTRY).hasSize(91);
    assertThat(REGISTRY.get("VAL-1001").overridable()).isFalse();
    assertThat(REGISTRY.get("VAL-2001").overridable()).isTrue();
    assertThat(REGISTRY.get("VAL-3001").sourceCode()).isEqualTo("M-03");
  }

  @Test
  void every_recorded_run_of_the_corpus_is_one_the_engine_could_produce_for_its_phase() {
    int runs = 0;
    for (LegacyMutationFact fact : CORPUS.facts()) {
      String phase =
          switch (fact.op()) {
            case ValidationRun -> fact.input().get("phase").asText();
            case ReviewAssertExit -> "review";
            case BlockPromoteUpdateVersion -> "update";
            default -> null;
          };
      if (phase == null) {
        assertThat(fact.validationResults()).as(fact.op().wireValue()).isEmpty();
        continue;
      }
      for (ObjectNode recorded : fact.validationResults()) {
        RecordedValidation.Row row = RecordedValidation.row(recorded);
        ReviewGates.RecordedValidationRun run = RecordedValidation.evaluate(row, phase, REGISTRY);
        assertThat(run.violations()).hasSize(row.violatedCodes().size());
        runs++;
      }
    }
    assertThat(runs).isEqualTo(6);
  }

  @Test
  void a_successful_promotion_run_passes_the_machine_enforceable_criteria_given_the_approval() {
    LegacyMutationFact promote =
        CORPUS.facts().stream().filter(f -> f.op() == KeAuthoringOp.BlockPromoteUpdateVersion && f.publication() != null).findFirst().orElseThrow();
    RecordedValidation.Row row = RecordedValidation.row(promote.validationResults().get(0));
    ReviewGates.RecordedValidationRun run = RecordedValidation.evaluate(row, "update", REGISTRY);
    ReviewGates.GateResult approved = ReviewGates.exitForVersion(REF, "2.0.0", Optional.of(run), List.of(new ReviewGates.ReviewVerdict("2.0.0", "approve")));
    assertThat(approved.failedCriteria()).doesNotContainAnyElementsOf(PromotionGateGuard.MACHINE_ENFORCEABLE).containsExactly("EX-2", "EX-3", "EX-6");
    ReviewGates.GateResult unapproved = ReviewGates.exitForVersion(REF, "2.0.0", Optional.of(run), List.of(new ReviewGates.ReviewVerdict("2.0.0", "rework")));
    assertThat(unapproved.failedCriteria()).contains("EX-5");
  }

  @Test
  void overall_must_be_the_engine_kind_of_the_codes() {
    assertThat(RecordedValidation.evaluate(row("pass"), "review", REGISTRY).violations()).isEmpty();
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("fail"), "review", REGISTRY)).isInstanceOf(RecordedValidation.Divergence.class);
    // VAL-4006 is a warning → warn; VAL-7017 is informational → pass; any mandatory → fail
    assertThat(RecordedValidation.evaluate(row("warn", "VAL-4006", "VAL-7017"), "review", REGISTRY).violations()).hasSize(2);
    assertThat(RecordedValidation.evaluate(row("pass", "VAL-7017"), "review", REGISTRY).violations()).hasSize(1);
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("warn", "VAL-4006", "VAL-6001"), "review", REGISTRY))
        .isInstanceOf(RecordedValidation.Divergence.class);
  }

  @Test
  void unknown_codes_missing_loci_and_unevaluated_levels_are_divergences() {
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("fail", "VAL-9999"), "review", REGISTRY))
        .isInstanceOf(RecordedValidation.Divergence.class)
        .hasMessageContaining("VAL-9999");
    RecordedValidation.Row noLocus = new RecordedValidation.Row("id", REF, null, "fail", List.of("VAL-6001"), List.of());
    assertThatThrownBy(() -> RecordedValidation.evaluate(noLocus, "review", REGISTRY)).isInstanceOf(RecordedValidation.Divergence.class);
    // L5 is not a draft-phase level
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("fail", "VAL-5002"), "draft", REGISTRY)).isInstanceOf(RecordedValidation.Divergence.class);
    // after a mandatory L1 failure nothing else is evaluated
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("fail", "VAL-1001", "VAL-6001"), "review", REGISTRY))
        .isInstanceOf(RecordedValidation.Divergence.class);
    // after a mandatory L4 failure, L5 / L3 are not evaluated (L6 still is)
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("fail", "VAL-4001", "VAL-5002"), "review", REGISTRY))
        .isInstanceOf(RecordedValidation.Divergence.class);
    assertThat(RecordedValidation.evaluate(row("fail", "VAL-4001", "VAL-6001"), "review", REGISTRY).violations()).hasSize(2);
    assertThatThrownBy(() -> RecordedValidation.evaluate(row("pass"), "nonsense", REGISTRY)).isInstanceOf(InvalidLegacyFactException.class);
  }

  @Test
  void the_not_evaluated_levels_follow_the_engine_short_circuits_and_feed_the_gate() {
    ReviewGates.RecordedValidationRun l1 = RecordedValidation.evaluate(row("fail", "VAL-1001"), "review", REGISTRY);
    assertThat(l1.notEvaluated().stream().map(ReviewGates.RecordedNotEvaluated::level))
        .containsExactly("L2_STRUCTURE", "L4_REFERENCE", "L5_GRAPH", "L3_SEMANTIC", "L6_PEDAGOGICAL", "L7_EDITORIAL", "L8_AI");
    ReviewGates.RecordedValidationRun l4 = RecordedValidation.evaluate(row("fail", "VAL-4002"), "update", REGISTRY);
    assertThat(l4.notEvaluated().stream().map(ReviewGates.RecordedNotEvaluated::level)).containsExactly("L5_GRAPH", "L3_SEMANTIC");
    // an L4 block leaves EX-7 unverifiable even without an M-03..M-07 code; EX-4 stays verifiable (L7 ran)
    ReviewGates.GateResult gate = ReviewGates.exitForVersion(REF, "2.0.0", Optional.of(l4), List.of(new ReviewGates.ReviewVerdict("2.0.0", "approve")));
    assertThat(gate.failedCriteria()).contains("EX-1", "EX-7").doesNotContain("EX-4", "EX-5");
    assertThat(RecordedValidation.evaluate(row("pass"), "draft", REGISTRY).notEvaluated()).isEmpty();
  }

  @Test
  void the_target_must_be_the_ops_entity_and_version() {
    RecordedValidation.Row row = new RecordedValidation.Row("id", REF, "2.0.0", "pass", List.of(), List.of());
    RecordedValidation.requireTarget(row, REF, "2.0.0");
    assertThatThrownBy(() -> RecordedValidation.requireTarget(row, REF, null)).isInstanceOf(RecordedValidation.Divergence.class);
    assertThatThrownBy(() -> RecordedValidation.requireTarget(row, "block:other", "2.0.0")).isInstanceOf(RecordedValidation.Divergence.class);
  }

  private static RecordedValidation.Row row(String overall, String... codes) {
    List<String> loci = new ArrayList<>();
    for (String ignored : codes) {
      loci.add(REF);
    }
    return new RecordedValidation.Row("id", REF, null, overall, List.of(codes), loci);
  }
}
