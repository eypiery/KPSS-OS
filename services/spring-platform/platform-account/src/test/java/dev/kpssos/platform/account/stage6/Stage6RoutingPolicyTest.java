package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit — Stage-6 local prep: the ROUTING POLICY matrix (Stage-6 planning report §7 / §18.2).
 * Pure in-memory, no database.
 */
class Stage6RoutingPolicyTest {

  @Test
  void offModeNeverRoutesToTargetRegardlessOfMembership() {
    LocalCanaryRoutingPolicy policy = LocalCanaryRoutingPolicy.off();
    UUID user = UUID.randomUUID();

    for (StaffMembershipDecision membership : StaffMembershipDecision.values()) {
      assertThat(policy.decide(user, membership))
          .as("mode OFF, membership %s", membership)
          .isNotEqualTo(RoutingDecision.TARGET_TEST);
    }
  }

  @Test
  void localTestOnlyRoutesToTargetOnlyForConfirmedStaff() {
    LocalCanaryRoutingPolicy policy = new LocalCanaryRoutingPolicy(CanaryRoutingMode.LOCAL_TEST_ONLY);
    UUID user = UUID.randomUUID();

    assertThat(policy.decide(user, StaffMembershipDecision.STAFF)).isEqualTo(RoutingDecision.TARGET_TEST);
    assertThat(policy.decide(user, StaffMembershipDecision.NON_STAFF)).isEqualTo(RoutingDecision.LEGACY);
    assertThat(policy.decide(user, StaffMembershipDecision.INDETERMINATE)).isEqualTo(RoutingDecision.DENY);
  }

  @Test
  void ambiguousInputsAlwaysDenyRegardlessOfMode() {
    LocalCanaryRoutingPolicy off = LocalCanaryRoutingPolicy.off();
    LocalCanaryRoutingPolicy localTestOnly = new LocalCanaryRoutingPolicy(CanaryRoutingMode.LOCAL_TEST_ONLY);
    UUID user = UUID.randomUUID();

    assertThat(off.decide(null, StaffMembershipDecision.STAFF)).isEqualTo(RoutingDecision.DENY);
    assertThat(localTestOnly.decide(null, StaffMembershipDecision.STAFF)).isEqualTo(RoutingDecision.DENY);
    assertThat(localTestOnly.decide(user, null)).isEqualTo(RoutingDecision.DENY);
  }

  @Test
  void aFailingResolverThrowsRatherThanSilentlyGrantingTarget() {
    LocalCanaryRoutingPolicy policy = new LocalCanaryRoutingPolicy(CanaryRoutingMode.LOCAL_TEST_ONLY);
    policy.simulateResolverFailure();

    assertThatThrownBy(() -> policy.decide(UUID.randomUUID(), StaffMembershipDecision.STAFF))
        .isInstanceOf(RuntimeException.class);
  }

  @Test
  void noDeployableStaffCanaryModeExistsInThisRepository() {
    CanaryRoutingMode[] modes = CanaryRoutingMode.values();

    assertThat(modes).as("exactly the two LOCAL modes, nothing else").hasSize(2);
    assertThat(modes).containsExactlyInAnyOrder(CanaryRoutingMode.OFF, CanaryRoutingMode.LOCAL_TEST_ONLY);
    for (CanaryRoutingMode mode : modes) {
      assertThat(mode.name()).doesNotContain("STAFF_CANARY");
    }
  }

  @Test
  void disableMovesAnAlreadyActiveLocalTestOnlyPolicyToOff() {
    LocalCanaryRoutingPolicy policy = new LocalCanaryRoutingPolicy(CanaryRoutingMode.LOCAL_TEST_ONLY);
    UUID staff = UUID.randomUUID();
    assertThat(policy.decide(staff, StaffMembershipDecision.STAFF)).isEqualTo(RoutingDecision.TARGET_TEST);

    policy.disable();

    assertThat(policy.mode()).isEqualTo(CanaryRoutingMode.OFF);
    assertThat(policy.decide(staff, StaffMembershipDecision.STAFF)).isNotEqualTo(RoutingDecision.TARGET_TEST);
  }
}
