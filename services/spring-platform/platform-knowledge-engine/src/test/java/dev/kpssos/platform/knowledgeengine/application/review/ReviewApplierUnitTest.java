package dev.kpssos.platform.knowledgeengine.application.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.application.graph.KeOpApplier;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.domain.AuthoringRole;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/**
 * Pure, one case per review / validation op: the decoder over EVERY recorded fact of the op in the REAL W5-G2 corpus
 * (the exact values the apply will write), its fail-closed refusal of a fact whose required input is missing or
 * malformed, and the op's authorization profile (submit_outcome is gated by any KE role; validation.run and
 * review.assert_exit are role-UNGATED, brief §7 W3-4). The database side is {@link ReviewGovernanceApplyCorpusIT}.
 */
class ReviewApplierUnitTest {

  private static final W5g2Corpus CORPUS = W5g2Corpus.load();

  private record Case(KeAuthoringOp op, Function<KeApplyScope, Object> decode, String requiredInput) {}

  private static final List<Case> CASES =
      List.of(
          new Case(KeAuthoringOp.ReviewSubmitOutcome, ReviewAppliers.SubmitOutcome::decode, "reviewerId"),
          new Case(KeAuthoringOp.ReviewAssertExit, ReviewAppliers.AssertExit::decode, "contentRef"),
          new Case(KeAuthoringOp.ValidationRun, ReviewAppliers.ValidationRun::decode, "phase"));

  @Test
  void there_is_one_applier_per_review_op_with_the_core_authorization_profile() {
    Map<KeAuthoringOp, KeOpApplier> appliers = ReviewAppliers.all().stream().collect(Collectors.toMap(KeOpApplier::op, a -> a));
    assertThat(appliers.keySet()).containsExactlyInAnyOrder(KeAuthoringOp.ReviewSubmitOutcome, KeAuthoringOp.ReviewAssertExit, KeAuthoringOp.ValidationRun);
    assertThat(CASES.stream().map(Case::op)).containsExactlyInAnyOrderElementsOf(appliers.keySet());
    assertThat(appliers.get(KeAuthoringOp.ReviewSubmitOutcome).roleGated()).isTrue();
    assertThat(appliers.get(KeAuthoringOp.ReviewSubmitOutcome).allowedRoles()).containsExactlyInAnyOrder(AuthoringRole.values());
    assertThat(appliers.get(KeAuthoringOp.ReviewAssertExit).roleGated()).isFalse();
    assertThat(appliers.get(KeAuthoringOp.ValidationRun).roleGated()).isFalse();
    assertThat(new PromotionGateGuard().op()).isEqualTo(KeAuthoringOp.BlockPromoteUpdateVersion);
    assertThat(PromotionGateGuard.MACHINE_ENFORCEABLE).containsExactlyInAnyOrder("EX-1", "EX-4", "EX-5", "EX-7");
  }

  @Test
  void decodes_every_recorded_fact_and_refuses_a_missing_input() {
    List<String> texts = CORPUS.factTexts();
    for (Case c : CASES) {
      int decoded = 0;
      for (String text : texts) {
        LegacyMutationFact fact = LegacyMutationFact.parse(text);
        if (fact.op() != c.op()) {
          continue;
        }
        Object value = c.decode().apply(KeApplyScope.readOnly(fact));
        assertThat(value).isNotNull();
        decoded++;
        LegacyMutationFact broken = W5g2Corpus.withInput(text, in -> in.remove(c.requiredInput()));
        assertThatThrownBy(() -> c.decode().apply(KeApplyScope.readOnly(broken)))
            .as(c.op().wireValue() + " without " + c.requiredInput())
            .isInstanceOf(InvalidLegacyFactException.class);
      }
      assertThat(decoded).as("the corpus covers " + c.op().wireValue()).isPositive();
    }
  }

  @Test
  void refuses_malformed_review_and_validation_inputs() {
    String submit = factText(KeAuthoringOp.ReviewSubmitOutcome);
    assertThatThrownBy(() -> ReviewAppliers.SubmitOutcome.decode(KeApplyScope.readOnly(W5g2Corpus.withInput(submit, in -> in.put("outcome", "maybe")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(() -> ReviewAppliers.SubmitOutcome.decode(KeApplyScope.readOnly(W5g2Corpus.withInput(submit, in -> in.put("violatedCodes", "VAL-1")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    String run = factText(KeAuthoringOp.ValidationRun);
    assertThatThrownBy(() -> ReviewAppliers.ValidationRun.decode(KeApplyScope.readOnly(W5g2Corpus.withInput(run, in -> in.put("phase", "nonsense")))))
        .isInstanceOf(InvalidLegacyFactException.class);
    assertThatThrownBy(() -> ReviewAppliers.contentRef("nonsense", "input.entityRef")).isInstanceOf(InvalidLegacyFactException.class);
    assertThat(ReviewAppliers.contentRef("page:00000000-0000-4000-8000-000000059101", "x").table()).isEqualTo("page");
  }

  @Test
  void the_version_targeted_and_phase_runs_decode_their_version() {
    List<ReviewAppliers.ValidationRun.Input> runs =
        CORPUS.facts().stream().filter(f -> f.op() == KeAuthoringOp.ValidationRun).map(f -> ReviewAppliers.ValidationRun.decode(KeApplyScope.readOnly(f))).toList();
    assertThat(runs).extracting(ReviewAppliers.ValidationRun.Input::version).containsExactly(null, null, "2.0.0");
    assertThat(runs).extracting(ReviewAppliers.ValidationRun.Input::phase).containsExactly("review", "draft", "update");
    assertThat(EnumSet.copyOf(CORPUS.facts().stream().filter(f -> "unresolved".equals(f.actorSource())).map(LegacyMutationFact::op).toList()))
        .containsExactlyInAnyOrder(KeAuthoringOp.ValidationRun, KeAuthoringOp.ReviewAssertExit, KeAuthoringOp.GovernanceRecordAuditLog);
  }

  private static String factText(KeAuthoringOp op) {
    return CORPUS.factTexts().stream().filter(t -> LegacyMutationFact.parse(t).op() == op).findFirst().orElseThrow();
  }
}
