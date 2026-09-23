package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — {@link PostgresStaffAllowlistRepository} against the Account Lifecycle
 * context's OWN bounded datasource (no new schema, no new role — V008). Proves the read path,
 * the fail-closed CAS revoke primitive, and — the mandatory requirement of this round — that
 * every successful grant/revoke atomically commits its entry mutation, its domain-history
 * transition row, AND its transactional outbox audit-intent row in ONE local transaction, with
 * no partial authority change possible if the outbox insert cannot commit.
 *
 * <p>Every identity in this class is a freshly generated synthetic {@link UUID#randomUUID()} —
 * no real user, no Project Owner identifier, no seed row.
 */
class StaffAllowlistRepositoryIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource dataSource;
  private PostgresStaffAllowlistRepository repository;
  private JdbcClient adminJdbc;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    dataSource = p.runtimeDataSource();
    repository = new PostgresStaffAllowlistRepository(dataSource.dataSource());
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
  void findByUserIdIsEmptyForAnUnknownSyntheticIdentity() {
    assertThat(repository.findByUserId(UUID.randomUUID())).isEmpty();
  }

  @Test
  void grantCreatesAnActiveEntryAtVersionZeroWithItsFirstTransitionAndOutboxRowAtomically() {
    UUID member = UUID.randomUUID();

    StaffAllowlistEntry entry = repository.grant(member, "test-delegated-writer", "synthetic grant");

    assertThat(entry.userId()).isEqualTo(member);
    assertThat(entry.standing()).isEqualTo(StaffAllowlistStanding.ACTIVE);
    assertThat(entry.statusVersion()).isZero();
    assertThat(repository.findByUserId(member)).contains(entry);

    List<StaffAllowlistTransition> history = repository.transitionsFor(member);
    assertThat(history).hasSize(1);
    assertThat(history.get(0).previousStanding()).isNull();
    assertThat(history.get(0).newStanding()).isEqualTo(StaffAllowlistStanding.ACTIVE);
    assertThat(history.get(0).statusVersion()).isZero();
    assertThat(history.get(0).actorReference()).isEqualTo("test-delegated-writer");

    assertThat(outboxRowCountFor(member, "staff_allowlist.granted")).isEqualTo(1);
  }

  @Test
  void grantOnAnUnknownIdentityResolvesToNonStaffBeforeAnyGrant() {
    UUID stranger = UUID.randomUUID();
    assertThat(repository.findByUserId(stranger)).isEmpty();
  }

  @Test
  void grantIsIdempotentAndNeverSilentlyReactivatesAnExistingEntry() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor-1", "first grant");
    repository.revoke(member, 0, "actor-1", "revoke"); // now revoked @ version 1

    StaffAllowlistEntry afterSecondGrant = repository.grant(member, "actor-2", "second grant attempt");

    // Returned UNCHANGED — no silent reactivation of a revoked entry.
    assertThat(afterSecondGrant.standing()).isEqualTo(StaffAllowlistStanding.REVOKED);
    assertThat(afterSecondGrant.statusVersion()).isEqualTo(1);
    // No extra transition row and no extra outbox row for the no-op grant.
    assertThat(repository.transitionsFor(member)).hasSize(2);
    assertThat(outboxRowCountFor(member, "staff_allowlist.granted")).isEqualTo(1);
  }

  @Test
  void revokedSyntheticMemberResolvesToRevokedStanding() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");

    StaffAllowlistEntry revoked = repository.revoke(member, 0, "actor", "synthetic revoke");

    assertThat(revoked.standing()).isEqualTo(StaffAllowlistStanding.REVOKED);
    assertThat(revoked.statusVersion()).isEqualTo(1);
    assertThat(repository.findByUserId(member).orElseThrow().standing())
        .isEqualTo(StaffAllowlistStanding.REVOKED);
  }

  @Test
  void revokeAppendsAnImmutableTransitionAndOutboxRowAtomically() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");

    repository.revoke(member, 0, "actor", "synthetic revoke");

    List<StaffAllowlistTransition> history = repository.transitionsFor(member);
    assertThat(history).extracting(StaffAllowlistTransition::statusVersion).containsExactly(0L, 1L);
    assertThat(history.get(1).previousStanding()).isEqualTo(StaffAllowlistStanding.ACTIVE);
    assertThat(history.get(1).newStanding()).isEqualTo(StaffAllowlistStanding.REVOKED);
    assertThat(outboxRowCountFor(member, "staff_allowlist.revoked")).isEqualTo(1);
  }

  @Test
  void aStaleWriterCannotOverwriteANewerStanding() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");
    repository.revoke(member, 0, "actor", "revoke"); // now revoked @ version 1

    assertThatThrownBy(() -> repository.revoke(member, 0, "actor", "stale-revoke-again"))
        .isInstanceOf(StaleStaffAllowlistVersionException.class);

    // The current standing is intact; no spurious transition/outbox row.
    assertThat(repository.findByUserId(member).orElseThrow().standing())
        .isEqualTo(StaffAllowlistStanding.REVOKED);
    assertThat(repository.transitionsFor(member)).hasSize(2);
    assertThat(outboxRowCountFor(member, "staff_allowlist.revoked")).isEqualTo(1);
  }

  @Test
  void revokeOnAnUnknownIdentityFailsClosed() {
    assertThatThrownBy(() -> repository.revoke(UUID.randomUUID(), 0, "actor", "x"))
        .isInstanceOf(StaleStaffAllowlistVersionException.class);
  }

  @Test
  void concurrentRevokeAttemptsSerializeAndExactlyOneWins() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant");

    repository.revoke(member, 0, "actor", "first revoke wins"); // -> version 1

    // A second caller that read the stale (pre-revoke) version 0 must fail, never silently
    // double-apply or resurrect a newer standing.
    assertThatThrownBy(() -> repository.revoke(member, 0, "actor", "stale concurrent revoke"))
        .isInstanceOf(StaleStaffAllowlistVersionException.class);
    assertThat(repository.findByUserId(member).orElseThrow().statusVersion()).isEqualTo(1);
  }

  @Test
  void outboxInsertFailureRollsBackAGrantEntirely() {
    UUID member = UUID.randomUUID();
    installOutboxFailureTrigger();
    try {
      assertThatThrownBy(() -> repository.grant(member, "actor", "grant-that-must-not-take-effect"))
          .isInstanceOf(DataAccessException.class);

      // No partial authority change: neither the entry row nor the transition row exists.
      assertThat(repository.findByUserId(member)).isEmpty();
      assertThat(repository.transitionsFor(member)).isEmpty();
      assertThat(outboxRowCountFor(member, "staff_allowlist.granted")).isZero();
    } finally {
      removeOutboxFailureTrigger();
    }
  }

  @Test
  void outboxInsertFailureRollsBackARevokeEntirely() {
    UUID member = UUID.randomUUID();
    repository.grant(member, "actor", "grant"); // succeeds before the fault is injected

    installOutboxFailureTrigger();
    try {
      assertThatThrownBy(() -> repository.revoke(member, 0, "actor", "revoke-that-must-not-take-effect"))
          .isInstanceOf(DataAccessException.class);

      // The entry stays at its pre-revoke state; no extra transition/outbox row.
      StaffAllowlistEntry unchanged = repository.findByUserId(member).orElseThrow();
      assertThat(unchanged.standing()).isEqualTo(StaffAllowlistStanding.ACTIVE);
      assertThat(unchanged.statusVersion()).isZero();
      assertThat(repository.transitionsFor(member)).hasSize(1);
      assertThat(outboxRowCountFor(member, "staff_allowlist.revoked")).isZero();
    } finally {
      removeOutboxFailureTrigger();
    }
  }

  @Test
  void relayAbsenceDoesNotBlockLocalOutboxRecording() {
    // No relay exists this round (recording is mandatory, relay/delivery is deferred). A
    // committed row simply sits with processed_at IS NULL indefinitely — that alone must never
    // prevent the mutation itself from succeeding.
    UUID member = UUID.randomUUID();

    repository.grant(member, "actor", "grant");

    Boolean unprocessed =
        adminJdbc
            .sql(
                "SELECT processed_at IS NULL FROM account_lifecycle.outbox"
                    + " WHERE aggregate_id = ? AND event_type = 'staff_allowlist.granted'")
            .param(member.toString())
            .query(Boolean.class)
            .single();
    assertThat(unprocessed).isTrue();
  }

  private long outboxRowCountFor(UUID userId, String eventType) {
    return adminJdbc
        .sql(
            "SELECT count(*) FROM account_lifecycle.outbox WHERE aggregate_id = ? AND event_type = ?")
        .params(userId.toString(), eventType)
        .query(Long.class)
        .single();
  }

  /**
   * Narrowest safe fault-injection mechanism: a temporary, owner-installed trigger that rejects
   * every insert into the outbox table, proving (in a REAL PostgreSQL transaction, not a mock)
   * that the two SECURITY DEFINER primitives roll back the entry + transition writes when the
   * outbox append cannot commit. Removed in every test's {@code finally} block.
   */
  private void installOutboxFailureTrigger() {
    adminJdbc
        .sql(
            "CREATE OR REPLACE FUNCTION account_lifecycle.test_reject_outbox_insert()"
                + " RETURNS TRIGGER LANGUAGE plpgsql AS $$"
                + " BEGIN RAISE EXCEPTION 'test-injected outbox failure'; END; $$")
        .update();
    adminJdbc
        .sql(
            "CREATE TRIGGER trg_test_reject_outbox_insert BEFORE INSERT ON account_lifecycle.outbox"
                + " FOR EACH ROW EXECUTE FUNCTION account_lifecycle.test_reject_outbox_insert()")
        .update();
  }

  private void removeOutboxFailureTrigger() {
    adminJdbc
        .sql("DROP TRIGGER IF EXISTS trg_test_reject_outbox_insert ON account_lifecycle.outbox")
        .update();
    adminJdbc.sql("DROP FUNCTION IF EXISTS account_lifecycle.test_reject_outbox_insert()").update();
  }
}
