package dev.kpssos.platform.app.probe;

import dev.kpssos.platform.foundation.auth.Principal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ConflictException;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import dev.kpssos.platform.foundation.error.NotFoundException;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.error.UnavailableException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.foundation.idempotency.IdempotencyKey;
import dev.kpssos.platform.foundation.idempotency.IdempotencyOutcome;
import dev.kpssos.platform.foundation.idempotency.IdempotencyStore;
import dev.kpssos.platform.foundation.idempotency.RequestFingerprint;
import dev.kpssos.platform.foundation.logging.StructuredLogger;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Conditional;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * A NON-PRODUCTION probe surface. It is instantiated ONLY when the probe flag is true AND
 * the environment is on the strict non-production allowlist ({@link ProbeEnabledCondition})
 * — a {@code production} (or unknown / misspelled) environment cannot expose it even with
 * the flag set. It exists purely so the JWKS user auth, Stage-1 workload auth,
 * deny-by-default + resource-owner primitives, the error taxonomy and the Idempotency-Key
 * convention can be exercised end to end without a business route. It discloses no auth
 * policy and no secret.
 */
@RestController
@RequestMapping("/probe")
@Conditional(ProbeEnabledCondition.class)
public class AuthProbeController {

  private final Authorization authorization;
  private final IdempotencyStore idempotencyStore;
  private final StructuredLogger log;

  public AuthProbeController(
      Authorization authorization, IdempotencyStore idempotencyStore, StructuredLogger log) {
    this.authorization = authorization;
    this.idempotencyStore = idempotencyStore;
    this.log = log;
  }

  /** Logs the given map through the real structured logger — proves emitted-log redaction. */
  @PostMapping("/log-canary")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void logCanary(@RequestBody Map<String, Object> fields) {
    log.info("probe.log_canary", "probe log canary", fields);
  }

  /** Requires any authenticated principal (deny-by-default). */
  @GetMapping("/whoami")
  public Map<String, Object> whoami() {
    Principal principal = authorization.requireAuthenticated();
    return Map.of("kind", principal.kind().name(), "reference", principal.reference());
  }

  /** Requires an authenticated end user. */
  @GetMapping("/me")
  public Map<String, Object> me() {
    var user = authorization.requireUser();
    return Map.of("userId", user.userId().toString(), "role", user.role());
  }

  /** Resource-owner primitive: only the verified owner may read {userId}'s resource. */
  @GetMapping("/users/{userId}/resource")
  public Map<String, Object> ownedResource(@PathVariable String userId) {
    UUID claimedOwner;
    try {
      claimedOwner = UUID.fromString(userId);
    } catch (IllegalArgumentException notUuid) {
      throw new ValidationException("userId path segment must be a UUID");
    }
    var owner = authorization.requireResourceOwner(claimedOwner);
    return Map.of("ownerUserId", owner.userId().toString(), "access", "granted");
  }

  /** Requires an authenticated internal workload caller (M9.5 Stage 1). */
  @GetMapping("/internal/ping")
  public Map<String, Object> internalPing() {
    var service = authorization.requireWorkload();
    return Map.of("callerId", service.callerId(), "pong", true);
  }

  /** Idempotency-Key convention: same key + same body -> same result; different body -> 409. */
  @PostMapping("/idempotent")
  public ResponseEntity<Map<String, Object>> idempotent(
      @RequestHeader(name = IdempotencyKey.HEADER, required = false) String idempotencyKeyHeader,
      @RequestBody(required = false) Map<String, Object> body) {

    IdempotencyKey key = IdempotencyKey.parse(idempotencyKeyHeader);
    String operation = "POST /probe/idempotent";
    RequestFingerprint fingerprint = RequestFingerprint.of(operation, body);

    IdempotencyOutcome outcome = idempotencyStore.begin(key, operation, fingerprint);
    if (outcome.kind() == IdempotencyOutcome.Kind.REPLAY) {
      return ResponseEntity.status(outcome.storedStatus()).body(Map.of("replayed", true, "result", outcome.storedBody()));
    }
    if (outcome.kind() == IdempotencyOutcome.Kind.IN_PROGRESS) {
      throw new ConflictException("A request with this Idempotency-Key is already being processed");
    }

    // NEW or RECLAIMED — this caller owns the reservation; complete it with ITS token.
    String result = UUID.randomUUID().toString();
    idempotencyStore.complete(key, operation, outcome.reservationToken(), 201, "\"" + result + "\"");
    return ResponseEntity.status(201).body(Map.of("replayed", false, "result", result));
  }

  /** Throws one representative error per category — proves the wire shape + status. */
  @GetMapping("/errors/{category}")
  public Map<String, Object> throwError(@PathVariable String category) {
    switch (category) {
      case "validation" -> throw new ValidationException("synthetic validation error");
      case "forbidden" -> throw new ForbiddenException("synthetic forbidden error");
      case "not-found" -> throw new NotFoundException("synthetic not-found error");
      case "conflict" -> throw new ConflictException("synthetic conflict error");
      case "unavailable" -> throw new UnavailableException("synthetic unavailable error");
      case "internal" -> throw new PlatformException(ErrorCategory.INTERNAL, "synthetic internal error");
      default -> throw new NotFoundException("unknown error category");
    }
  }
}
