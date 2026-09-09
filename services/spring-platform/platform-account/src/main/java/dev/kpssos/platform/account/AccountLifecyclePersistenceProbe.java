package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

/**
 * A bounded connectivity probe for the Account Lifecycle datastore, observed through the
 * EXISTING foundation OpenTelemetry SDK (§O4). It records one counter
 * ({@code account_lifecycle.persistence.probe}) whose only label is a bounded
 * {@code outcome} ∈ {@code {ok, unreachable}} (§O11) — NEVER a {@code user_id},
 * {@code account_id}, raw UUID or {@code status_version}. A state change is also emitted as a
 * canonical §O6 structured-log line.
 */
public class AccountLifecyclePersistenceProbe {

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;
  private final LongCounter probeCounter;
  private final AtomicReference<Boolean> lastHealthy = new AtomicReference<>(null);

  public AccountLifecyclePersistenceProbe(
      ContextBoundDataSource dataSource, StructuredLogger log, OpenTelemetry openTelemetry) {
    this.dataSource = dataSource;
    this.log = log;
    this.probeCounter =
        openTelemetry
            .getMeter("dev.kpssos.platform.account")
            .counterBuilder("account_lifecycle.persistence.probe")
            .setDescription("Account Lifecycle datastore readiness probe, split by bounded outcome")
            .build();
  }

  /** True iff the Account Lifecycle schema is reachable via the context's own bounded role. */
  public boolean probe() {
    boolean healthy = dataSource.ping();
    probeCounter.add(1, Attributes.of(io.opentelemetry.api.common.AttributeKey.stringKey("outcome"),
        healthy ? "ok" : "unreachable"));
    Boolean previous = lastHealthy.getAndSet(healthy);
    if (previous == null || previous != healthy) {
      if (healthy) {
        log.info("account.persistence.ready", "Account Lifecycle datastore reachable", Map.of("schema", dataSource.schema()));
      } else {
        log.warn(
            "account.persistence.unreachable",
            "Account Lifecycle datastore not reachable",
            Map.of("schema", dataSource.schema()));
      }
    }
    return healthy;
  }
}
