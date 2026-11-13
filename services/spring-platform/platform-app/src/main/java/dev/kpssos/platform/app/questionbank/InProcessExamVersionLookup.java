package dev.kpssos.platform.app.questionbank;

import dev.kpssos.contracts.generated.ExamVersion;
import dev.kpssos.contracts.generated.ExamVersionSection;
import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import dev.kpssos.platform.examcatalog.ExamCatalogRepository;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * The composition-root adapter of the Question Bank's {@link ExamVersionLookup} port onto the Exam Catalog module,
 * IN PROCESS (no transport is bound in Wave 5; WAVE5_EXECUTION_BRIEF §7 W3-9). It answers the published query {@code
 * examCatalog.getExamVersion} v1 (request field {@code id}, brief C14) from {@link
 * ExamCatalogRepository#findVersionById} and maps the Exam Catalog's own record field-for-field onto the GENERATED
 * contract types, so the Question Bank never sees an Exam Catalog class (§M28; {@code platform-question-bank} must not
 * depend on {@code platform-exam-catalog}).
 *
 * <p>A request whose {@code id} is not a lowercase UUID matches no version (the contract's id is lowercase UUID text);
 * sections are emitted in their {@code order}.
 */
public final class InProcessExamVersionLookup implements ExamVersionLookup {

  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  private final ExamCatalogRepository repository;

  public InProcessExamVersionLookup(ExamCatalogRepository repository) {
    this.repository = Objects.requireNonNull(repository, "repository");
  }

  @Override
  public Optional<GetExamVersionResponse> getExamVersion(GetExamVersionRequest request) {
    if (request == null || request.getId() == null || !LOWER_UUID.matcher(request.getId()).matches()) {
      return Optional.empty();
    }
    return repository.findVersionById(UUID.fromString(request.getId())).map(InProcessExamVersionLookup::toContract);
  }

  static GetExamVersionResponse toContract(dev.kpssos.platform.examcatalog.ExamVersion version) {
    ExamVersion out = new ExamVersion();
    out.setId(version.id().toString());
    out.setExamDefinitionId(version.examDefinitionId().toString());
    out.setPublishedAt(version.publishedAt().toString());
    List<dev.kpssos.platform.examcatalog.ExamVersionSection> ordered = new ArrayList<>(version.sections());
    ordered.sort(Comparator.comparingInt(dev.kpssos.platform.examcatalog.ExamVersionSection::order));
    List<ExamVersionSection> sections = new ArrayList<>(ordered.size());
    for (dev.kpssos.platform.examcatalog.ExamVersionSection s : ordered) {
      ExamVersionSection section = new ExamVersionSection();
      section.setCurriculumSubjectId(s.curriculumSubjectId().toString());
      section.setQuestionCount(s.questionCount());
      section.setCategoryGroup(s.categoryGroup());
      section.setOrder(s.order());
      sections.add(section);
    }
    out.setSections(List.copyOf(sections));
    GetExamVersionResponse response = new GetExamVersionResponse();
    response.setExamVersion(out);
    return response;
  }
}
