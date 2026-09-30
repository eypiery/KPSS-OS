package dev.kpssos.platform.examcatalog;

import java.util.List;
import java.util.UUID;

/**
 * The provider-neutral port for the current KPSS exam-specific structure (Core {@code subjects}
 * exam metadata, MIGRATION_ROADMAP §M13.1/§M13.2). The application layer knows only this
 * interface — never a direct query against the legacy Core Postgres table, and never a direct
 * dependency on Curriculum Registry's persistence (§D1 "a domain depends on another domain's
 * contract, never its physical schema"; §M13 "Exam Catalog and Curriculum Registry never share a
 * schema or a direct DB relationship").
 *
 * <p>{@link ExamSectionInput#curriculumSubjectId()} is the value {@link ExamVersionSection}
 * ultimately stores — supplied here by the SOURCE, not recomputed ad hoc by the domain/service
 * layer, exactly the "ID provided by the import source" pattern this slice's governance
 * instructions call for. The real adapter ({@link CanonicalKpssExamSource}) computes it via
 * {@link CurriculumSubjectReference} — the documented cross-context ID CONVENTION, not a code
 * dependency on platform-curriculum.
 *
 * <p>Mirrors the "port now, real cutover-time adapter later" discipline already used for
 * {@code LegacyCurriculumSource} (platform-curriculum, W3-B) and {@code
 * AuthorizedIdentityEnumeration} (platform-account, W2-C).
 */
public interface KpssExamSource {

  /** @return the current KPSS exam baseline, as of whatever this implementation reads. */
  KpssExamBaseline load();

  /** One exam family's baseline: its stable code/name and its current version's section layout. */
  record KpssExamBaseline(
      String examCode, String examName, String examVersionMarker, List<ExamSectionInput> sections) {
    public KpssExamBaseline {
      if (examCode == null || examCode.isBlank()) throw new IllegalArgumentException("examCode must not be blank");
      if (examName == null || examName.isBlank()) throw new IllegalArgumentException("examName must not be blank");
      if (examVersionMarker == null || examVersionMarker.isBlank()) {
        throw new IllegalArgumentException("examVersionMarker must not be blank");
      }
      if (sections == null || sections.isEmpty()) throw new IllegalArgumentException("sections must be non-empty");
      sections = List.copyOf(sections);
    }
  }

  /**
   * @param subjectKey the stable, content-addressable subject key (e.g. {@code "turkce"}) —
   *     carried for reconciliation/logging only, never persisted on {@link ExamVersionSection}
   * @param curriculumSubjectId the cross-context ID-only reference this section pins
   * @param questionCount relocated from legacy {@code subjects.exam_question_count} (§M13.1)
   * @param categoryGroup relocated from legacy {@code subjects.category} (§M13.1)
   * @param sortOrder relocated from legacy {@code subjects.sortOrder} (§M13.1)
   */
  record ExamSectionInput(
      String subjectKey, UUID curriculumSubjectId, int questionCount, String categoryGroup, int sortOrder) {
    public ExamSectionInput {
      if (subjectKey == null || subjectKey.isBlank()) throw new IllegalArgumentException("subjectKey must not be blank");
      if (curriculumSubjectId == null) throw new IllegalArgumentException("curriculumSubjectId is required");
      if (questionCount < 1) throw new IllegalArgumentException("questionCount must be >= 1");
      if (categoryGroup == null || categoryGroup.isBlank()) {
        throw new IllegalArgumentException("categoryGroup must not be blank");
      }
      if (sortOrder < 0) throw new IllegalArgumentException("sortOrder must not be negative");
    }
  }
}
