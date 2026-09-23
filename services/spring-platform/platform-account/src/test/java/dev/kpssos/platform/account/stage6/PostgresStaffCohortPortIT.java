package dev.kpssos.platform.account.stage6;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.PostgresStaffAllowlistRepository;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — {@link PostgresStaffCohortPort} against the Account Lifecycle context's
 * OWN bounded datasource, proving it satisfies the same provider-neutral {@link StaffCohortPort}
 * contract already proved for {@link InMemoryStaffCohortPort} by {@code
 * Stage6StaffIdentityAdapterContractTest} — fail-closed, canonical-UUID-only, exception
 * propagation rather than swallowing into {@code STAFF}.
 *
 * <p>Every identity here is a freshly generated synthetic {@link UUID#randomUUID()}.
 */
class PostgresStaffCohortPortIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource dataSource;
  private PostgresStaffAllowlistRepository repository;
  private PostgresStaffCohortPort port;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    dataSource = p.runtimeDataSource();
    repository = new PostgresStaffAllowlistRepository(dataSource.dataSource());
    port = new PostgresStaffCohortPort(repository);
  }

  @AfterEach
  void tearDown() {
    if (dataSource != null) {
      dataSource.close();
    }
    if (p != null) {
      p.close();
    }
  }

  @Test
  void aGrantedSyntheticIdentityResolvesToStaff() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "synthetic grant");

    assertThat(port.resolve(member)).isEqualTo(StaffMembershipDecision.STAFF);
  }

  @Test
  void anUnknownIdentityResolvesToNonStaff() {
    assertThat(port.resolve(UUID.randomUUID())).isEqualTo(StaffMembershipDecision.NON_STAFF);
  }

  @Test
  void aRevokedIdentityResolvesToNonStaff() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");
    repository.revoke(member, 0, "actor", "revoke");

    assertThat(port.resolve(member)).isEqualTo(StaffMembershipDecision.NON_STAFF);
  }

  @Test
  void aNullIdentityResolvesToIndeterminateNeverToStaff() {
    assertThat(port.resolve(null)).isEqualTo(StaffMembershipDecision.INDETERMINATE);
  }

  @Test
  void revocationIsImmediatelyVisibleOnTheNextReadWithNoCache() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");
    assertThat(port.resolve(member)).isEqualTo(StaffMembershipDecision.STAFF);

    repository.revoke(member, 0, "actor", "revoke");

    // NO_CACHE (§11 of the local implementation preparation): the very next resolve() call
    // sees the revoked state — no staleness window, no invalidation step to run.
    assertThat(port.resolve(member)).isEqualTo(StaffMembershipDecision.NON_STAFF);
  }

  @Test
  void aRepositoryFailurePropagatesRatherThanBeingSwallowedIntoStaff() {
    // A closed datasource is a deterministic, real (not mocked) way to force the underlying
    // JDBC call to fail — mirrors Stage6StaffIdentityAdapterContractTest's own
    // "anAdapterExceptionPropagatesRatherThanBeingSwallowedIntoStaff" proof for the in-memory
    // double, now proved against the real adapter. Stage6AccountCommandService's existing
    // catch-all (any thrown exception => INDETERMINATE) is the outer fail-closed boundary; this
    // adapter's own contract is simply to never swallow a failure into STAFF itself.
    UUID member = UUID.randomUUID();
    dataSource.close();

    assertThatThrownBy(() -> port.resolve(member)).isInstanceOf(RuntimeException.class);
  }
}
