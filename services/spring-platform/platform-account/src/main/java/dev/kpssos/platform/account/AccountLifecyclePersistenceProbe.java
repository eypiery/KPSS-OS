package dev.kpssos.platform.account;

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
 * A cheap, BOUNDED probe of the Account Lifecycle datastore that proves the persistence is
 * actually <b>usable</b> by the context's own runtime credential — not merely that a session
 * can be opened (Wave 2 W2-B — W2_B_READINESS_SEMANTICS_CONFLICT).
 *
 * <p>It runs one query, through the runtime datasource, that resolves and reads both
 * authoritative objects — schema-qualified to {@code account_lifecycle.*} (the context is
 * immutably bound to that schema; a read must never resolve against a decoy elsewhere). That
 * fails — and readiness goes down while liveness stays up — when:
 *
 * <ul>
 *   <li>the datastore is unreachable / credentials are invalid;
 *   <li>the {@code account_lifecycle} schema is absent;
 *   <li>either {@code account_standing} / {@code account_standing_transition} is absent;
 *   <li>the runtime role lacks {@code SELECT} on either table;
 *   <li>the query exceeds its bound.
 * </ul>
 *
 * <p>Bounded by a 2 s statement query-timeout on top of the datasource's finite pool
 * acquisition + socket read bounds. Observed through the EXISTING foundation OpenTelemetry
 * SDK (§O4): one counter ({@code account_lifecycle.persistence.probe}) whose only label is a
 * bounded {@code outcome} ∈ {@code {ok, unreachable}} (§O11) — NEVER a {@code user_id}, raw
 * UUID or {@code status_version}. A state change is also a canonical §O6 structured-log line.
 */
public class AccountLifecyclePersistenceProbe {

  /**
   * Resolves + reads both authoritative objects, schema-qualified, exercising the schema, the
   * tables and the runtime {@code SELECT} grant; always returns exactly one row so a healthy
   * datastore is unambiguous.
   */
  private static final String PROBE_SQL =
      "SELECT (EXISTS (SELECT 1 FROM account_lifecycle.account_standing))::int"
          + " + (EXISTS (SELECT 1 FROM account_lifecycle.account_standing_transition))::int";

  private final ContextBoundDataSource dataSource;
  private final JdbcTemplate probeJdbc;
  private final StructuredLogger log;
  private final LongCounter probeCounter;
  private final AtomicReference<Boolean> lastHealthy = new AtomicReference<>(null);

  public AccountLifecyclePersistenceProbe(
      ContextBoundDataSource dataSource, StructuredLogger log, OpenTelemetry openTelemetry) {
    this.dataSource = dataSource;
    this.probeJdbc = new JdbcTemplate(dataSource.dataSource());
    this.probeJdbc.setQueryTimeout(2); // seconds — bounded readiness, never a request path
    this.log = log;
    this.probeCounter =
        openTelemetry
            .getMeter("dev.kpssos.platform.account")
            .counterBuilder("account_lifecycle.persistence.probe")
            .setDescription("Account Lifecycle datastore readiness probe, split by bounded outcome")
            .build();
  }

  /** True iff the Account Lifecycle schema + tables are readable via the context's own bounded role. */
  public boolean probe() {
    boolean healthy;
    try {
      Integer resolved = probeJdbc.queryForObject(PROBE_SQL, Integer.class);
      healthy = resolved != null;
    } catch (RuntimeException unusable) {
      // connected-but-unusable (missing schema/table, revoked SELECT, wrong schema) OR a hard
      // outage — either way the datastore is not usable and readiness must go down.
      healthy = false;
    }

    probeCounter.add(
        1, Attributes.of(AttributeKey.stringKey("outcome"), healthy ? "ok" : "unreachable"));

    Boolean previous = lastHealthy.getAndSet(healthy);
    if (previous == null || previous != healthy) {
      if (healthy) {
        log.info(
            "account.persistence.ready",
            "Account Lifecycle datastore usable",
            Map.of("schema", dataSource.schema()));
      } else {
        log.warn(
            "account.persistence.unreachable",
            "Account Lifecycle datastore not usable",
            Map.of("schema", dataSource.schema()));
      }
    }
    return healthy;
  }
}
