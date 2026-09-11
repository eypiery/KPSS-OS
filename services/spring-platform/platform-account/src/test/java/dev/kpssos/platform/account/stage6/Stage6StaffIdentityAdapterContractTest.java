package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Unit — Stage-6 local prep: the {@link StaffCohortPort} PROVIDER-NEUTRAL CONTRACT test
 * (Stage-6 planning report §18.4). Exercises {@link InMemoryStaffCohortPort} — the only
 * implementation of this port that exists this round — against the documented port contract.
 * A real (e.g. Supabase-backed) implementation is out of scope; this test proves the SHAPE any
 * future implementation must honor, not a Supabase integration.
 */
class Stage6StaffIdentityAdapterContractTest {

  @Test
  void aConfirmedMemberResolvesToStaff() {
    UUID member = UUID.randomUUID();
    StaffCohortPort port = new InMemoryStaffCohortPort(Set.of(member));

    assertThat(port.resolve(member)).isEqualTo(StaffMembershipDecision.STAFF);
  }

  @Test
  void aConfirmedNonMemberResolvesToNonStaff() {
    UUID member = UUID.randomUUID();
    UUID stranger = UUID.randomUUID();
    StaffCohortPort port = new InMemoryStaffCohortPort(Set.of(member));

    assertThat(port.resolve(stranger)).isEqualTo(StaffMembershipDecision.NON_STAFF);
  }

  @Test
  void anExplicitlyIndeterminateEntryResolvesToIndeterminate() {
    UUID uncertain = UUID.randomUUID();
    StaffCohortPort port = new InMemoryStaffCohortPort(Set.of(), Set.of(uncertain));

    assertThat(port.resolve(uncertain)).isEqualTo(StaffMembershipDecision.INDETERMINATE);
  }

  @Test
  void aMissingIdentityResolvesToIndeterminateNeverToStaff() {
    // A null UUID is the port-level stand-in for "no valid server-verified identity reached
    // this port" — the same fact a malformed upstream representation would reduce to, since
    // this port's contract accepts only an already-parsed java.util.UUID (a malformed
    // representation never reaches this port at all — it is a type-system-level impossibility,
    // not a runtime case this port needs to special-case).
    StaffCohortPort port = InMemoryStaffCohortPort.empty();

    assertThat(port.resolve(null)).isEqualTo(StaffMembershipDecision.INDETERMINATE);
  }

  @Test
  void anAdapterExceptionPropagatesRatherThanBeingSwallowedIntoStaff() {
    InMemoryStaffCohortPort port = InMemoryStaffCohortPort.empty();
    port.simulateResolverFailure();

    assertThatThrownBy(() -> port.resolve(UUID.randomUUID())).isInstanceOf(RuntimeException.class);
  }
}
