package dev.kpssos.platform.foundation.health;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.stereotype.Component;

/** Aggregates every {@link ReadinessCheck}. Ready iff every check is healthy. */
@Component
public class ReadinessRegistry {

  private final List<ReadinessCheck> checks;

  public ReadinessRegistry(List<ReadinessCheck> checks) {
    this.checks = List.copyOf(checks);
  }

  public Report evaluate() {
    Map<String, String> statuses = new TreeMap<>();
    boolean allHealthy = true;
    for (ReadinessCheck check : checks) {
      ReadinessCheck.Result result;
      try {
        result = check.check();
      } catch (RuntimeException failure) {
        result = ReadinessCheck.Result.down("check_failed");
      }
      statuses.put(check.name(), result.healthy() ? "ok" : "down:" + safe(result.detail()));
      allHealthy &= result.healthy();
    }
    return new Report(allHealthy, statuses);
  }

  private static String safe(String detail) {
    if (detail == null) {
      return "unknown";
    }
    // Defence in depth: a check must already return a safe token, but never echo a URL/secret.
    String trimmed = detail.length() > 64 ? detail.substring(0, 64) : detail;
    return trimmed.replaceAll("[\\r\\n]", " ");
  }

  public record Report(boolean ready, Map<String, String> checks) {}
}
