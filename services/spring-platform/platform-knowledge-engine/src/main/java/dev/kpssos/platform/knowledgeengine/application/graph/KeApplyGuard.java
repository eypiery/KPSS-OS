package dev.kpssos.platform.knowledgeengine.application.graph;

import dev.kpssos.contracts.generated.KeAuthoringOp;

/**
 * An extra check the SHARED dispatcher runs for one op right after its applier (inside the same transaction, before the
 * publication is settled and the effects are verified) — e.g. the W5-G2 exit-gate check of a successful
 * {@code block.promote_update_version} over the fact's recorded {@code validationResults}. It only reads; a failure is
 * signalled like an applier's ({@link KeApplyScope#expectRule} / {@link KeApplyScope#reject}).
 */
public interface KeApplyGuard {

  KeAuthoringOp op();

  void check(KeApplyScope scope);
}
