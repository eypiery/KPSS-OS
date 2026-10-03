package dev.kpssos.platform.app.preparation;

import dev.kpssos.contracts.generated.GetMigratedBaselinePreparationResponse;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * The ONE internal transport of {@code preparation.getMigratedBaselinePreparation} (W4-C): a thin, GET-only adapter in the
 * application module (the {@code platform-preparation} no-controller architecture rule is unchanged — the domain query
 * lives there). It parses and authenticates; it decides nothing about Preparation.
 *
 * <p>{@code GET /v1/internal/preparation/migrated-baseline?userId=<uuid>} — internal, Stage-1 workload-authenticated, and
 * only for the allowlisted Read API caller ({@link MigratedBaselineCallerPolicy}). No browser, BFF or end-user principal can
 * reach it, and no create, select, list or mutation route exists beside it.
 *
 * <p>Order matters: the caller is authenticated and authorized BEFORE the {@code userId} is read, so an unauthorized caller
 * learns nothing — not even whether a malformed id would have been accepted. {@code userId} is the only input; nothing else
 * (no header, token claim or other query parameter) selects or alters the answer. The route exists only when the
 * Preparation context is wired ({@code kpss.platform.preparation.datasource.jdbc-url}); otherwise it is an ordinary 404.
 *
 * <p>Errors use the canonical envelope: {@code NO_MIGRATED_BASELINE_PREPARATION} → 404 (NOT_FOUND),
 * {@code MIGRATION_BASELINE_INTEGRITY_VIOLATION} → 409 (CONFLICT), a malformed {@code userId} → 400, auth → 403. Nothing
 * about the database or any other Preparation is ever exposed.
 */
@RestController
@ConditionalOnProperty(prefix = "kpss.platform.preparation.datasource", name = "jdbc-url")
public class MigratedBaselinePreparationController {

  /** The one bound route of the contract (see {@code x-contract.transport}). */
  public static final String PATH = "/v1/internal/preparation/migrated-baseline";

  /** Strict canonical UUID — {@link UUID#fromString} alone is lenient ("1-1-1-1-1" parses), so it is gated by this. */
  private static final Pattern STRICT_UUID =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private final MigratedBaselineCallerPolicy callers;
  private final MigratedBaselinePreparationQuery query;

  public MigratedBaselinePreparationController(Authorization authorization, MigratedBaselinePreparationQuery query) {
    this.callers = new MigratedBaselineCallerPolicy(authorization);
    this.query = query;
  }

  @GetMapping(PATH)
  public ResponseEntity<Map<String, Object>> migratedBaseline(@RequestParam(name = "userId", required = false) String userId) {
    callers.require(); // 403 for anything but the allowlisted Read API workload — BEFORE the input is looked at
    UUID learner = parse(userId);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(toWire(query.execute(learner)));
  }

  private static UUID parse(String raw) {
    if (raw == null || !STRICT_UUID.matcher(raw).matches()) {
      throw new ValidationException("userId must be a UUID");
    }
    return UUID.fromString(raw);
  }

  /** The contract's wire form: exactly the three declared fields, the origin as its wire literal (not the Java enum name). */
  static Map<String, Object> toWire(GetMigratedBaselinePreparationResponse response) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("userId", response.getUserId());
    body.put("preparationId", response.getPreparationId());
    body.put("origin", response.getOrigin().wireValue());
    return body;
  }
}
