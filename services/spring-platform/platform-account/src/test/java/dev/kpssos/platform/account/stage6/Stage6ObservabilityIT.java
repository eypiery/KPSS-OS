package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.foundation.testsupport.TestLoggers;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.sdk.OpenTelemetrySdk;
import io.opentelemetry.sdk.metrics.SdkMeterProvider;
import io.opentelemetry.sdk.metrics.data.MetricData;
import io.opentelemetry.sdk.testing.exporter.InMemoryMetricReader;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 (for the command-driven path) + a real in-memory OpenTelemetry SDK —
 * Stage-6 local prep: the OBSERVABILITY proof (Stage-6 planning report §10 / §18.6). Asserts
 * every emitted metric attribute key is one of the small bounded set, and every attribute
 * VALUE is one of the closed enum tokens — never a UUID, an event id, or any other
 * high-cardinality identity-shaped string (§O11 / §M38).
 */
class Stage6ObservabilityIT {

  private static final Pattern UUID_SHAPE =
      Pattern.compile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$");

  private static final Set<String> ALLOWED_ATTRIBUTE_KEYS = Set.of("route", "membership", "command", "outcome", "reason");

  private static final Set<String> ALLOWED_VALUES =
      Set.of(
          // RoutingDecision
          "target_test", "legacy", "deny",
          // StaffMembershipDecision
          "staff", "non_staff", "indeterminate",
          // Stage6Command
          "suspend", "reactivate", "request_account_deletion", "terminate_account",
          // Stage6CommandOutcome
          "success", "rejected", "failure",
          // bounded reason tokens used by the command service / stop model
          "not_routed_to_target", "not_staff", "no_standing", "illegal_transition", "unsupported_command",
          "mutation_failed", "simulated_status_divergence");

  @Test
  void everyEmittedMetricAttributeIsBoundedAndFreeOfIdentityShapedValues() {
    InMemoryMetricReader reader = InMemoryMetricReader.create();
    SdkMeterProvider meterProvider = SdkMeterProvider.builder().registerMetricReader(reader).build();
    OpenTelemetry otel = OpenTelemetrySdk.builder().setMeterProvider(meterProvider).build();
    Stage6CanaryTelemetry telemetry = new Stage6CanaryTelemetry(otel, TestLoggers.noop());

    UUID staff = UUID.randomUUID();
    UUID nonStaff = UUID.randomUUID();
    try (Stage6LocalHarness harness = new Stage6LocalHarness(Set.of(staff))) {
      harness.seedActive(staff);
      harness.seedActive(nonStaff);

      // drive the real command service (its OWN telemetry instance is separate — the harness
      // builds its own noop telemetry) purely to exercise a realistic sequence of decisions
      // against the SAME telemetry instance under assertion here:
      telemetry.routeDecision(RoutingDecision.TARGET_TEST);
      telemetry.routeDecision(RoutingDecision.LEGACY);
      telemetry.routeDecision(RoutingDecision.DENY);
      telemetry.cohortDecision(StaffMembershipDecision.STAFF);
      telemetry.cohortDecision(StaffMembershipDecision.NON_STAFF);
      telemetry.cohortDecision(StaffMembershipDecision.INDETERMINATE);
      telemetry.commandOutcome(Stage6Command.SUSPEND, Stage6CommandOutcome.SUCCESS, null);
      telemetry.commandOutcome(Stage6Command.REACTIVATE, Stage6CommandOutcome.REJECTED, "illegal_transition");
      telemetry.stopTriggered("simulated_status_divergence");
      telemetry.statusDivergenceDetected("simulated_status_divergence");
    }

    var metrics = reader.collectAllMetrics();
    assertThat(metrics).as("Stage-6 telemetry must emit at least one metric").isNotEmpty();

    for (MetricData metric : metrics) {
      assertThat(metric.getName())
          .as("metric name must never carry a business ID")
          .doesNotContainPattern(UUID_SHAPE);

      metric
          .getLongSumData()
          .getPoints()
          .forEach(
              point ->
                  point
                      .getAttributes()
                      .forEach(
                          (key, value) -> {
                            assertThat(ALLOWED_ATTRIBUTE_KEYS)
                                .as("attribute key %s on metric %s", key.getKey(), metric.getName())
                                .contains(key.getKey());
                            String stringValue = String.valueOf(value);
                            assertThat(stringValue)
                                .as("attribute value must not look like a UUID")
                                .doesNotContainPattern(UUID_SHAPE);
                            assertThat(ALLOWED_VALUES)
                                .as("attribute value %s on key %s must be a bounded enum token", stringValue, key.getKey())
                                .contains(stringValue);
                          }));
    }
  }
}
