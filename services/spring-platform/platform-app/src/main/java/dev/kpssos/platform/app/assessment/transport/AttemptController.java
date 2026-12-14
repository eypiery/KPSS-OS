package dev.kpssos.platform.app.assessment.transport;

import dev.kpssos.platform.app.assessment.transport.AttemptRoutesConfiguration.AttemptEngineGateway;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptResult;
import dev.kpssos.platform.assessment.application.AttemptModel.AttemptView;
import dev.kpssos.platform.assessment.application.AttemptRefusedException;
import dev.kpssos.platform.assessment.application.AttemptService;
import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.UnavailableException;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Internal transport of the Spring Assessment attempt engine (WAVE9_EXECUTION_BRIEF §2 T9 / T10, §4 W9-P; D-W9-6,
 * D-W9-7, D-W9-8). OFF BY DEFAULT: active only when {@value AttemptRoutesConfiguration#ENABLED_PROPERTY}{@code =true}.
 *
 * <ul>
 *   <li>{@code POST /v1/internal/assessment/attempts} — start an attempt over pinned question versions;
 *   <li>{@code PUT /v1/internal/assessment/attempts/{id}/answers/{questionVersionId}} — record or replace an answer
 *       while {@code STARTED} ({@code 409} after submit);
 *   <li>{@code POST /v1/internal/assessment/attempts/{id}/submit} — deterministic server-side grading (idempotent);
 *   <li>{@code GET /v1/internal/assessment/attempts/{id}} — read the learner's own attempt view.
 * </ul>
 *
 * <p>Order matters on every handler: authorize {@code core} BFF workload (403) → verify delegated user JWT (401) → parse
 * path/body (400). Every response carries {@code Cache-Control: no-store} and learner-safe views only (never a key,
 * rubric, rationale, or per-question outcome).
 */
@RestController
@ConditionalOnBooleanProperty(name = AttemptRoutesConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class AttemptController {

  public static final String BASE_PATH = "/v1/internal/assessment/attempts";
  public static final String ATTEMPT_PATH = BASE_PATH + "/{id}";
  public static final String ANSWER_PATH = ATTEMPT_PATH + "/answers/{questionVersionId}";
  public static final String SUBMIT_PATH = ATTEMPT_PATH + "/submit";

  private final AssessmentCallerPolicy callers;
  private final AttemptService attempts;
  private final AttemptWireMapper wire;

  @Autowired
  public AttemptController(
      Authorization authorization, JwksUserVerifier userVerifier, AttemptEngineGateway gateway, AttemptWireMapper wire) {
    this(authorization, userVerifier, Objects.requireNonNull(gateway, "gateway").service(), wire);
  }

  AttemptController(
      Authorization authorization, JwksUserVerifier userVerifier, AttemptService attempts, AttemptWireMapper wire) {
    this.callers = new AssessmentCallerPolicy(authorization, userVerifier);
    this.attempts = Objects.requireNonNull(attempts, "attempts");
    this.wire = Objects.requireNonNull(wire, "wire");
  }

  @PostMapping(BASE_PATH)
  public ResponseEntity<Map<String, Object>> start(HttpServletRequest request) {
    UserPrincipal user = callers.requireBffWithDelegatedUser(request);
    List<UUID> questionVersionIds = wire.parseStartAttemptRequest(request);
    AttemptView view;
    try {
      view = attempts.start(user.userId(), questionVersionIds);
    } catch (AttemptRefusedException refused) {
      throw AttemptWireMapper.mapRefusal(refused);
    } catch (DataAccessException | TransactionException unavailable) {
      throw new UnavailableException("The Assessment datastore is not available.");
    }
    return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(wire.toLearnerAttemptView(view));
  }

  @PutMapping(ANSWER_PATH)
  public ResponseEntity<Map<String, Object>> recordAnswer(
      @PathVariable("id") String id,
      @PathVariable("questionVersionId") String questionVersionId,
      HttpServletRequest request) {
    UserPrincipal user = callers.requireBffWithDelegatedUser(request);
    UUID attemptId = wire.parseLowerUuid(id, "id");
    UUID questionId = wire.parseLowerUuid(questionVersionId, "questionVersionId");
    UUID selectedOptionId = wire.parseRecordAnswerRequest(request);
    AttemptView view;
    try {
      view = attempts.recordAnswer(user.userId(), attemptId, questionId, selectedOptionId);
    } catch (AttemptRefusedException refused) {
      throw AttemptWireMapper.mapRefusal(refused);
    } catch (DataAccessException | TransactionException unavailable) {
      throw new UnavailableException("The Assessment datastore is not available.");
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(wire.toLearnerAttemptView(view));
  }

  @PostMapping(SUBMIT_PATH)
  public ResponseEntity<Map<String, Object>> submit(@PathVariable("id") String id, HttpServletRequest request) {
    UserPrincipal user = callers.requireBffWithDelegatedUser(request);
    wire.requireExactlyEmpty(request);
    UUID attemptId = wire.parseLowerUuid(id, "id");
    AttemptResult result;
    try {
      result = attempts.submit(user.userId(), attemptId);
    } catch (AttemptRefusedException refused) {
      throw AttemptWireMapper.mapRefusal(refused);
    } catch (DataAccessException | TransactionException unavailable) {
      throw new UnavailableException("The Assessment datastore is not available.");
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(wire.toLearnerResultView(result));
  }

  @GetMapping(ATTEMPT_PATH)
  public ResponseEntity<Map<String, Object>> get(@PathVariable("id") String id, HttpServletRequest request) {
    UserPrincipal user = callers.requireBffWithDelegatedUser(request);
    wire.requireExactlyEmpty(request);
    UUID attemptId = wire.parseLowerUuid(id, "id");
    AttemptView view;
    try {
      view = attempts.get(user.userId(), attemptId);
    } catch (AttemptRefusedException refused) {
      throw AttemptWireMapper.mapRefusal(refused);
    } catch (DataAccessException | TransactionException unavailable) {
      throw new UnavailableException("The Assessment datastore is not available.");
    }
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(wire.toLearnerAttemptView(view));
  }
}
