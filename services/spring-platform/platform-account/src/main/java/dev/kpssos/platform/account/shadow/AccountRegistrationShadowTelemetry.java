package dev.kpssos.platform.account.shadow;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Bounded W2-D observability through the EXISTING foundation OpenTelemetry SDK (§O4 / §O11).
 * Every label is a small closed set. NOTHING here carries an {@code event_id}, a
 * {@code user_id}, a raw UUID, a {@code correlation_id} / {@code causation_id}, a JWT, an
 * email, a payload, a raw error, or raw SQL. Structured logs carry counts + a safe
 * {@code schema} token only (§O6 / §O12).
 */
public final class AccountRegistrationShadowTelemetry {

  private static final AttributeKey<String> OUTCOME = AttributeKey.stringKey("outcome");
  private static final AttributeKey<String> REASON = AttributeKey.stringKey("reason");
  private static final AttributeKey<String> DISPOSITION = AttributeKey.stringKey("disposition");

  private final StructuredLogger log;
  private final LongCounter consumed;
  private final LongCounter rejected;
  private final LongCounter batches;
  private final LongCounter projectionEvents;

  public AccountRegistrationShadowTelemetry(OpenTelemetry openTelemetry, StructuredLogger log) {
    this.log = log;
    var meter = openTelemetry.getMeter("dev.kpssos.platform.account.shadow");
    this.consumed =
        meter
            .counterBuilder("account_lifecycle.registration_shadow.consumed")
            .setDescription("account.registered events consumed by the shadow consumer, by outcome")
            .build();
    this.rejected =
        meter
            .counterBuilder("account_lifecycle.registration_shadow.rejected")
            .setDescription("Backbone messages rejected by strict contract parsing, by reason")
            .build();
    this.batches =
        meter
            .counterBuilder("account_lifecycle.registration_shadow.batch")
            .setDescription("Shadow consumer drain passes, by bounded outcome")
            .build();
    this.projectionEvents =
        meter
            .counterBuilder("account_lifecycle.canary_projection.event")
            .setDescription("Local canary standing-projection events, by ordering disposition")
            .build();
  }

  /** {@code outcome ∈ {bootstrap_created, bootstrap_existing, duplicate}}. */
  void consumed(ShadowConsumeOutcome outcome) {
    consumed.add(1, Attributes.of(OUTCOME, outcome.wire()));
  }

  /** {@code reason} ∈ the bounded {@link RegistrationEventRejection.Reason} set. */
  void rejected(RegistrationEventRejection.Reason reason) {
    this.rejected.add(1, Attributes.of(REASON, reason.name().toLowerCase(java.util.Locale.ROOT)));
    log.warn(
        "account.registration_shadow.rejected",
        "Account Lifecycle registration shadow rejected a backbone message",
        Map.of("schema", "account_lifecycle", "reason", reason.name().toLowerCase(java.util.Locale.ROOT)));
  }

  /** {@code outcome ∈ {drained, empty, halted}}. */
  void batch(String outcome, RegistrationShadowResult result, long backlogAfter) {
    batches.add(1, Attributes.of(OUTCOME, outcome));
    Map<String, Object> fields = new LinkedHashMap<>();
    fields.put("schema", "account_lifecycle");
    fields.put("outcome", outcome);
    fields.put("examined", result.examined());
    fields.put("consumed", result.consumed());
    fields.put("duplicates", result.duplicates());
    fields.put("rejected", result.rejected());
    fields.put("failed", result.failed());
    fields.put("backlog_after", backlogAfter);
    log.info("account.registration_shadow.batch", "Account Lifecycle registration shadow drain " + outcome, fields);
  }

  /** {@code disposition ∈ {applied, duplicate, stale, gap, conflict}} — local canary projection ordering. */
  public void projectionEvent(String disposition) {
    projectionEvents.add(1, Attributes.of(DISPOSITION, disposition));
  }
}
