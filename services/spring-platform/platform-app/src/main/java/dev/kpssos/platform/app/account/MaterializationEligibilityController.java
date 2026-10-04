package dev.kpssos.platform.app.account;

import dev.kpssos.contracts.generated.GetMaterializationEligibilityResponse;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.foundation.authz.Authorization;
import dev.kpssos.platform.foundation.error.ValidationException;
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
 * The ONE internal transport of {@code account.getMaterializationEligibility} (W4-G): a thin, GET-only adapter in the
 * application module (the {@code platform-account} no-controller architecture rule is unchanged — the domain query lives
 * there). It parses and authenticates; it decides nothing about Account Lifecycle.
 *
 * <p>{@code GET /v1/internal/account-lifecycle/materialization-eligibility?userId=<uuid>} — internal, Stage-1
 * workload-authenticated, and only for the allowlisted Read API caller ({@link MaterializationEligibilityCallerPolicy}). No
 * browser, BFF or end-user principal can reach it, and no create, standing, list or mutation route exists beside it.
 *
 * <p>Order matters: the caller is authenticated and authorized BEFORE the {@code userId} is read — and therefore before
 * the Account Lifecycle store is touched — so an unauthorized caller learns nothing, not even whether a malformed id would
 * have been accepted. {@code userId} is the only input; nothing else (no header, token claim or other query parameter)
 * selects or alters the answer. The route exists only when the Account Lifecycle context is wired
 * ({@code kpss.platform.account.datasource.jdbc-url}); otherwise it is an ordinary 404.
 *
 * <p>Errors use the canonical envelope: {@code MATERIALIZATION_NOT_ELIGIBLE} → 409 (CONFLICT),
 * {@code MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED} → 404 (NOT_FOUND), a malformed {@code userId} → 400, auth → 403.
 * The success body is exactly {@code {userId, eligible:true}}: no standing, no status version, no timestamp, no metadata.
 */
@RestController
@ConditionalOnProperty(prefix = "kpss.platform.account.datasource", name = "jdbc-url")
public class MaterializationEligibilityController {

  /** The one bound route of the contract (see {@code x-contract.transport}). */
  public static final String PATH = "/v1/internal/account-lifecycle/materialization-eligibility";

  /** Strict canonical UUID — {@link UUID#fromString} alone is lenient ("1-1-1-1-1" parses), so it is gated by this. */
  private static final Pattern STRICT_UUID =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private final MaterializationEligibilityCallerPolicy callers;
  private final MaterializationEligibilityQuery query;

  public MaterializationEligibilityController(Authorization authorization, MaterializationEligibilityQuery query) {
    this.callers = new MaterializationEligibilityCallerPolicy(authorization);
    this.query = query;
  }

  @GetMapping(PATH)
  public ResponseEntity<Map<String, Object>> materializationEligibility(@RequestParam(name = "userId", required = false) String userId) {
    callers.require(); // 403 for anything but the allowlisted Read API workload — BEFORE the input or the store is touched
    UUID learner = parse(userId);
    return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(toWire(query.execute(learner)));
  }

  private static UUID parse(String raw) {
    if (raw == null || !STRICT_UUID.matcher(raw).matches()) {
      throw new ValidationException("userId must be a UUID");
    }
    return UUID.fromString(raw);
  }

  /** The contract's wire form: exactly the two declared fields — the learner echo and the single positive fact. */
  static Map<String, Object> toWire(GetMaterializationEligibilityResponse response) {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("userId", response.getUserId());
    body.put("eligible", response.getEligible());
    return body;
  }
}
