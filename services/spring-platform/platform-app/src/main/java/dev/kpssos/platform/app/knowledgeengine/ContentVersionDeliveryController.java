package dev.kpssos.platform.app.knowledgeengine;

import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ApiError;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.UnavailableException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.foundation.http.PlatformHeaders;
import dev.kpssos.platform.foundation.http.RequestContextHolder;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.Delivered;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.Held;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.IntegrityFailure;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.NotFound;
import java.time.Instant;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.TransactionException;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

/**
 * The ONE internal transport of {@code knowledgeEngine.getContentVersionDelivery} v1 (WAVE6_EXECUTION_BRIEF §2 T3, §4
 * W6-S): a thin, GET-only adapter in the application module (the Knowledge Engine module keeps its no-controller rule —
 * the owner query lives in {@code knowledgeengine.delivery}). It authenticates and parses; it decides nothing about
 * delivery.
 *
 * <p>{@code GET /v1/internal/knowledge-engine/content-versions/{contentVersionId}/delivery} — internal, Stage-1
 * workload-authenticated, and only for the allowlisted content-api caller ({@link ContentDeliveryCallerPolicy}). OFF BY
 * DEFAULT: the route exists only when {@value ContentVersionDeliveryRouteConfiguration#ENABLED_PROPERTY}{@code =true}
 * (otherwise an ordinary 404).
 *
 * <p>Order matters: the caller is authorized BEFORE the path id is looked at, so an unauthorized caller learns nothing —
 * not even whether the id is well-formed. The id is the only input. Every answer carries {@code Cache-Control: no-store}.
 *
 * <p>Answers (canonical error envelope, contract failure codes as the stable {@code code}):
 *
 * <ul>
 *   <li>200 — the contract response {@code KeGetContentVersionDeliveryResponse};
 *   <li>400 — the id is not a lowercase canonical UUID (a VALIDATION failure, not a contract code);
 *   <li>403 {@code FORBIDDEN} — any caller but content-api;
 *   <li>404 {@code NOT_FOUND} — no ContentVersion with that id;
 *   <li>422 {@code NOT_DELIVERABLE} — the {@code ke-delivery-v1} projection holds it; {@code details.reason} is the stable
 *       W6-K reason name (never a body value);
 *   <li>500 {@code INTEGRITY_FAILURE} — the stored row does not verify (fail closed, logged at ERROR, nothing served);
 *   <li>503 {@code SERVICE_UNAVAILABLE} — the Knowledge Engine datastore is not usable right now (a {@code
 *       DataAccessException} or a {@code TransactionException} from the reader's read-only transaction).
 * </ul>
 */
@RestController
@ConditionalOnBooleanProperty(name = ContentVersionDeliveryRouteConfiguration.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class ContentVersionDeliveryController {

  /** The one bound route of the contract (see {@code x-contract.transport}). */
  public static final String PATH = "/v1/internal/knowledge-engine/content-versions/{contentVersionId}/delivery";

  /** The contract failure code of a held ContentVersion. */
  public static final String NOT_DELIVERABLE = "NOT_DELIVERABLE";

  /** The contract failure code of a stored row that does not verify. */
  public static final String INTEGRITY_FAILURE = "INTEGRITY_FAILURE";

  /** The contract's {@code KeLowerUuid}. */
  private static final Pattern LOWER_UUID = Pattern.compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

  private final ContentDeliveryCallerPolicy callers;
  private final ContentVersionDeliveryQueryService query;
  private final StructuredLogger log;

  public ContentVersionDeliveryController(Authorization authorization, ContentVersionDeliveryQueryService query, StructuredLogger log) {
    this.callers = new ContentDeliveryCallerPolicy(authorization);
    this.query = query;
    this.log = log;
  }

  @GetMapping(PATH)
  public ResponseEntity<Object> delivery(@PathVariable("contentVersionId") String contentVersionId) {
    callers.require(); // 403 for anything but the allowlisted content-api workload — BEFORE the id is looked at
    if (contentVersionId == null || !LOWER_UUID.matcher(contentVersionId).matches()) {
      throw new ValidationException("contentVersionId must be a lowercase UUID");
    }
    ContentVersionDeliveryQueryService.Result result;
    try {
      result = query.deliver(contentVersionId);
    } catch (DataAccessException | TransactionException unavailable) {
      // The reader runs every snapshot in its own read-only transaction: a datastore that cannot hand out a connection
      // fails in the transaction manager's doBegin (CannotCreateTransactionException) or on commit/rollback
      // (TransactionSystemException) — TransactionExceptions, not DataAccessExceptions — and is the same outage.
      throw new UnavailableException("The Knowledge Engine datastore is not available.");
    }
    return switch (result) {
      case Delivered delivered -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(delivered.response());
      case NotFound ignored -> throw new NotFoundException("No content version with that id.");
      case Held held ->
          failure(
              HttpStatus.UNPROCESSABLE_ENTITY,
              NOT_DELIVERABLE,
              ErrorCategory.CONFLICT,
              "The content version is not deliverable.",
              Map.of("reason", held.reason().name()));
      case IntegrityFailure failure -> {
        log.error(
            "knowledge_engine.delivery.integrity_failure",
            "a stored content version does not verify; nothing was served",
            null,
            Map.of("code", INTEGRITY_FAILURE, "contentVersionId", contentVersionId, "detail", failure.detail()));
        yield failure(HttpStatus.INTERNAL_SERVER_ERROR, INTEGRITY_FAILURE, ErrorCategory.INTERNAL, "The content version failed its integrity check.", null);
      }
    };
  }

  private static ResponseEntity<Object> failure(
      HttpStatus status, String code, ErrorCategory category, String message, Map<String, Object> details) {
    String requestId = RequestContextHolder.currentRequestId();
    ApiError body = new ApiError(code, category.name(), message, requestId, Instant.now().toString(), details);
    return ResponseEntity.status(status)
        .cacheControl(CacheControl.noStore())
        .header(PlatformHeaders.REQUEST_ID, requestId)
        .body(body);
  }
}
