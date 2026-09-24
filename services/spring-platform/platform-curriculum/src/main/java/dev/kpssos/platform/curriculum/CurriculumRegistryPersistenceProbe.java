package dev.kpssos.platform.curriculum;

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
 * A cheap, BOUNDED probe of the Curriculum Registry datastore that proves the persistence is
 * actually usable by the context's own runtime credential — mirrors {@code
 * AccountLifecyclePersistenceProbe}'s discipline.
 *
 * <p>Bounded by a 2 s statement query-timeout. Observed through the EXISTING foundation
 * OpenTelemetry SDK: one counter ({@code curriculum_registry.persistence.probe}) whose only
 * label is a bounded {@code outcome} ∈ {@code {ok, unreachable}} — never a curriculum id.
 */
public class CurriculumRegistryPersistenceProbe {

  private static final String PROBE_SQL =
      "SELECT (EXISTS (SELECT 1 FROM curriculum_registry.curriculum_version LIMIT 1) OR true)::int";

  private final ContextBoundDataSource dataSource;
  private final JdbcTemplate probeJdbc;
  private final StructuredLogger log;
  private final LongCounter probeCounter;
  private final AtomicReference<Boolean> lastHealthy = new AtomicReference<>(null);

  public CurriculumRegistryPersistenceProbe(
      ContextBoundDataSource dataSource, StructuredLogger log, OpenTelemetry openTelemetry) {
    this.dataSource = dataSource;
    this.probeJdbc = new JdbcTemplate(dataSource.dataSource());
    this.probeJdbc.setQueryTimeout(2);
    this.log = log;
    this.probeCounter =
        openTelemetry
            .getMeter("dev.kpssos.platform.curriculum")
            .counterBuilder("curriculum_registry.persistence.probe")
            .setDescription("Curriculum Registry datastore readiness probe, split by bounded outcome")
            .build();
  }

  /** True iff the Curriculum Registry schema + tables are readable via the context's own bounded role. */
  public boolean probe() {
    boolean healthy;
    try {
      Integer resolved = probeJdbc.queryForObject(PROBE_SQL, Integer.class);
      healthy = resolved != null;
    } catch (RuntimeException unusable) {
      healthy = false;
    }

    probeCounter.add(
        1, Attributes.of(AttributeKey.stringKey("outcome"), healthy ? "ok" : "unreachable"));

    Boolean previous = lastHealthy.getAndSet(healthy);
    if (previous == null || previous != healthy) {
      if (healthy) {
        log.info(
            "curriculum.persistence.ready",
            "Curriculum Registry datastore usable",
            Map.of("schema", dataSource.schema()));
      } else {
        log.warn(
            "curriculum.persistence.unreachable",
            "Curriculum Registry datastore not usable",
            Map.of("schema", dataSource.schema()));
      }
    }
    return healthy;
  }
}
