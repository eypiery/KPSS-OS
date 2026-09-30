package dev.kpssos.platform.examcatalog;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests for the deterministic-ID strategy (no I/O). */
class ExamCatalogIdentityTest {

  @Test
  void the_same_input_always_hashes_to_the_same_id() {
    assertThat(ExamCatalogIdentity.examDefinitionId("kpss")).isEqualTo(ExamCatalogIdentity.examDefinitionId("kpss"));
    assertThat(ExamCatalogIdentity.examVersionId("kpss", "1.0")).isEqualTo(ExamCatalogIdentity.examVersionId("kpss", "1.0"));
  }

  @Test
  void a_different_exam_code_produces_a_different_id() {
    assertThat(ExamCatalogIdentity.examDefinitionId("kpss")).isNotEqualTo(ExamCatalogIdentity.examDefinitionId("yks"));
    assertThat(ExamCatalogIdentity.examVersionId("kpss", "1.0")).isNotEqualTo(ExamCatalogIdentity.examVersionId("yks", "1.0"));
  }

  @Test
  void a_different_version_marker_produces_a_different_version_id_for_the_same_exam() {
    assertThat(ExamCatalogIdentity.examVersionId("kpss", "1.0")).isNotEqualTo(ExamCatalogIdentity.examVersionId("kpss", "2.0"));
  }

  @Test
  void identity_ids_are_name_based_not_random() {
    UUID id = ExamCatalogIdentity.examDefinitionId("kpss");
    assertThat(id.version()).isEqualTo(3); // UUID.nameUUIDFromBytes always sets version 3 (MD5 name-based)
  }

  /**
   * Golden literals, computed independently of this class (MD5 name-UUID over the documented
   * namespace string) and pinned as a drift detector: the migrated KPSS baseline identity must
   * never silently change, or every downstream pin (Preparation, W3-D) would dangle.
   */
  @Test
  void the_kpss_baseline_ids_are_pinned_to_golden_literals() {
    assertThat(ExamCatalogIdentity.examDefinitionId("kpss")).isEqualTo(UUID.fromString("6f6d01e7-cc04-3428-bc84-86299b03c161"));
    assertThat(ExamCatalogIdentity.examVersionId("kpss", "1.0")).isEqualTo(UUID.fromString("c82f749e-1497-3b9b-b450-a541160f4f3f"));
  }

  /**
   * Stable ExamDefinition identity across ExamVersions: reordering subjects, changing counts or
   * moving to a new version marker must NOT change the definition id (only the version id).
   */
  @Test
  void reordering_sections_or_bumping_the_version_never_changes_the_definition_id() {
    UUID a = UUID.nameUUIDFromBytes("a".getBytes());
    UUID b = UUID.nameUUIDFromBytes("b".getBytes());
    KpssExamSource.KpssExamBaseline v1 =
        new KpssExamSource.KpssExamBaseline(
            "kpss",
            "KPSS",
            "1.0",
            java.util.List.of(
                new KpssExamSource.ExamSectionInput("a", a, 30, "gy", 1), new KpssExamSource.ExamSectionInput("b", b, 20, "gk", 2)));
    KpssExamSource.KpssExamBaseline v2Reordered =
        new KpssExamSource.KpssExamBaseline(
            "kpss",
            "KPSS",
            "2.0",
            java.util.List.of(
                new KpssExamSource.ExamSectionInput("b", b, 25, "gk", 1), new KpssExamSource.ExamSectionInput("a", a, 35, "gy", 2)));

    ExamCatalogPublicationService s1 = new ExamCatalogPublicationService(null, () -> v1);
    ExamCatalogPublicationService s2 = new ExamCatalogPublicationService(null, () -> v2Reordered);

    assertThat(s2.buildDefinitionFromExamSource().id()).isEqualTo(s1.buildDefinitionFromExamSource().id());
    assertThat(s2.buildVersionFromExamSource().id()).isNotEqualTo(s1.buildVersionFromExamSource().id());
    // same source version => same version id, regardless of section order within the source
    KpssExamSource.KpssExamBaseline v1Reordered =
        new KpssExamSource.KpssExamBaseline("kpss", "KPSS", "1.0", java.util.List.of(v1.sections().get(1), v1.sections().get(0)));
    assertThat(new ExamCatalogPublicationService(null, () -> v1Reordered).buildVersionFromExamSource().id())
        .isEqualTo(s1.buildVersionFromExamSource().id());
  }

  @Test
  void blank_inputs_are_rejected() {
    assertThrows(IllegalArgumentException.class, () -> ExamCatalogIdentity.examDefinitionId(""));
    assertThrows(IllegalArgumentException.class, () -> ExamCatalogIdentity.examDefinitionId(null));
    assertThrows(IllegalArgumentException.class, () -> ExamCatalogIdentity.examVersionId("kpss", " "));
  }
}
