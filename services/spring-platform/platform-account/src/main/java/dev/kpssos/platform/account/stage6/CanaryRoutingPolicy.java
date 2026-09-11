package dev.kpssos.platform.account.stage6;

import java.util.UUID;

/**
 * The Stage-6 canary routing port (MIGRATION_ROADMAP.md §M12.4 Stage 6; Stage-6 planning
 * report §7). Provider-neutral and stateless from the caller's point of view: given a
 * server-verified identity and its already-resolved {@link StaffMembershipDecision}, decide
 * whether this request may use the Stage-6 target command path.
 *
 * <p>Only a LOCAL implementation exists this round ({@code LocalCanaryRoutingPolicy} in
 * {@code src/test}) supporting {@link CanaryRoutingMode#OFF} and {@link
 * CanaryRoutingMode#LOCAL_TEST_ONLY}. A real, deployable implementation is explicitly out of
 * scope (§16 of the Stage-6 plan — EXTERNAL_REQUIRED).
 *
 * <p>Every implementation MUST fail closed: {@code userId == null}, {@code membership ==
 * null}, an unrecognised/unsupported internal mode, or any other ambiguity resolves to {@link
 * RoutingDecision#DENY} — never silently to {@link RoutingDecision#TARGET_TEST}.
 */
@FunctionalInterface
public interface CanaryRoutingPolicy {

  RoutingDecision decide(UUID userId, StaffMembershipDecision membership);
}
