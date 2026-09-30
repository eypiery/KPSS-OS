package dev.kpssos.platform.examcatalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.examcatalog.KpssExamSource.ExamSectionInput;
import dev.kpssos.platform.examcatalog.KpssExamSource.KpssExamBaseline;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * The ONLY {@code src/main} implementation of {@link KpssExamSource} (W3-C — the same "port now,
 * real cutover-time adapter later" discipline as {@code CanonicalJsonCurriculumSource}, W3-B).
 * Reads the exam-owned slice of the SAME real, checked-in canonical content —
 * {@code docs/master-program/KPSS_OS_topics_v1_0.json} — bundled as its OWN classpath resource at
 * {@value #RESOURCE_PATH} (so neither this module nor platform-curriculum depends on the other's
 * resources). The bundled resource carries ONLY the exam-specific subject fields ({@code
 * exam_question_count}, {@code category}, {@code sort_order}) keyed by the stable subject key:
 * subject names, colors and the whole topic hierarchy are Curriculum Registry data and are
 * deliberately not duplicated here (MIGRATION_ROADMAP §M13.1). {@code
 * CanonicalKpssExamSourceTest} pins the bundled slice against the canonical file, so it cannot
 * drift silently. A local file read, never a provider / database connection.
 */
public final class CanonicalKpssExamSource implements KpssExamSource {

  static final String RESOURCE_PATH = "/examcatalog/kpss_exam_sections_v1_0.json";

  /** The canonical KPSS exam family code (§M13.1: "KPSS becomes the first canonical exam ... family"). */
  public static final String EXAM_CODE = "kpss";

  public static final String EXAM_NAME = "KPSS";

  /**
   * The current baseline exam version marker. MUST stay in step with platform-curriculum's
   * {@code CanonicalJsonCurriculumSource.CURRICULUM_VERSION_MARKER} by CONVENTION (both track
   * "the current cycle" of the same underlying canonical source) — not by code dependency; see
   * {@link CurriculumSubjectReference}.
   */
  public static final String EXAM_VERSION_MARKER = "1.0";

  /** Must stay in step with platform-curriculum's own CURRICULUM_VERSION_MARKER — see above. */
  static final String CURRICULUM_VERSION_MARKER = "1.0";

  private final ObjectMapper objectMapper;

  public CanonicalKpssExamSource(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  @Override
  public KpssExamBaseline load() {
    return parse(readResource());
  }

  /** Package-private so the fail-closed parsing rules are directly testable. */
  static KpssExamBaseline parse(JsonNode root) {
    List<ExamSectionInput> sections = new ArrayList<>();
    for (JsonNode subjectNode : root.path("subjects")) {
      String key = requireText(subjectNode, "key");
      sections.add(
          new ExamSectionInput(
              key,
              CurriculumSubjectReference.subjectId(CURRICULUM_VERSION_MARKER, key),
              requireInt(subjectNode, "exam_question_count"),
              requireText(subjectNode, "category"),
              requireInt(subjectNode, "sort_order")));
    }

    return new KpssExamBaseline(EXAM_CODE, EXAM_NAME, EXAM_VERSION_MARKER, sections);
  }

  private JsonNode readResource() {
    try (InputStream in = CanonicalKpssExamSource.class.getResourceAsStream(RESOURCE_PATH)) {
      if (in == null) {
        throw new IllegalStateException("canonical exam resource not found: " + RESOURCE_PATH);
      }
      return objectMapper.readTree(in);
    } catch (IOException e) {
      throw new IllegalStateException("cannot read canonical exam resource: " + RESOURCE_PATH, e);
    }
  }

  /** A missing/non-integer value must fail closed — {@code asInt()} would silently yield 0. */
  private static int requireInt(JsonNode node, String field) {
    JsonNode value = node.path(field);
    if (!value.isInt()) {
      throw new IllegalStateException("canonical exam entry missing required integer field '" + field + "'");
    }
    return value.intValue();
  }

  private static String requireText(JsonNode node, String field) {
    String value = node.path(field).asText(null);
    if (value == null || value.isBlank()) {
      throw new IllegalStateException("canonical exam entry missing required field '" + field + "'");
    }
    return value;
  }
}
