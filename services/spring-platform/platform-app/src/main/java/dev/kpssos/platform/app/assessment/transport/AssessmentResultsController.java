package dev.kpssos.platform.app.assessment.transport;

import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.UnavailableException;
import dev.kpssos.platform.foundation.error.ValidationException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Internal transport of stored Assessment results (WAVE9_EXECUTION_BRIEF §2 T9 / T10, §4 W9-P, D-W9-11). OFF BY
 * DEFAULT: active only when {@value ResultsRouteConfiguration#ENABLED_PROPERTY}{@code =true}.
 *
 * <p>{@code GET /v1/internal/assessment/results} — authorizes the {@code core} BFF workload (403) → verifies the
 * delegated end user's JWT (401) → rejects any query parameter or body (400). Returns ONLY the verified token {@code
 * sub}'s stored results ({@code SPRING_ATTEMPT} and {@code MIGRATION_BASELINE}) as W9-C {@code HistoricalResultView}
 * objects under {@value #RESULTS_FIELD}, with {@code Cache-Control: no-store}.
 */
@RestController
@ConditionalOnBooleanProperty(name = ResultsRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class AssessmentResultsController {

  public static final String PATH = "/v1/internal/assessment/results";
  public static final String RESULTS_FIELD = "results";

  private final AssessmentCallerPolicy callers;
  private final AssessmentResultsReader reader;

  public AssessmentResultsController(
      Authorization authorization, JwksUserVerifier userVerifier, AssessmentResultsReader reader) {
    this.callers = new AssessmentCallerPolicy(authorization, userVerifier);
    this.reader = Objects.requireNonNull(reader, "reader");
  }

  @GetMapping(PATH)
  public ResponseEntity<Map<String, Object>> results(HttpServletRequest request) {
    UserPrincipal user = callers.requireBffWithDelegatedUser(request);
    requireExactlyEmpty(request);
    List<Map<String, Object>> items;
    try {
      items = reader.listForUser(user.userId());
    } catch (DataAccessException | TransactionException unavailable) {
      throw new UnavailableException("The Assessment datastore is not available.");
    }
    Map<String, Object> body = new LinkedHashMap<>();
    body.put(RESULTS_FIELD, items);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(AssessmentLearnerSafety.requireLearnerSafe(body));
  }

  private static void requireExactlyEmpty(HttpServletRequest request) {
    String queryString = request.getQueryString();
    if (queryString != null && !queryString.isEmpty()) {
      throw new ValidationException("the request must be empty");
    }
    if (request.getContentLengthLong() > 0 || request.getHeader("transfer-encoding") != null) {
      throw new ValidationException("the request must be empty");
    }
  }
}
