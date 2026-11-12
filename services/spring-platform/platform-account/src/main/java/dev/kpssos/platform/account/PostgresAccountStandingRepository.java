package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountStandingRepository}, bound to the Account Lifecycle
 * context's OWN {@code ContextBoundDataSource} ({@code search_path} pinned to
 * {@code account_lifecycle}, non-privileged role). It never reaches the foundation
 * {@code RuntimeDatabase} or a sibling schema.
 *
 * <p>Every Account-owned object reference — reads and the write primitives alike — is
 * schema-qualified to {@code account_lifecycle.*}, so a read can never resolve against a
 * decoy in another schema even if {@code search_path} were altered (W2-B —
 * W2_B_SCHEMA_CONFIGURATION_CONFLICT defence in depth).
 *
 * <p>The runtime role has <b>no raw DML</b> on the authoritative tables — only {@code SELECT}
 * plus {@code EXECUTE} on two {@code SECURITY DEFINER} primitives
 * ({@code account_lifecycle.bootstrap_active_standing} /
 * {@code account_lifecycle.apply_standing_transition}, provisioned by {@code V004}). Every
 * standing / version mutation is therefore structurally inseparable, in the database, from
 * exactly one immutable transition fact — repository discipline is no longer the boundary
 * (Wave 2 W2-B — W2_B_AUDIT_COMPLETENESS_BYPASS).
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate.
 */
public class PostgresAccountStandingRepository implements AccountStandingRepository {

  /** SQLSTATE the {@code apply_standing_transition} primitive raises for a stale expected version. */
  private static final String STALE_VERSION_SQLSTATE = "AS001";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountStandingRepository(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<AccountStanding> findByUserId(UUID userId) {
    return jdbc
        .sql(
            "SELECT user_id, standing, status_version, created_at, updated_at"
                + " FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
        .param(userId.toString())
        .query(PostgresAccountStandingRepository::mapStanding)
        .optional();
  }

  @Override
  public boolean isGloballyLocked(UUID userId) {
    return Boolean.TRUE.equals(
        jdbc.sql(
                "SELECT EXISTS (SELECT 1 FROM account_lifecycle.account_restriction"
                    + " WHERE user_id = ?::uuid AND restriction = 'global_lock')")
            .param(userId.toString())
            .query(Boolean.class)
            .single());
  }

  @Override
  public AccountStanding bootstrapActive(UUID userId, String reason) {
    // The primitive is atomic: INSERT active@0 + its first transition row, ON CONFLICT DO
    // NOTHING (an existing pending_deletion / terminated row is returned unchanged — never
    // resurrected as active), then return the resulting standing.
    return tx.execute(
        status ->
            jdbc.sql(
                    "SELECT user_id, standing, status_version, created_at, updated_at"
                        + " FROM account_lifecycle.bootstrap_active_standing(?::uuid, ?)")
                .params(userId.toString(), reason)
                .query(PostgresAccountStandingRepository::mapStanding)
                .single());
  }

  @Override
  public AccountStanding applyTransition(
      UUID userId, long expectedVersion, AccountStandingState newStanding, String reason) {
    if (expectedVersion < 0) {
      throw new IllegalArgumentException("expectedVersion must not be negative");
    }
    try {
      // The primitive validates expected == durable status_version (FOR UPDATE), advances to
      // expected + 1, appends exactly one immutable transition row and returns the standing —
      // atomically. A stale expected version raises SQLSTATE AS001 and the newer standing is
      // never overwritten.
      // Since V013 the primitive also appends the account.status.changed outbox row in the same
      // call; a strict inbound correlation id is handed to it transaction-locally (it falls back
      // to the event's own id — a root operation — when there is none).
      return tx.execute(
          status -> {
            AccountEventCorrelation.bindToCurrentTransaction(jdbc);
            return jdbc.sql(
                    "SELECT user_id, standing, status_version, created_at, updated_at"
                        + " FROM account_lifecycle.apply_standing_transition(?::uuid, ?, ?, ?)")
                .params(userId.toString(), expectedVersion, newStanding.wireValue(), reason)
                .query(PostgresAccountStandingRepository::mapStanding)
                .single();
          });
    } catch (DataAccessException failure) {
      if (isStaleStandingVersion(failure)) {
        throw new StaleAccountStandingVersionException(
            "expected account status version "
                + expectedVersion
                + " does not match the current standing");
      }
      if (AccountLifecycleSqlStates.NOT_PERMITTED.equals(AccountLifecycleSqlStates.of(failure))) {
        throw new IllegalAccountStandingTransitionException();
      }
      throw failure;
    }
  }

  @Override
  public List<AccountStandingTransition> transitionsFor(UUID userId) {
    return jdbc
        .sql(
            "SELECT transition_id, user_id, previous_standing, new_standing, status_version, reason, occurred_at, actor_reference"
                + " FROM account_lifecycle.account_standing_transition WHERE user_id = ?::uuid"
                + " ORDER BY status_version, occurred_at")
        .param(userId.toString())
        .query(
            (rs, n) ->
                new AccountStandingTransition(
                    UUID.fromString(rs.getString("transition_id")),
                    UUID.fromString(rs.getString("user_id")),
                    parseNullableState(rs.getString("previous_standing")),
                    AccountStandingState.fromWire(rs.getString("new_standing")),
                    rs.getLong("status_version"),
                    rs.getString("reason"),
                    rs.getObject("occurred_at", OffsetDateTime.class).toInstant(),
                    rs.getString("actor_reference")))
        .list();
  }

  private static AccountStanding mapStanding(java.sql.ResultSet rs, int rowNum) throws SQLException {
    return new AccountStanding(
        UUID.fromString(rs.getString("user_id")),
        AccountStandingState.fromWire(rs.getString("standing")),
        rs.getLong("status_version"),
        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
        rs.getObject("updated_at", OffsetDateTime.class).toInstant());
  }

  private static AccountStandingState parseNullableState(String wire) {
    return wire == null ? null : AccountStandingState.fromWire(wire);
  }

  /** True iff the failure chain carries the {@code apply_standing_transition} stale-version SQLSTATE. */
  private static boolean isStaleStandingVersion(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sqlException
          && STALE_VERSION_SQLSTATE.equals(sqlException.getSQLState())) {
        return true;
      }
    }
    return false;
  }
}
