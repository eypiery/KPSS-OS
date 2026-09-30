package dev.kpssos.platform.examcatalog;

import dev.kpssos.platform.examcatalog.KpssExamSource.ExamSectionInput;
import dev.kpssos.platform.examcatalog.KpssExamSource.KpssExamBaseline;
import java.util.List;
import java.util.UUID;

/**
 * A deterministic, CLEARLY-SYNTHETIC {@link KpssExamSource} test double (mirrors {@code
 * SyntheticLegacyCurriculumSource} in platform-curriculum). Supplies fixed, non-production
 * curriculumSubjectId / questionCount / categoryGroup / order values purely to exercise the
 * import / idempotency / reconciliation plumbing in isolation from the real canonical JSON.
 */
final class SyntheticKpssExamSource implements KpssExamSource {

  static final UUID SYN_SUBJECT_A = UUID.fromString("00000000-0000-4000-8000-00000000b001");
  static final UUID SYN_SUBJECT_B = UUID.fromString("00000000-0000-4000-8000-00000000b002");

  private final String examCode;
  private final String examVersionMarker;

  SyntheticKpssExamSource(String examCode, String examVersionMarker) {
    this.examCode = examCode;
    this.examVersionMarker = examVersionMarker;
  }

  SyntheticKpssExamSource() {
    this("syn_exam", "synthetic-1.0");
  }

  @Override
  public KpssExamBaseline load() {
    return new KpssExamBaseline(
        examCode,
        "Synthetic Exam",
        examVersionMarker,
        List.of(
            new ExamSectionInput("syn-subject-a", SYN_SUBJECT_A, 40, "gy", 0),
            new ExamSectionInput("syn-subject-b", SYN_SUBJECT_B, 20, "gk", 1)));
  }
}
