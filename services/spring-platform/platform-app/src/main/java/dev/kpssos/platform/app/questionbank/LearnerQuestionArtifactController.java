package dev.kpssos.platform.app.questionbank;

import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.UnavailableException;
import dev.kpssos.platform.foundation.error.ValidationException;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * The ONE internal transport of {@code questionBank.getLearnerQuestionArtifact} v1 (WAVE6_EXECUTION_BRIEF §2 T3, §4
 * W6-T): a thin, GET-only adapter in the application module (the Question Bank module keeps its no-controller rule). It
 * authenticates and parses; the owner read is {@link PublishedLearnerArtifactReader}.
 *
 * <p>{@code GET /v1/internal/question-bank/question-versions/{questionVersionId}/learner-artifact} — internal, Stage-1
 * workload-authenticated, and only for the allowlisted content-api caller ({@link LearnerArtifactCallerPolicy}). OFF BY
 * DEFAULT: the route exists only when {@value LearnerQuestionArtifactRouteConfiguration#ENABLED_PROPERTY}{@code =true}
 * (otherwise an ordinary 404). Learner question artifacts stay SERVER-ONLY in Wave 6 (D-W6-13): this route feeds the
 * content-api materializer's {@code secure/} store, never a public route. Attempt snapshots and secure grading artifacts
 * are NOT exposed (Wave 9).
 *
 * <p>Order matters: the caller is authorized BEFORE the path id is looked at. The id is the only input. A successful
 * answer carries {@code Cache-Control: no-store}.
 *
 * <p>Answers: 200 the contract response; 400 the id is not a lowercase canonical UUID (a VALIDATION failure, not a
 * contract code); 403 {@code FORBIDDEN} any caller but content-api; 404 {@code NOT_FOUND} no published QuestionVersion with
 * that id; a stored row that fails its own verification is refused (fail closed, generic 500, nothing served); 503 the
 * Question Bank datastore is not usable right now.
 */
@RestController
@ConditionalOnBooleanProperty(name = LearnerQuestionArtifactRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class LearnerQuestionArtifactController {

  /** The one bound route of the contract (see {@code x-contract.transport}). */
  public static final String PATH = "/v1/internal/question-bank/question-versions/{questionVersionId}/learner-artifact";

  /** The contract's {@code QuestionBankLowerUuid}. */
  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  private final LearnerArtifactCallerPolicy callers;
  private final PublishedLearnerArtifactReader reader;

  public LearnerQuestionArtifactController(Authorization authorization, PublishedLearnerArtifactReader reader) {
    this.callers = new LearnerArtifactCallerPolicy(authorization);
    this.reader = reader;
  }

  @GetMapping(PATH)
  public ResponseEntity<Map<String, Object>> learnerArtifact(@PathVariable("questionVersionId") String questionVersionId) {
    callers.require(); // 403 for anything but the allowlisted content-api workload — BEFORE the id is looked at
    if (questionVersionId == null || !LOWER_UUID.matcher(questionVersionId).matches()) {
      throw new ValidationException("questionVersionId must be a lowercase UUID");
    }
    Map<String, Object> response;
    try {
      response =
          reader
              .find(UUID.fromString(questionVersionId))
              .orElseThrow(() -> new NotFoundException("No published question version with that id."));
    } catch (DataAccessException unavailable) {
      throw new UnavailableException("The Question Bank datastore is not available.");
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(response);
  }
}
