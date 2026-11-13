package dev.kpssos.platform.questionbank.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.ExamVersion;
import dev.kpssos.contracts.generated.ExamVersionSection;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import dev.kpssos.contracts.generated.KeConceptUsability;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeStatus;
import dev.kpssos.contracts.generated.QuestionBankCommandFailureCode;
import dev.kpssos.platform.questionbank.domain.ExamMapping;
import dev.kpssos.platform.questionbank.domain.QuestionBankCommandException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** The cross-context reference checks (concepts via the KE query, exam mappings via the Exam Catalog query) fail closed. */
class AuthoringReferenceValidatorTest {

  static final UUID C1 = UUID.fromString("00000000-0000-4000-8000-0000000c1001");
  static final UUID C2 = UUID.fromString("00000000-0000-4000-8000-0000000c1002");
  static final UUID EV = UUID.fromString("00000000-0000-4000-8000-0000000d1001");
  static final UUID S1 = UUID.fromString("00000000-0000-4000-8000-0000000e1001");
  static final UUID S2 = UUID.fromString("00000000-0000-4000-8000-0000000e1002");

  /** An in-memory Exam Catalog query answering the given versions (id → section subject ids). */
  static ExamVersionLookup exams(Map<UUID, List<UUID>> versions) {
    return request -> {
      List<UUID> subjects = versions.get(UUID.fromString(request.getId()));
      if (subjects == null) return Optional.empty();
      ExamVersion v = new ExamVersion();
      v.setId(request.getId());
      v.setExamDefinitionId(UUID.randomUUID().toString());
      v.setPublishedAt("2026-11-01T00:00:00Z");
      List<ExamVersionSection> sections = new ArrayList<>();
      long order = 1;
      for (UUID s : subjects) {
        ExamVersionSection section = new ExamVersionSection();
        section.setCurriculumSubjectId(s.toString());
        section.setQuestionCount(30);
        section.setCategoryGroup("GY");
        section.setOrder(order++);
        sections.add(section);
      }
      v.setSections(sections);
      GetExamVersionResponse r = new GetExamVersionResponse();
      r.setExamVersion(v);
      return Optional.of(r);
    };
  }

  private static void assertFailure(Runnable r, QuestionBankCommandFailureCode code) {
    assertThatThrownBy(r::run).isInstanceOfSatisfying(QuestionBankCommandException.class, e -> assertThat(e.failure()).isEqualTo(code));
  }

  @Test
  void conceptsMustBePresentAndUsableAndTheAnswerMustBeComplete() {
    AuthoringReferenceValidator v = new AuthoringReferenceValidator(StubConceptUsabilityPort.usable(Set.of(C1)), exams(Map.of()));
    v.validateConcepts(List.of(C1));
    assertFailure(() -> v.validateConcepts(List.of()), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);
    assertFailure(() -> v.validateConcepts(List.of(C1, C2)), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);

    AuthoringReferenceValidator notReady = new AuthoringReferenceValidator(StubConceptUsabilityPort.notReady(), exams(Map.of()));
    assertFailure(() -> notReady.validateConcepts(List.of(C1)), QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE);

    ConceptUsabilityPort redirected =
        request -> {
          KeConceptUsability c = new KeConceptUsability();
          c.setConceptId(C1.toString());
          c.setUsability(KeConceptUsabilityVerdict.NOTUSABLE);
          c.setLifecycleStatus(KeStatus.Published);
          c.setRedirectToConceptId(C2.toString());
          KeGetConceptUsabilityResponse r = new KeGetConceptUsabilityResponse();
          r.setConcepts(List.of(c));
          return r;
        };
    assertFailure(() -> new AuthoringReferenceValidator(redirected, exams(Map.of())).validateConcepts(List.of(C1)), QuestionBankCommandFailureCode.CONCEPTNOTUSABLE);

    ConceptUsabilityPort incomplete =
        request -> {
          KeGetConceptUsabilityResponse r = new KeGetConceptUsabilityResponse();
          r.setConcepts(List.of());
          return r;
        };
    assertFailure(
        () -> new AuthoringReferenceValidator(incomplete, exams(Map.of())).validateConcepts(List.of(C1)), QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE);

    ConceptUsabilityPort extra =
        request -> {
          KeGetConceptUsabilityResponse r = StubConceptUsabilityPort.usable(Set.of(C1, C2)).getConceptUsability(request);
          List<KeConceptUsability> more = new ArrayList<>(r.getConcepts());
          more.addAll(StubConceptUsabilityPort.usable(Set.of(C2)).getConceptUsability(requestOf(C2)).getConcepts());
          r.setConcepts(more);
          return r;
        };
    assertFailure(() -> new AuthoringReferenceValidator(extra, exams(Map.of())).validateConcepts(List.of(C1)), QuestionBankCommandFailureCode.CONCEPTUSABILITYUNAVAILABLE);
  }

  @Test
  void examMappingsMustNameAKnownVersionAndOneOfItsSectionSubjects() {
    AuthoringReferenceValidator v = new AuthoringReferenceValidator(StubConceptUsabilityPort.usable(Set.of()), exams(Map.of(EV, List.of(S1))));
    v.validateExamMappings(List.of());
    v.validateExamMappings(List.of(new ExamMapping(EV, S1)));
    assertFailure(() -> v.validateExamMappings(List.of(new ExamMapping(EV, S2))), QuestionBankCommandFailureCode.EXAMMAPPINGINVALID);
    assertFailure(() -> v.validateExamMappings(List.of(new ExamMapping(C1, S1))), QuestionBankCommandFailureCode.EXAMMAPPINGINVALID);

    ExamVersionLookup wrongId =
        request -> exams(Map.of(EV, List.of(S1))).getExamVersion(requestFor(EV)).map(r -> {
          r.getExamVersion().setId(C2.toString());
          return r;
        });
    assertFailure(
        () -> new AuthoringReferenceValidator(StubConceptUsabilityPort.usable(Set.of()), wrongId).validateExamMappings(List.of(new ExamMapping(EV, S1))),
        QuestionBankCommandFailureCode.EXAMMAPPINGINVALID);
  }

  private static dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest requestOf(UUID id) {
    dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest r = new dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest();
    r.setConceptIds(List.of(id.toString()));
    return r;
  }

  private static dev.kpssos.contracts.generated.GetExamVersionRequest requestFor(UUID id) {
    dev.kpssos.contracts.generated.GetExamVersionRequest r = new dev.kpssos.contracts.generated.GetExamVersionRequest();
    r.setId(id.toString());
    return r;
  }
}
