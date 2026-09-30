package dev.kpssos.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.examcatalog.CanonicalKpssExamSource;
import dev.kpssos.platform.examcatalog.ExamCatalogIdentity;
import dev.kpssos.platform.examcatalog.ExamCatalogPublicationService;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * The composition root is the ONLY place allowed to see Curriculum Registry, Exam Catalog AND
 * Preparation together, so it is where the cross-context id CONVENTION is verified mechanically.
 *
 * <p>Preparation pins an ExamVersion and a CurriculumVersion by ID as plain literals (see {@code
 * BaselineTarget}); it must never depend on the other contexts' code. This test proves those
 * literals are exactly the ids the other two contexts DERIVE and would PUBLISH for the KPSS
 * baseline — so a drift in any of the three fails the build here, not silently in production
 * data. No database, no provider.
 */
class WaveThreePinConsistencyTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  @Test
  void the_exam_version_pin_is_the_id_exam_catalog_derives_for_the_kpss_baseline() {
    UUID derived = ExamCatalogIdentity.examVersionId(CanonicalKpssExamSource.EXAM_CODE, CanonicalKpssExamSource.EXAM_VERSION_MARKER);

    assertThat(BaselineTarget.KPSS_V1.examVersionId()).isEqualTo(derived);
    assertThat(BaselineTarget.KPSS_V1.examCode()).isEqualTo(CanonicalKpssExamSource.EXAM_CODE);
  }

  @Test
  void the_exam_version_pin_is_the_version_the_w3c_import_would_actually_publish() {
    UUID published = new ExamCatalogPublicationService(null, new CanonicalKpssExamSource(MAPPER)).buildVersionFromExamSource().id();

    assertThat(BaselineTarget.KPSS_V1.examVersionId()).isEqualTo(published);
  }

  @Test
  void the_curriculum_version_pin_is_the_id_curriculum_registry_derives_for_v1() {
    UUID derived = CurriculumIdentity.versionId(CanonicalJsonCurriculumSource.CURRICULUM_VERSION_MARKER);

    assertThat(BaselineTarget.KPSS_V1.curriculumVersionId()).isEqualTo(derived);
  }

  @Test
  void the_curriculum_version_pin_is_the_version_the_w3b_import_would_actually_publish() {
    UUID published = new CurriculumPublicationService(null, new CanonicalJsonCurriculumSource(MAPPER)).buildFromLegacySource().id();

    assertThat(BaselineTarget.KPSS_V1.curriculumVersionId()).isEqualTo(published);
  }
}
