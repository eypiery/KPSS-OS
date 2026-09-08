package dev.kpssos.platform.foundation.health;

import dev.kpssos.platform.foundation.FoundationProperties;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /health/live} + {@code GET /health/ready} — parity with
 * {@code @kpss/service-core/health} ({@code HealthCheckManager}).
 *
 * <ul>
 *   <li><b>Liveness</b> = the process / application loop is alive. It does NOT fail merely
 *       because the DB or a JWKS endpoint is temporarily down (§DP27).
 *   <li><b>Readiness</b> = every foundation prerequisite needed to serve requests is
 *       usable (DB connectivity, migration state, required auth configuration). It returns
 *       503 when a prerequisite is unavailable and never leaks a URL, credential or stack.
 * </ul>
 */
@RestController
public class HealthController {

  private final FoundationProperties properties;
  private final ReadinessRegistry readiness;
  private final Instant startedAt = Instant.now();

  public HealthController(FoundationProperties properties, ReadinessRegistry readiness) {
    this.properties = properties;
    this.readiness = readiness;
  }

  @GetMapping("/health/live")
  public ResponseEntity<Map<String, Object>> live() {
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("status", "ok");
    body.put("service", properties.serviceName());
    body.put("runtime", "spring");
    body.put("timestamp", Instant.now().toString());
    body.put("uptimeSeconds", Duration.between(startedAt, Instant.now()).toSeconds());
    return ResponseEntity.ok(body);
  }

  @GetMapping("/health/ready")
  public ResponseEntity<Map<String, Object>> ready() {
    ReadinessRegistry.Report report = readiness.evaluate();
    Map<String, Object> body = new LinkedHashMap<>();
    body.put("status", report.ready() ? "ok" : "unhealthy");
    body.put("service", properties.serviceName());
    body.put("runtime", "spring");
    body.put("timestamp", Instant.now().toString());
    body.put("uptimeSeconds", Duration.between(startedAt, Instant.now()).toSeconds());
    body.put("checks", report.checks());
    return ResponseEntity.status(report.ready() ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
        .body(body);
  }
}
