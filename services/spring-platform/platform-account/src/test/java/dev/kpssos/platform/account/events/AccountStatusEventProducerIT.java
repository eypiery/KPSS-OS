package dev.kpssos.platform.account.events;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.PostgresAccountStandingRepository;
import dev.kpssos.platform.account.PostgresStaffAllowlistRepository;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.outbox.EventBackbone;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRelay;
import dev.kpssos.platform.foundation.outbox.RelayResult;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — Wave 2 gap S1: {@code account.status.changed} is produced IN THE SAME CALL
 * as the standing transition (V013), and the unchanged Wave-1 {@link OutboxRelay} drains exactly
 * the {@code account.*} rows of the context outbox.
 */
class AccountStatusEventProducerIT {

  private AccountLifecycleProvisioning p;
  private ContextBoundDataSource runtime;
  private PostgresAccountStandingRepository repo;
  private JdbcClient owner;

  @BeforeEach
  void setUp() {
    p = AccountLifecycleProvisioning.migrated();
    runtime = p.runtimeDataSource();
    repo = new PostgresAccountStandingRepository(runtime.dataSource());
    owner = JdbcClient.create(p.ownerConnection());
  }

  @AfterEach
  void tearDown() {
    if (p != null) p.close();
  }

  private List<String> statusEnvelopes(UUID user) {
    return owner
        .sql(
            "SELECT envelope::text FROM account_lifecycle.outbox WHERE event_type = 'account.status.changed'"
                + " AND aggregate_id = ? ORDER BY outbox_seq")
        .param(user.toString())
        .query(String.class)
        .list();
  }

  private long outboxCount() {
    return owner.sql("SELECT count(*)::bigint FROM account_lifecycle.outbox").query(Long.class).single();
  }

  @Test
  void aCommittedTransitionWritesExactlyOneSchemaValidStatusEventCarryingTheStatusVersion() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    assertThat(statusEnvelopes(user)).as("a bootstrap is not a status CHANGE").isEmpty();

    AccountStanding suspended = repo.applyTransition(user, 0, AccountStandingState.Suspended, "s1-test");
    AccountStanding reactivated = repo.applyTransition(user, 1, AccountStandingState.Active, "s1-test");

    List<String> envelopes = statusEnvelopes(user);
    assertThat(envelopes).hasSize(2);
    JsonNode first = AccountEventContract.parse(envelopes.get(0));
    JsonNode second = AccountEventContract.parse(envelopes.get(1));
    AccountEventContract.assertStatusChangedParity(first);
    AccountEventContract.assertStatusChangedParity(second);

