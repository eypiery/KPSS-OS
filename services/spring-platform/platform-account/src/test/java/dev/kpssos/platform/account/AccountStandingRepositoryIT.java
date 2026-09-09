package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — {@link PostgresAccountStandingRepository} against the context's OWN
 * bounded datasource. Proves the read path, the fail-closed anti-resurrection bootstrap and
 * the CAS status-version transition primitive with its atomic immutable audit row.
 */
class AccountStandingRepositoryIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource dataSource;
  private PostgresAccountStandingRepository repository;
  private JdbcClient adminJdbc;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    dataSource =
        ContextBoundDataSource.create(
            new ContextBoundDataSource.Spec(
                "account-lifecycle",
                p.adminUrl,
                AccountLifecycleProvisioning.SCHEMA,
                AccountLifecycleProvisioning.RUNTIME_ROLE,
                AccountLifecycleProvisioning.RUNTIME_PW,
                4));
    repository = new PostgresAccountStandingRepository(dataSource.dataSource());
    adminJdbc = JdbcClient.create(p.ownerConnection());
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
  void findByUserIdIsEmptyForAnUnknownAccount() {
    assertThat(repository.findByUserId(UUID.randomUUID())).isEmpty();
  }

  @Test
  void bootstrapActiveCreatesAnActiveStandingAtVersionZeroPlusItsFirstTransition() {
    UUID user = UUID.randomUUID();
    AccountStanding standing = repository.bootstrapActive(user, "bootstrap");

    assertThat(standing.userId()).isEqualTo(user);
    assertThat(standing.standing()).isEqualTo(AccountStandingState.Active);
    assertThat(standing.statusVersion()).isZero();
    assertThat(repository.findByUserId(user)).contains(standing);

    List<AccountStandingTransition> history = repository.transitionsFor(user);
    assertThat(history).hasSize(1);
    assertThat(history.get(0).previousStanding()).isNull();
    assertThat(history.get(0).newStanding()).isEqualTo(AccountStandingState.Active);
    assertThat(history.get(0).statusVersion()).isZero();
  }

  @Test
  void bootstrapActiveIsIdempotentAndNeverOverwritesAnExistingStanding() {
    UUID user = UUID.randomUUID();
    repository.bootstrapActive(user, "bootstrap");
    // Move the account away from active via the CAS primitive.
    repository.applyTransition(user, 0, AccountStandingState.Suspended, "test-suspend");

    AccountStanding afterSecondBootstrap = repository.bootstrapActive(user, "bootstrap-again");
    assertThat(afterSecondBootstrap.standing()).isEqualTo(AccountStandingState.Suspended);
    assertThat(afterSecondBootstrap.statusVersion()).isEqualTo(1);
    // No extra transition row for the no-op bootstrap.
    assertThat(repository.transitionsFor(user)).hasSize(2);
  }

  @Test
  void bootstrapDoesNotResurrectAPendingDeletionAccountAsActive() {
    UUID user = seedStanding("pending_deletion", 3);
    AccountStanding result = repository.bootstrapActive(user, "bootstrap");
    assertThat(result.standing()).isEqualTo(AccountStandingState.PendingDeletion);
    assertThat(result.statusVersion()).isEqualTo(3);
    // No transition row was written by the refused bootstrap.
    assertThat(repository.transitionsFor(user)).isEmpty();
  }

  @Test
  void bootstrapDoesNotResurrectATerminatedAccountAsActive() {
    UUID user = seedStanding("terminated", 9);
    AccountStanding result = repository.bootstrapActive(user, "bootstrap");
    assertThat(result.standing()).isEqualTo(AccountStandingState.Terminated);
    assertThat(result.statusVersion()).isEqualTo(9);
    assertThat(repository.transitionsFor(user)).isEmpty();
  }

  @Test
  void applyTransitionAdvancesTheVersionAndAppendsAnImmutableAuditRowAtomically() {
    UUID user = UUID.randomUUID();
    repository.bootstrapActive(user, "bootstrap");

    AccountStanding v1 = repository.applyTransition(user, 0, AccountStandingState.Suspended, "suspend");
    assertThat(v1.standing()).isEqualTo(AccountStandingState.Suspended);
    assertThat(v1.statusVersion()).isEqualTo(1);

    AccountStanding v2 = repository.applyTransition(user, 1, AccountStandingState.Active, "reactivate");
    assertThat(v2.statusVersion()).isEqualTo(2);

    List<AccountStandingTransition> history = repository.transitionsFor(user);
    assertThat(history).extracting(AccountStandingTransition::statusVersion).containsExactly(0L, 1L, 2L);
    assertThat(history.get(1).previousStanding()).isEqualTo(AccountStandingState.Active);
    assertThat(history.get(1).newStanding()).isEqualTo(AccountStandingState.Suspended);
  }

  @Test
  void aStaleWriterCannotOverwriteANewerStanding() {
    UUID user = UUID.randomUUID();
    repository.bootstrapActive(user, "bootstrap");
    repository.applyTransition(user, 0, AccountStandingState.Suspended, "suspend"); // now at version 1

    assertThatThrownBy(() -> repository.applyTransition(user, 0, AccountStandingState.Active, "stale-reactivate"))
        .isInstanceOf(StaleAccountStandingVersionException.class);

    // The newer standing is intact; no spurious audit row.
    assertThat(repository.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.Suspended);
    assertThat(repository.transitionsFor(user)).hasSize(2);
  }

  @Test
  void applyTransitionOnAnUnknownAccountFailsClosed() {
    assertThatThrownBy(() -> repository.applyTransition(UUID.randomUUID(), 0, AccountStandingState.Suspended, "x"))
        .isInstanceOf(StaleAccountStandingVersionException.class);
  }

  /** Seed a standing row (+ its bootstrap transition) directly, then park it at a chosen state/version. */
  private UUID seedStanding(String state, long version) {
    UUID user = UUID.randomUUID();
    adminJdbc
        .sql("INSERT INTO account_lifecycle.account_standing (user_id, standing, status_version) VALUES (?::uuid, ?, ?)")
        .params(user.toString(), state, version)
        .update();
    return user;
  }
}
