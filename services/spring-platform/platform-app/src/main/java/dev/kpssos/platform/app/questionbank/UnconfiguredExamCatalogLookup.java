package dev.kpssos.platform.app.questionbank;

import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import dev.kpssos.platform.questionbank.application.ExamVersionLookup;
import java.util.Optional;

/**
 * The FAIL-CLOSED {@link ExamVersionLookup} used when the Exam Catalog context is not wired in this process (W5-W). No
 * exam version is published here, so none is known: every exam mapping is refused by the authoring service with {@code
 * EXAM_MAPPING_INVALID}; a draft without exam mappings is unaffected. It never invents or caches a version.
 */
public final class UnconfiguredExamCatalogLookup implements ExamVersionLookup {

  @Override
  public Optional<GetExamVersionResponse> getExamVersion(GetExamVersionRequest request) {
    return Optional.empty();
  }
}
