package dev.kpssos.platform.knowledgeengine.application.review;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyGuard;
import dev.kpssos.platform.knowledgeengine.application.graph.KeApplyScope;
import dev.kpssos.platform.knowledgeengine.domain.ReviewGates;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/**
 * The EXIT GATE of {@code block.promote_update_version}, evaluated over the fact's RECORDED {@code validationResults}
 * (W5-G2; brief §7 W2-4). Core's {@code DrizzleBlockService.promoteUpdateVersion} runs
 * {@code assertExitForVersion(ref, candidate, "update")} — a nested {@code validation.run} whose row the fact carries —
 * and refuses the promotion when any MACHINE-ENFORCEABLE criterion (EX-1 / EX-4 / EX-5 / EX-7) fails; the gate's
 * {@code passed} itself is never consulted (EX-2/3/6 are permanently fail-closed).
 *
 * <ul>
 *   <li>every recorded row must be the candidate's {@code update}-phase run, consistent with the mirror's registry
 *       ({@link RecordedValidation});
 *   <li>a SUCCESSFUL promotion (the fact carries a {@code publication}; W2-4: success is read from {@code publication},
 *       a rejected one carries only its {@code validation_result} effects) must pass the machine-enforceable criteria
 *       over exactly that run and the mirror's {@code approve} records of the candidate.
 * </ul>
 *
 * A rejected promotion is not re-judged: after the gate Core may still lose the pointer CAS ({@code stale_state}), so a
 * passing gate with no publication is not a divergence. Runs after the G1 applier, inside the same transaction.
 */
public final class PromotionGateGuard implements KeApplyGuard {

  /** Core {@code MACHINE_ENFORCEABLE_PROMOTION_CRITERIA}. */
  static final Set<String> MACHINE_ENFORCEABLE = Set.of("EX-1", "EX-4", "EX-5", "EX-7");

  static final String PHASE = "update";

  @Override
  public KeAuthoringOp op() {
    return KeAuthoringOp.BlockPromoteUpdateVersion;
  }

  @Override
  public void check(KeApplyScope scope) {
    scope.inputUuid("blockId"); // a malformed id is an invalid fact
    String blockRef = "block:" + scope.inputText("blockId"); // Core: formatEntityRef("block", input.blockId), verbatim
    String candidate = scope.inputText("candidateVersion");
    List<ObjectNode> rows = scope.fact().validationResults();
    Optional<ReviewGates.RecordedValidationRun> run = Optional.empty();
    for (ObjectNode recorded : rows) {
      run = Optional.of(ReviewAppliers.evaluate(scope, RecordedValidation.row(recorded), blockRef, candidate, PHASE));
    }
    if (scope.fact().publication() == null) {
      return;
    }
    scope.expectRule(rows.size() == 1, "a successful promotion records " + rows.size() + " exit-gate validation runs, expected exactly one");
    ReviewGates.GateResult gate = ReviewGates.exitForVersion(blockRef, candidate, run, new ReviewMirror(scope.jdbc()).verdicts(blockRef));
    List<String> blocking = gate.failedCriteria().stream().filter(MACHINE_ENFORCEABLE::contains).toList();
    scope.expectRule(blocking.isEmpty(), "Core promoted, but the exit gate over the recorded run blocks it (" + String.join(", ", blocking) + ")");
  }
}
