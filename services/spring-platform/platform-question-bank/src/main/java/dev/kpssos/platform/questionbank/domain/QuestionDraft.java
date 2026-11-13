package dev.kpssos.platform.questionbank.domain;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * One complete authoring draft — the contract {@code QuestionBankDraft} as a validated, normalized
 * domain value; stored verbatim as one append-only {@code question_draft_revision.body}. AUTHORING
 * PLANE: it holds the answer key ({@link #correctOptionPosition()}), the rubric and the rationale.
 *
 * <p>Validation (VALIDATION_FAILED, exactly the contract rules — schema bounds plus the predicate
 * rules): a non-blank stem of 1–4000 code points; 2–11 options, each a non-blank text of 1–1000 code
 * points, pairwise distinct; {@code 0 <= correctOptionPosition < options}; a rubric that is a JSON
 * object or {@code null}; a rationale that is {@code null} or non-blank of 1–4000 code points; a
 * release policy; an optional difficulty; at most 50 distinct concept ids; at most 20 distinct exam
 * mappings. Concept usability and exam-mapping validity are checked by the application at submit and
 * at publish (they need the KE / Exam Catalog queries); a draft in progress may lack concepts.
 *
 * <p>Normalization: concept ids are stored ascending (lowercase text) and exam mappings in {@link
 * ExamMapping#CANONICAL_ORDER}, so equal drafts serialize identically.
 */
public record QuestionDraft(
    String stem,
    List<String> optionTexts,
    int correctOptionPosition,
    ObjectNode rubric,
    String rationale,
    RationaleReleasePolicy rationaleReleasePolicy,
    Difficulty difficulty,
    List<UUID> conceptIds,
    List<ExamMapping> examMappings) {

  public static final int MIN_OPTIONS = 2;
  public static final int MAX_OPTIONS = 11;
  public static final int MAX_STEM_LENGTH = 4000;
  public static final int MAX_OPTION_TEXT_LENGTH = 1000;
  public static final int MAX_RATIONALE_LENGTH = 4000;
  public static final int MAX_CONCEPT_IDS = 50;
  public static final int MAX_EXAM_MAPPINGS = 20;

  private static final Comparator<UUID> TEXT_ORDER = Comparator.comparing(UUID::toString);

  public QuestionDraft {
    if (!EcmaText.isText(stem, 1, MAX_STEM_LENGTH, true)) {
      throw QuestionBankCommandException.validation("draft.stem must be non-blank text of 1-" + MAX_STEM_LENGTH + " code points");
    }
    if (optionTexts == null || optionTexts.size() < MIN_OPTIONS || optionTexts.size() > MAX_OPTIONS) {
      throw QuestionBankCommandException.validation("draft.options must hold " + MIN_OPTIONS + "-" + MAX_OPTIONS + " options");
    }
    Set<String> seen = new HashSet<>();
    for (String text : optionTexts) {
      if (!EcmaText.isText(text, 1, MAX_OPTION_TEXT_LENGTH, true)) {
        throw QuestionBankCommandException.validation("draft.options[].text must be non-blank text of 1-" + MAX_OPTION_TEXT_LENGTH + " code points");
      }
      if (!seen.add(text)) {
        throw QuestionBankCommandException.validation("draft.options texts must be pairwise distinct");
      }
    }
    if (correctOptionPosition < 0 || correctOptionPosition >= optionTexts.size()) {
      throw QuestionBankCommandException.validation("draft.correctOptionPosition must be a 0-based position below the option count");
    }
    if (rationale != null && !EcmaText.isText(rationale, 1, MAX_RATIONALE_LENGTH, true)) {
      throw QuestionBankCommandException.validation("draft.rationale must be null or non-blank text of 1-" + MAX_RATIONALE_LENGTH + " code points");
    }
    if (rationaleReleasePolicy == null) {
      throw QuestionBankCommandException.validation("draft.rationaleReleasePolicy is required");
    }
    if (conceptIds == null || conceptIds.size() > MAX_CONCEPT_IDS || new HashSet<>(conceptIds).size() != conceptIds.size() || conceptIds.stream().anyMatch(Objects::isNull)) {
      throw QuestionBankCommandException.validation("draft.conceptIds must hold at most " + MAX_CONCEPT_IDS + " distinct ids");
    }
    if (examMappings == null
        || examMappings.size() > MAX_EXAM_MAPPINGS
        || examMappings.stream().anyMatch(Objects::isNull)
        || new HashSet<>(examMappings).size() != examMappings.size()) {
      throw QuestionBankCommandException.validation("draft.examMappings must hold at most " + MAX_EXAM_MAPPINGS + " distinct mappings");
    }
    optionTexts = List.copyOf(optionTexts);
    rubric = rubric == null ? null : rubric.deepCopy();
    List<UUID> sortedConcepts = new ArrayList<>(conceptIds);
    sortedConcepts.sort(TEXT_ORDER);
    conceptIds = List.copyOf(sortedConcepts);
    List<ExamMapping> sortedMappings = new ArrayList<>(examMappings);
    sortedMappings.sort(ExamMapping.CANONICAL_ORDER);
    examMappings = List.copyOf(sortedMappings);
  }

  /** A defensive copy: the record never hands out its mutable rubric node. */
  @Override
  public ObjectNode rubric() {
    return rubric == null ? null : rubric.deepCopy();
  }

  /** The draft in the contract {@code QuestionBankDraft} JSON shape (the stored revision body). */
  public ObjectNode toJson() {
    JsonNodeFactory f = JsonNodeFactory.instance;
    ObjectNode o = f.objectNode();
    o.put("stem", stem);
    ArrayNode options = o.putArray("options");
    for (String text : optionTexts) options.addObject().put("text", text);
    o.put("correctOptionPosition", correctOptionPosition);
    if (rubric == null) o.putNull("rubric");
    else o.set("rubric", rubric.deepCopy());
    if (rationale == null) o.putNull("rationale");
    else o.put("rationale", rationale);
    o.put("rationaleReleasePolicy", rationaleReleasePolicy.wire());
    if (difficulty == null) o.putNull("difficulty");
    else o.put("difficulty", difficulty.wire());
    ArrayNode concepts = o.putArray("conceptIds");
    for (UUID id : conceptIds) concepts.add(id.toString());
    ArrayNode mappings = o.putArray("examMappings");
    for (ExamMapping m : examMappings) {
      mappings.addObject().put("examVersionId", m.examVersionId().toString()).put("curriculumSubjectId", m.curriculumSubjectId().toString());
    }
    return o;
  }

  /**
   * Parses a contract-shaped draft (tolerant reader: unknown members are ignored, except inside the
   * CLOSED exam mapping).
   *
   * @throws QuestionBankCommandException VALIDATION_FAILED on any shape or rule violation
   */
  public static QuestionDraft fromJson(JsonNode node) {
    if (node == null || !node.isObject()) throw QuestionBankCommandException.validation("draft must be an object");
    String stem = text(node, "stem");
    JsonNode options = node.get("options");
    if (options == null || !options.isArray()) throw QuestionBankCommandException.validation("draft.options must be an array");
    List<String> texts = new ArrayList<>();
    for (JsonNode option : options) {
      if (!option.isObject()) throw QuestionBankCommandException.validation("draft.options[] must be objects");
      texts.add(text(option, "text"));
    }
    JsonNode position = node.get("correctOptionPosition");
    if (position == null || !position.isIntegralNumber() || !position.canConvertToInt()) {
      throw QuestionBankCommandException.validation("draft.correctOptionPosition must be an integer");
    }
    JsonNode rubricNode = required(node, "rubric");
    if (!rubricNode.isNull() && !rubricNode.isObject()) throw QuestionBankCommandException.validation("draft.rubric must be an object or null");
    String rationale = nullableText(node, "rationale");
    RationaleReleasePolicy policy;
    try {
      policy = RationaleReleasePolicy.fromWire(text(node, "rationaleReleasePolicy"));
    } catch (IllegalArgumentException e) {
      throw QuestionBankCommandException.validation("draft.rationaleReleasePolicy is not a release policy");
    }
    String difficultyText = nullableText(node, "difficulty");
    Difficulty difficulty;
    try {
      difficulty = difficultyText == null ? null : Difficulty.fromWire(difficultyText);
    } catch (IllegalArgumentException e) {
      throw QuestionBankCommandException.validation("draft.difficulty is not a difficulty");
    }
    JsonNode concepts = node.get("conceptIds");
    if (concepts == null || !concepts.isArray()) throw QuestionBankCommandException.validation("draft.conceptIds must be an array");
    List<UUID> conceptIds = new ArrayList<>();
    for (JsonNode c : concepts) conceptIds.add(LowerUuids.parse(c.isTextual() ? c.asText() : null, "draft.conceptIds[]"));
    JsonNode mappings = node.get("examMappings");
    if (mappings == null || !mappings.isArray()) throw QuestionBankCommandException.validation("draft.examMappings must be an array");
    List<ExamMapping> examMappings = new ArrayList<>();
    for (JsonNode m : mappings) examMappings.add(examMapping(m));
    return new QuestionDraft(
        stem,
        texts,
        position.asInt(),
        rubricNode.isNull() ? null : (ObjectNode) rubricNode,
        rationale,
        policy,
        difficulty,
        conceptIds,
        examMappings);
  }

  /** Parses one CLOSED exam mapping object (exactly {@code examVersionId} + {@code curriculumSubjectId}). */
  public static ExamMapping examMapping(JsonNode m) {
    if (m == null || !m.isObject() || m.size() != 2) {
      throw QuestionBankCommandException.validation("an exam mapping has exactly examVersionId and curriculumSubjectId");
    }
    Iterator<String> names = m.fieldNames();
    List<String> keys = new ArrayList<>();
    names.forEachRemaining(keys::add);
    Collections.sort(keys);
    if (!keys.equals(List.of("curriculumSubjectId", "examVersionId"))) {
      throw QuestionBankCommandException.validation("an exam mapping has exactly examVersionId and curriculumSubjectId");
    }
    return new ExamMapping(
        LowerUuids.parse(m.get("examVersionId").isTextual() ? m.get("examVersionId").asText() : null, "examMappings[].examVersionId"),
        LowerUuids.parse(
            m.get("curriculumSubjectId").isTextual() ? m.get("curriculumSubjectId").asText() : null, "examMappings[].curriculumSubjectId"));
  }

  private static JsonNode required(JsonNode node, String field) {
    JsonNode v = node.get(field);
    if (v == null) throw QuestionBankCommandException.validation("draft." + field + " is required");
    return v;
  }

  private static String text(JsonNode node, String field) {
    JsonNode v = required(node, field);
    if (!v.isTextual()) throw QuestionBankCommandException.validation("draft." + field + " must be a string");
    return v.asText();
  }

  private static String nullableText(JsonNode node, String field) {
    JsonNode v = required(node, field);
    if (v.isNull()) return null;
    if (!v.isTextual()) throw QuestionBankCommandException.validation("draft." + field + " must be a string or null");
    return v.asText();
  }

  @Override
  public boolean equals(Object o) {
    if (this == o) return true;
    if (!(o instanceof QuestionDraft d)) return false;
    return correctOptionPosition == d.correctOptionPosition
        && stem.equals(d.stem)
        && optionTexts.equals(d.optionTexts)
        && Objects.equals(rubric, d.rubric)
        && Objects.equals(rationale, d.rationale)
        && rationaleReleasePolicy == d.rationaleReleasePolicy
        && difficulty == d.difficulty
        && conceptIds.equals(d.conceptIds)
        && examMappings.equals(d.examMappings);
  }

  @Override
  public int hashCode() {
    return Objects.hash(stem, optionTexts, correctOptionPosition, rubric, rationale, rationaleReleasePolicy, difficulty, conceptIds, examMappings);
  }

  /** Never prints draft text or the answer key (logs and exception messages stay safe). */
  @Override
  public String toString() {
    return "QuestionDraft[options=" + optionTexts.size() + ", concepts=" + conceptIds.size() + ", examMappings=" + examMappings.size() + "]";
  }
}
