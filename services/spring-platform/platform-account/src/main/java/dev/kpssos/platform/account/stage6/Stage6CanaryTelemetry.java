package dev.kpssos.platform.account.stage6;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import io.opentelemetry.api.OpenTelemetry;
import io.opentelemetry.api.common.AttributeKey;
import io.opentelemetry.api.common.Attributes;
import io.opentelemetry.api.metrics.LongCounter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Bounded Stage-6 local-prep observability (Stage-6 planning report §10), through the EXISTING
 * foundation OpenTelemetry SDK — same discipline as {@code AccountRegistrationShadowTelemetry}
 * (§O4 / §O11). Every label is a small closed set (a {@code wire()} token from a Stage-6 enum).
 * NOTHING here carries a {@code userId}, an event id, a raw UUID, an email, or any business
 * payload. Structured logs carry the same bounded tokens only (§O6 / §O12).
 *
 * <p>Composition-absent: nothing in this class is a Spring bean; it is instantiated directly by
 * local test harnesses only (see {@code src/test/.../stage6/}).
 */
public final class Stage6CanaryTelemetry {

  private static final AttributeKey<String> ROUTE = AttributeKey.stringKey("route");
  private static final AttributeKey<String> MEMBERSHIP = AttributeKey.stringKey("membership");
  private static final AttributeKey<String> COMMAND = AttributeKey.stringKey("command");
  private static final AttributeKey<String> OUTCOME = AttributeKey.stringKey("outcome");
  private static final AttributeKey<String> REASON = AttributeKey.stringKey("reason");

  private final StructuredLogger log;
  private final LongCounter routeDecisions;
  private final LongCounter cohortDecisions;
  private final LongCounter commandOutcomes;
  private final LongCounter stopTriggers;
  private final LongCounter statusDivergences;

  public Stage6CanaryTelemetry(OpenTelemetry openTelemetry, StructuredLogger log) {
    this.log = log;
    var meter = openTelemetry.getMeter("dev.kpssos.platform.account.stage6");
    this.routeDecisions =
        meter
            .counterBuilder("account_lifecycle.stage6_canary.route_decision")
            .setDescription("Stage-6 local canary routing decisions, by route")
            .build();
    this.cohortDecisions =
        meter
            .counterBuilder("account_lifecycle.stage6_canary.cohort_decision")
            .setDescription("Stage-6 staff-cohort membership resolutions, by membership")
            .build();
    this.commandOutcomes =
        meter
            .counterBuilder("account_lifecycle.stage6_canary.command_outcome")
            .setDescription("Stage-6 local admin command attempts, by command and outcome")
            .build();
    this.stopTriggers =
        meter
            .counterBuilder("account_lifecycle.stage6_canary.stop_triggered")
            .setDescription("Stage-6 local stop-condition triggers, by reason")
            .build();
    this.statusDivergences =
        meter
            .counterBuilder("account_lifecycle.stage6_canary.status_divergence")
            .setDescription("Stage-6 local simulated standing/projection divergences, by kind")
            .build();
  }

  /** {@code route ∈ {target_test, legacy, deny}} (§RoutingDecision). */
  public void routeDecision(RoutingDecision route) {
    routeDecisions.add(1, Attributes.of(ROUTE, route.wire()));
  }

  /** {@code membership ∈ {staff, non_staff, indeterminate}} (§StaffMembershipDecision). */
  public void cohortDecision(StaffMembershipDecision membership) {
    cohortDecisions.add(1, Attributes.of(MEMBERSHIP, membership.wire()));
  }

  /**
   * {@code command ∈ {suspend, reactivate, request_account_deletion, terminate_account}};
   * {@code outcome ∈ {success, rejected, failure}}; {@code reason} is a short bounded token
   * (e.g. {@code "not_routed_to_target"}, {@code "illegal_transition"}, {@code "not_staff"}) —
   * never a raw exception message.
   */
  public void commandOutcome(Stage6Command command, Stage6CommandOutcome outcome, String reason) {
    Attributes attrs =
        reason == null
            ? Attributes.of(COMMAND, command.wire(), OUTCOME, outcome.wire())
            : Attributes.of(COMMAND, command.wire(), OUTCOME, outcome.wire(), REASON, reason);
    commandOutcomes.add(1, attrs);
    if (outcome != Stage6CommandOutcome.SUCCESS) {
      Map<String, Object> fields = new LinkedHashMap<>();
      fields.put("schema", "account_lifecycle");
      fields.put("command", command.wire());
      fields.put("outcome", outcome.wire());
      if (reason != null) {
        fields.put("reason", reason);
      }
      log.warn("account.stage6_canary.command_outcome", "Stage-6 local admin command " + outcome.wire(), fields);
    }
  }

  /** A locally simulated stop condition fired (Stage-6 planning report §14 "stop conditions"). */
  public void stopTriggered(String reason) {
    stopTriggers.add(1, Attributes.of(REASON, reason));
    log.warn(
        "account.stage6_canary.stop_triggered",
        "Stage-6 local stop condition triggered",
        Map.of("schema", "account_lifecycle", "reason", reason));
  }

  /** A simulated standing/projection divergence was detected (carries forward the Canary Projection Low). */
  public void statusDivergenceDetected(String kind) {
    statusDivergences.add(1, Attributes.of(REASON, kind));
    log.warn(
        "account.stage6_canary.status_divergence",
        "Stage-6 local simulated standing divergence detected",
        Map.of("schema", "account_lifecycle", "kind", kind));
  }
}
