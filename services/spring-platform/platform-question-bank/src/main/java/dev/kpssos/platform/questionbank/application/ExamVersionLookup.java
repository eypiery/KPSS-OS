package dev.kpssos.platform.questionbank.application;

import dev.kpssos.contracts.generated.GetExamVersionRequest;
import dev.kpssos.contracts.generated.GetExamVersionResponse;
import java.util.Optional;

/**
 * Outbound port: the published {@code examCatalog.getExamVersion} v1 query (request field {@code
 * id}; brief C14). The Question Bank validates every exam mapping through it — it never reads the
 * {@code exam_catalog} schema and holds no foreign key into it (§M28 / §D1). Contract types only, so
 * the Question Bank depends on no Exam Catalog class.
 *
 * <p>The adapter is wired by the composition root (no transport is bound in Wave 5; an in-process
 * adapter over the Exam Catalog module or a fixture is supplied by the caller).
 */
public interface ExamVersionLookup {

  /** The published ExamVersion with {@code request.id}, or empty when there is none. */
  Optional<GetExamVersionResponse> getExamVersion(GetExamVersionRequest request);
}
