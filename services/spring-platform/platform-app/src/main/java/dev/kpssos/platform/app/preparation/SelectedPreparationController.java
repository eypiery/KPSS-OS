package dev.kpssos.platform.app.preparation;

import dev.kpssos.contracts.generated.GetSelectedPreparationResponse;
import dev.kpssos.platform.foundation.auth.JwksUserVerifier;
import dev.kpssos.platform.foundation.auth.UserPrincipal;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.UnauthenticatedException;
import dev.kpssos.platform.foundation.error.ValidationException;
import dev.kpssos.platform.preparation.SelectedPreparationQuery;
import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The ONE internal transport of {@code preparation.getSelectedPreparation} (W3-F contract; Wave 3 gap S3): a thin,
 * GET-only adapter in the application module (the {@code platform-preparation} no-controller rule is unchanged — the
 * domain query lives there). It authenticates and parses; it decides nothing about Preparation.
 *
 * <p>{@code GET /v1/internal/preparation/selected} — BOTH of these must hold, in this order:
 *
 * <ol>
 *   <li>the caller is the allowlisted BFF workload (Stage-1 {@code x-service-caller} / {@code x-service-auth}) —
 *       anything else is {@code 403} ({@link SelectedPreparationCallerPolicy});
 *   <li>the request carries the DELEGATED end user's own Supabase JWT ({@code Authorization: Bearer}), which this
 *       resource owner verifies directly against the JWKS (§SEC12 "direct end-user token verification by the
 *       resource owner"; no plain {@code x-user-id}, no blind multi-hop forwarding). Missing or invalid → {@code 401}.
 * </ol>
 *
 * <p>The subject of the query is ONLY the verified token's {@code sub}. The contract request is EXACTLY EMPTY: any query
 * parameter or request body is a {@code 400}, so no client-controlled selector (user id, preparation id, …) can exist.
 * A user with no resolvable selection gets the typed {@code NO_SELECTED_PREPARATION} → {@code 404}, never a fallback.
 * The selected pointer is UI convenience routing state: the answer is not authorization to act on the Preparation.
 *
 * <p>The route exists only when BOTH the Preparation context is wired AND the explicit opt-in flag
 * {@value #ENABLED_PROPERTY}{@code =true} (env {@code KPSS_PLATFORM_PREPARATION_SELECTED_ROUTE_ENABLED}) is set; otherwise it
 * is an ordinary 404. The flag is OFF by default because the contract {@code preparation.get-selected-preparation.v1.json}
 * still declares its transport {@code NOT BOUND}: binding it is the open owner decision {@code W3-OWN-4}
 * ({@code WAVE3_CLOSURE.md}). Until that decision, the route is a local / test opt-in only, never a default surface.
 */
@RestController
@ConditionalOnProperty(prefix = "kpss.platform.preparation.datasource", name = "jdbc-url")
@ConditionalOnBooleanProperty(name = SelectedPreparationController.ENABLED_PROPERTY, havingValue = true, matchIfMissing = false)
public class SelectedPreparationController {

  /** The one bound route of the contract. */
  public static final String PATH = "/v1/internal/preparation/selected";

  /** The explicit opt-in flag (default OFF) until the contract transport is bound (owner action {@code W3-OWN-4}). */
  public static final String ENABLED_PROPERTY = "kpss.platform.preparation.selected-route.enabled";

  private final SelectedPreparationCallerPolicy callers;
  private final JwksUserVerifier userVerifier;
  private final SelectedPreparationQuery query;

  public SelectedPreparationController(Authorization authorization, JwksUserVerifier userVerifier, SelectedPreparationQuery query) {
    this.callers = new SelectedPreparationCallerPolicy(authorization);
    this.userVerifier = userVerifier;
    this.query = query;
  }

  @GetMapping(PATH)
  public ResponseEntity<Map<String, Object>> selected(HttpServletRequest request) {
    callers.require(); // 403 for anything but the allowlisted BFF workload — before anything else is looked at
    UserPrincipal delegated = delegatedUser(request); // 401 unless the delegated user's own token verifies
    requireExactlyEmpty(request); // 400 for any selector-shaped input
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(toWire(query.execute(delegated.userId())));
  }

  private UserPrincipal delegatedUser(HttpServletRequest request) {
    String authorization = request.getHeader("authorization");
    if (authorization == null || !authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
      throw new UnauthenticatedException("a delegated end-user token is required");
    }
    return userVerifier.verify(authorization.substring(7).trim());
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

  /** The contract's wire form: {@code {preparation: {...}}}, the origin as its wire literal. */
  static Map<String, Object> toWire(GetSelectedPreparationResponse response) {
    dev.kpssos.contracts.generated.Preparation p = response.getPreparation();
    Map<String, Object> preparation = new LinkedHashMap<>();
    preparation.put("id", p.getId());
    preparation.put("userId", p.getUserId());
    preparation.put("examVersionId", p.getExamVersionId());
    preparation.put("curriculumVersionId", p.getCurriculumVersionId());
    preparation.put("origin", p.getOrigin().wireValue());
    preparation.put("createdAt", p.getCreatedAt());
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("preparation", preparation);
    return body;
  }
}
