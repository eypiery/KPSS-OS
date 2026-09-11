package dev.kpssos.platform.account.stage6;

import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

/**
 * LOCAL test implementation of {@link CanaryRoutingPolicy} (Stage-6 planning report §7),
 * supporting ONLY {@link CanaryRoutingMode#OFF} and {@link CanaryRoutingMode#LOCAL_TEST_ONLY}.
 * There is no deployable {@code STAFF_CANARY} mode here or anywhere in this repository.
 *
 * <p>The mode is mutable so a test can simulate the canonical Stage-6 rollback mechanism
 * ("flag off") and the local stop/disable model (Stage-6 planning report §10 / §14): {@link
 * #disable()} moves this policy to {@link CanaryRoutingMode#OFF} exactly as a real operator
 * flag-flip would, and every subsequent {@link #decide} call refuses the target path from that
 * point on — with no effect on any standing already mutated before the flip (no rollback of
 * durable state is modelled; that is the point of "flag off" per §M36).
 */
public final class LocalCanaryRoutingPolicy implements CanaryRoutingPolicy {

  private final AtomicReference<CanaryRoutingMode> mode;
  private volatile boolean simulateFailure;

  public LocalCanaryRoutingPolicy(CanaryRoutingMode initialMode) {
    this.mode = new AtomicReference<>(Objects.requireNonNull(initialMode));
  }

  public static LocalCanaryRoutingPolicy off() {
    return new LocalCanaryRoutingPolicy(CanaryRoutingMode.OFF);
  }

  public CanaryRoutingMode mode() {
    return mode.get();
  }

  /** The local-harness equivalent of "flag off" (§M12.4 Stage 6 Rollback column). */
  public void disable() {
    mode.set(CanaryRoutingMode.OFF);
  }

  public void setMode(CanaryRoutingMode newMode) {
    mode.set(Objects.requireNonNull(newMode));
  }

  /** Simulate a broken routing resolver — every subsequent {@link #decide} throws. */
  public void simulateResolverFailure() {
    this.simulateFailure = true;
  }

  public void restore() {
    this.simulateFailure = false;
  }

  @Override
  public RoutingDecision decide(UUID userId, StaffMembershipDecision membership) {
    if (simulateFailure) {
      throw new IllegalStateException("simulated routing resolver failure");
    }
    if (userId == null || membership == null) {
      return RoutingDecision.DENY;
    }
    CanaryRoutingMode currentMode = mode.get();
    if (currentMode == CanaryRoutingMode.OFF) {
      return RoutingDecision.LEGACY;
    }
    if (currentMode == CanaryRoutingMode.LOCAL_TEST_ONLY) {
      return switch (membership) {
        case STAFF -> RoutingDecision.TARGET_TEST;
        case NON_STAFF -> RoutingDecision.LEGACY;
        case INDETERMINATE -> RoutingDecision.DENY;
      };
    }
    return RoutingDecision.DENY; // unrecognised mode -> fail closed
  }
}
