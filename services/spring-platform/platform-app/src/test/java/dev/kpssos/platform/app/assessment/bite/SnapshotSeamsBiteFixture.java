// W9-A: this file lives in W9-A's bite directory (WAVE9 §3.5) but declares a package under app.assessment.snapshot, the
// only origin T12 lets name the Question Bank derivation types. The seam rule matches by package, not by directory.
package dev.kpssos.platform.app.assessment.snapshot.bite;

import dev.kpssos.platform.questionbank.delivery.AttemptServingQuestionSnapshot;
import dev.kpssos.platform.questionbank.derivation.DerivedQuestionArtifacts;
import dev.kpssos.platform.questionbank.derivation.QuestionArtifactDeriver;
import java.util.UUID;

/**
 * W9-A test-only control fixture: from {@code app.assessment.snapshot}, {@code derived.attemptSnapshot()} and {@code
 * snapshot.subject().wire()} (and the deriver itself) are allowed by T12, so the rule must not report this class.
 */
final class SnapshotSeamsBiteFixture {

  private SnapshotSeamsBiteFixture() {}

  static String subjectWire(QuestionArtifactDeriver deriver, UUID questionVersionId) {
    DerivedQuestionArtifacts derived = deriver.derive(questionVersionId).orElseThrow();
    AttemptServingQuestionSnapshot snapshot = derived.attemptSnapshot();
    return snapshot.subject().wire();
  }
}