    assertThat(first.get("aggregateVersion").asLong()).isEqualTo(suspended.statusVersion()).isEqualTo(1);
    assertThat(first.get("payload").get("standing").asText()).isEqualTo("suspended");
    assertThat(first.get("payload").get("change").asText()).isEqualTo("suspended");
    assertThat(second.get("aggregateVersion").asLong()).isEqualTo(reactivated.statusVersion()).isEqualTo(2);
    assertThat(second.get("payload").get("standing").asText()).isEqualTo("active");
    assertThat(second.get("payload").get("change").asText()).isEqualTo("reactivated");
    assertThat(first.get("causationId").isNull()).isTrue();
    assertThat(first.get("correlationId").asText()).as("no inbound correlation -> a root fact").isEqualTo(first.get("eventId").asText());
  }

  @Test
  void theChangeDiscriminatorCoversEveryTargetStanding() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    // V014: pending_deletion / terminated are reachable only through their dedicated primitives (W2-OWN-1)
    dev.kpssos.platform.account.AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user);
    dev.kpssos.platform.account.AccountLifecycleSeeds.terminate(runtime.dataSource(), user);
    List<String> changes = new ArrayList<>();
    for (String json : statusEnvelopes(user)) {
      JsonNode e = AccountEventContract.parse(json);
      AccountEventContract.assertStatusChangedParity(e);
      changes.add(e.get("payload").get("change").asText());
    }
    assertThat(changes).containsExactly("deletion_requested", "terminated");
  }

  @Test
  void aRolledBackTransitionLeavesNoOutboxRowAndNoStandingChange() throws Exception {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    long before = outboxCount();
    try (Connection c = runtime.dataSource().getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement ps =
          c.prepareStatement("SELECT * FROM account_lifecycle.apply_standing_transition(?::uuid, 0, 'suspended', 'rollback-test')")) {
        ps.setString(1, user.toString());
        ps.executeQuery().close();
      }
      c.rollback();
    }
    assertThat(outboxCount()).isEqualTo(before);
    assertThat(repo.findByUserId(user).orElseThrow().standing()).isEqualTo(AccountStandingState.Active);
    assertThat(repo.transitionsFor(user)).hasSize(1);
  }

  @Test
  void aStaleCasWritesNothing() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    repo.applyTransition(user, 0, AccountStandingState.Suspended, "s1-test");
    long before = outboxCount();
    assertThatThrownBy(() -> repo.applyTransition(user, 0, AccountStandingState.Active, "stale"))
        .isInstanceOf(StaleAccountStandingVersionException.class);
    assertThat(outboxCount()).isEqualTo(before);
  }

  @Test
  void aStrictTransactionLocalCorrelationIdIsCarried_andAnInvalidOneFallsBackToARoot() throws Exception {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    try (Connection c = runtime.dataSource().getConnection()) {
      c.setAutoCommit(false);
      try (PreparedStatement set = c.prepareStatement("SELECT set_config('kpss.account_correlation_id', 'corr_S1-ok', true)")) {
        set.executeQuery().close();
      }
      try (PreparedStatement ps =
          c.prepareStatement("SELECT * FROM account_lifecycle.apply_standing_transition(?::uuid, 0, 'suspended', 'corr')")) {
        ps.setString(1, user.toString());
        ps.executeQuery().close();
      }
      c.commit();
      try (PreparedStatement set = c.prepareStatement("SELECT set_config('kpss.account_correlation_id', 'bad value; drop', true)")) {
        set.executeQuery().close();
      }
      try (PreparedStatement ps =
          c.prepareStatement("SELECT * FROM account_lifecycle.apply_standing_transition(?::uuid, 1, 'active', 'corr')")) {
        ps.setString(1, user.toString());
        ps.executeQuery().close();
      }
      c.commit();
    }
    List<String> envelopes = statusEnvelopes(user);
    JsonNode carried = AccountEventContract.parse(envelopes.get(0));
    JsonNode fallback = AccountEventContract.parse(envelopes.get(1));
    assertThat(carried.get("correlationId").asText()).isEqualTo("corr_S1-ok");
    assertThat(fallback.get("correlationId").asText()).isEqualTo(fallback.get("eventId").asText());
    AccountEventContract.assertStatusChangedParity(carried);
    AccountEventContract.assertStatusChangedParity(fallback);
  }

  @Test
  void theRuntimeCannotWriteTheOutboxOrCallTheInternalHelpersDirectly() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    JdbcClient app = runtime.jdbc();
    for (String sql :
        List.of(
            "INSERT INTO account_lifecycle.outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)"
                + " VALUES (gen_random_uuid(), 'account.status.changed', '1.0.0', 'account', 'x', '{}'::jsonb)",
            "UPDATE account_lifecycle.outbox SET processed_at = now()",
            "SELECT account_lifecycle.append_account_status_changed('" + user + "'::uuid, 'suspended', 7, 'c')",
            "SELECT account_lifecycle.append_account_deletion_requested('" + user + "'::uuid, 'c')",
            "SELECT * FROM account_lifecycle.transition_standing_with_event('" + user + "'::uuid, 0, 'suspended', 'x', 'c')")) {
      assertThatThrownBy(() -> app.sql(sql).query().listOfRows()).as(sql).hasStackTraceContaining("permission denied");
    }
    assertThat(statusEnvelopes(user)).isEmpty();
  }

  @Test
  void theUnchangedWave1RelayDrainsOnlyAccountEvents_strictEnvelopes_atLeastOnce() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    repo.applyTransition(user, 0, AccountStandingState.Suspended, "relay");
    repo.applyTransition(user, 1, AccountStandingState.Active, "relay");
    // a V008 staff allow-list audit-intent row in the SAME outbox table — never claimed by this relay
    new PostgresStaffAllowlistRepository(runtime.dataSource()).grant(UUID.randomUUID(), "actor-ref", "grant");

    Recording backbone = new Recording();
    OutboxRelay relay = AccountEventRelays.create(runtime, backbone, new ObjectMapper());
    RelayResult result = relay.drainOnce(10);

    assertThat(result.claimed()).isEqualTo(2);
    assertThat(result.published()).isEqualTo(2);
    assertThat(backbone.published).extracting(OutboxEnvelope::type).containsOnly("account.status.changed");
    assertThat(backbone.published).extracting(OutboxEnvelope::aggregateVersion).containsExactly(1L, 2L);
    backbone.published.forEach(NeutralEnvelopes::requireStrict);

    assertThat(
            owner
                .sql("SELECT count(*)::bigint FROM account_lifecycle.outbox WHERE processed_at IS NULL AND event_type LIKE 'staff_allowlist.%'")
                .query(Long.class)
                .single())
        .as("the staff allow-list audit intent is untouched")
        .isEqualTo(1);
    assertThat(
            owner
                .sql("SELECT count(*)::bigint FROM account_lifecycle.outbox WHERE processed_at IS NULL AND event_type LIKE 'account.%'")
                .query(Long.class)
                .single())
        .isZero();
    assertThat(relay.drainOnce(10).claimed()).isZero();
  }

  @Test
  void theRelayAlsoDrainsTheV014Events_cancellationAndRestrictions_inAccountClockOrder() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    dev.kpssos.platform.account.AccountLifecycleSeeds.requestDeletion(runtime.dataSource(), user); // v1: status + deletion_requested
    new dev.kpssos.platform.account.deletion.CancelAccountDeletionService(
            repo,
            new dev.kpssos.platform.account.deletion.PostgresAccountDeletionLifecycleStore(runtime.dataSource()),
            dev.kpssos.platform.account.AccountDeletionGracePeriod.standard())
        .cancel(new dev.kpssos.platform.foundation.auth.UserPrincipal(user, null, null), user); // v2: status + deletion_cancelled
    UUID staff = dev.kpssos.platform.account.AccountLifecycleSeeds.grantFreshStaff(runtime.dataSource());
    new dev.kpssos.platform.account.restriction.PostgresAccountRestrictionStore(runtime.dataSource())
        .change(
            user,
            2,
            dev.kpssos.contracts.generated.AccountRestriction.StepUpRequired,
            dev.kpssos.contracts.generated.AccountRestrictionChange.Set,
            staff,
            "relay"); // v3: restrictions.changed

    Recording backbone = new Recording();
    OutboxRelay relay = AccountEventRelays.create(runtime, backbone, new ObjectMapper());
    RelayResult result = relay.drainOnce(20);

    assertThat(result.published()).isEqualTo(5);
    assertThat(backbone.published)
        .extracting(OutboxEnvelope::type)
        .containsExactly(
            "account.status.changed",
            "account.deletion_requested",
            "account.status.changed",
            "account.deletion_cancelled",
            "account.restrictions.changed");
    backbone.published.forEach(NeutralEnvelopes::requireStrict);
    assertThat(
            owner
                .sql("SELECT count(*)::bigint FROM account_lifecycle.outbox WHERE processed_at IS NULL AND event_type LIKE 'staff_allowlist.%'")
                .query(Long.class)
                .single())
        .as("the staff allow-list audit intent of the seeding grant is untouched")
        .isEqualTo(1);
    assertThat(relay.drainOnce(20).claimed()).isZero();
  }

  @Test
  void aBackboneFailureIsRecordedAndTheRowStaysRetryable() {
    UUID user = UUID.randomUUID();
    repo.bootstrapActive(user, "seed");
    repo.applyTransition(user, 0, AccountStandingState.Suspended, "relay");

    EventBackbone broken =
        envelope -> {
          throw new IllegalStateException("transport down password=hunter2");
        };
    RelayResult failed = AccountEventRelays.create(runtime, broken, new ObjectMapper()).drainOnce(10);
    assertThat(failed.failed()).isEqualTo(1);
    String lastError =
        owner.sql("SELECT last_error FROM account_lifecycle.outbox WHERE event_type = 'account.status.changed'").query(String.class).single();
    assertThat(lastError).doesNotContain("hunter2");

    Recording backbone = new Recording();
    assertThat(AccountEventRelays.create(runtime, backbone, new ObjectMapper()).drainOnce(10).published()).isEqualTo(1);
  }

  static final class Recording implements EventBackbone {
    final List<OutboxEnvelope> published = new ArrayList<>();
    private final Set<String> seen = new HashSet<>();

    @Override
    public PublishOutcome publish(OutboxEnvelope envelope) {
      if (!seen.add(envelope.eventId())) return PublishOutcome.ALREADY_PRESENT;
      published.add(envelope);
      return PublishOutcome.PUBLISHED;
    }
  }
}
