package dev.kpssos.platform.preparation;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A cheap, BOUNDED probe of the Preparation datastore that proves the persistence is actually
 * usable by the context's own runtime credential — mirrors {@code ExamCatalogPersistenceProbe}.
 */
public class PreparationPersistenceProbe {

  private static final String PROBE_SQL =
      "SELECT (EXISTS (SELECT 1 FROM preparation.preparation LIMIT 1) OR true)::int";

  private final ContextBoundDataSource dataSource;
  private final JdbcTemplate probeJdbc;
  private final StructuredLogger log;
  private final LongCounter probeCounter;
  private final AtomicReference<Boolean> lastHealthy = new AtomicReference<>(null);

  public PreparationPersistenceProbe(ContextBoundDataSource dataSource, StructuredLogger log, OpenTelemetry openTelemetry) {
    this.dataSource = dataSource;
    this.probeJdbc = new JdbcTemplate(dataSource.dataSource());
    this.probeJdbc.setQueryTimeout(2);
    this.log = log;
    this.probeCounter =
        openTelemetry
            .getMeter("dev.kpssos.platform.preparation")
            .counterBuilder("preparation.persistence.probe")
            .setDescription("Preparation datastore readiness probe, split by bounded outcome")
            .build();
  }

  /** True iff the Preparation schema + tables are readable via the context's own bounded role. */
  public boolean probe() {
    boolean healthy;
    try {
      Integer resolved = probeJdbc.queryForObject(PROBE_SQL, Integer.class);
      healthy = resolved != null;
    } catch (RuntimeException unusable) {
      healthy = false;
    }

    probeCounter.add(1, Attributes.of(AttributeKey.stringKey("outcome"), healthy ? "ok" : "unreachable"));

    Boolean previous = lastHealthy.getAndSet(healthy);
    if (previous == null || previous != healthy) {
      if (healthy) {
        log.info("preparation.persistence.ready", "Preparation datastore usable", Map.of("schema", dataSource.schema()));
      } else {
        log.warn("preparation.persistence.unreachable", "Preparation datastore not usable", Map.of("schema", dataSource.schema()));
      }
    }
    return healthy;
  }
}
