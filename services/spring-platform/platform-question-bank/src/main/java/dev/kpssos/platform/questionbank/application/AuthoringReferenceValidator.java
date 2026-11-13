package dev.kpssos.platform.questionbank.application;

import dev.kpssos.contracts.generated.ExamVersion;
import dev.kpssos.contracts.generated.ExamVersionSection;
import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.platform.questionbank.domain.ExamMapping;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import dev.kpssos.platform.questionbank.domain.QuestionDraft;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Validates a draft's cross-context references through the PUBLISHED queries only (§M28 / §D1 — no
 * foreign key, no sibling table, no sibling class): concept ids through {@code
 * knowledgeEngine.getConceptUsability} and exam mappings through {@code examCatalog.getExamVersion}.
 * Runs at submit and again at publish (a concept may stop being usable in between). Fails closed:
 *
 * <ul>
 *   <li>no concept id → CONCEPT_NOT_USABLE (decision T9: only a MIGRATION_BASELINE version may carry
 *       none, and authoring never produces one);
 *   <li>any id not {@code USABLE} (unknown, unpublished, redirected) → CONCEPT_NOT_USABLE;
 *   <li>{@code SHADOW_NOT_READY}, or an answer that does not hold exactly one verdict per requested id →
 *       CONCEPT_USABILITY_UNAVAILABLE (nothing is treated as usable);
 *   <li>an unknown exam version, an answer for a different id, or a curriculum subject that is not one
 *       of the version's {@code sections[].curriculumSubjectId} → EXAM_MAPPING_INVALID (brief C14).
 * </ul>
 */
public final class AuthoringReferenceValidator {

  private final ConceptUsabilityPort concepts;
  private final ExamVersionLookup exams;

  public AuthoringReferenceValidator(ConceptUsabilityPort concepts, ExamVersionLookup exams) {
    this.concepts = Objects.requireNonNull(concepts, "concepts");
    this.exams = Objects.requireNonNull(exams, "exams");
  }

  public void validate(QuestionDraft draft) {
    validateConcepts(draft.conceptIds());
    validateExamMappings(draft.examMappings());
  }

  void validateConcepts(List<UUID> conceptIds) {
    if (conceptIds.isEmpty()) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.CONCEPTNOTUSABLE, "an authored question needs at least one concept id (decision T9)");
    }
    KeGetConceptUsabilityRequest request = new KeGetConceptUsabilityRequest();
    request.setConceptIds(conceptIds.stream().map(UUID::toString).toList());
    KeGetConceptUsabilityResponse response;
    try {
      response = concepts.getConceptUsability(request);
    } catch (ConceptUsabilityUnavailableException notReady) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE, "the concept usability query is not ready (SHADOW_NOT_READY)", notReady);
    }
    Map<String, KeConceptUsability> byId = new LinkedHashMap<>();
    if (response != null && response.getConcepts() != null) {
      for (KeConceptUsability c : response.getConcepts()) {
        if (c == null || c.getConceptId() == null || byId.put(c.getConceptId(), c) != null) {
          byId.clear();
          break;
        }
      }
    }
    Set<String> requested = new HashSet<>(request.getConceptIds());
    if (!byId.keySet().equals(requested)) {
      throw new QuestionBankCommandException(
          QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE,
          "the concept usability answer does not hold exactly one verdict per requested id");
    }
    for (String id : request.getConceptIds()) {
      if (byId.get(id).getUsability() != KeConceptUsabilityVerdict.USABLE) {
        throw new QuestionBankCommandException(QuestionBankCommandFailureCode.CONCEPTNOTUSABLE, "concept " + id + " is not usable");
      }
    }
  }

  void validateExamMappings(List<ExamMapping> mappings) {
    Map<UUID, Set<UUID>> subjectsByExamVersion = new LinkedHashMap<>();
    for (ExamMapping m : mappings) {
      Set<UUID> subjects = subjectsByExamVersion.get(m.examVersionId());
      if (subjects == null) {
        subjects = sectionSubjects(m.examVersionId());
        subjectsByExamVersion.put(m.examVersionId(), subjects);
      }
      if (!subjects.contains(m.curriculumSubjectId())) {
        throw new QuestionBankCommandException(
            QuestionBankCommandFailureCode.EXAMMAPPINGINVALID,
            "curriculum subject " + m.curriculumSubjectId() + " is not a section of exam version " + m.examVersionId());
      }
    }
  }

  private Set<UUID> sectionSubjects(UUID examVersionId) {
    GetExamVersionRequest request = new GetExamVersionRequest();
    request.setId(examVersionId.toString());
    Optional<GetExamVersionResponse> response = exams.getExamVersion(request);
    ExamVersion version = response.map(GetExamVersionResponse::getExamVersion).orElse(null);
    if (version == null || !examVersionId.equals(parseUuidOrNull(version.getId()))) {
      throw new QuestionBankCommandException(QuestionBankCommandFailureCode.EXAMMAPPINGINVALID, "unknown exam version " + examVersionId);
    }
    Set<UUID> subjects = new HashSet<>();
    if (version.getSections() != null) {
      for (ExamVersionSection section : version.getSections()) {
        UUID subject = section == null ? null : parseUuidOrNull(section.getCurriculumSubjectId());
        if (subject != null) subjects.add(subject);
      }
    }
    return subjects;
  }

  private static UUID parseUuidOrNull(String value) {
    if (value == null) return null;
    try {
      return UUID.fromString(value);
    } catch (IllegalArgumentException notUuid) {
      return null;
    }
  }
}
