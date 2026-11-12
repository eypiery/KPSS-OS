package dev.kpssos.platform.account.restriction;

import dev.kpssos.contracts.generated.AccountRestriction;
import dev.kpssos.contracts.generated.AccountRestrictionChange;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountEventCorrelation;
import dev.kpssos.platform.account.AccountLifecycleSqlStates;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.sql.Array;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountRestrictionStore}, bound to the Account Lifecycle runtime datasource. Reads are
 * schema-qualified SELECTs; the ONE mutation is a call of the V014 {@code SECURITY DEFINER} primitive in ONE transaction
 * (the runtime holds no raw DML on any restriction table). SQLSTATEs are classified, never English messages.
 */
public final class PostgresAccountRestrictionStore implements AccountRestrictionStore {

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountRestrictionStore(DataSource accountRuntimeDataSource) {
    this.jdbc = JdbcClient.create(accountRuntimeDataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(accountRuntimeDataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<AccountRestrictions> current(UUID userId) {
    if (userId == null) {
      return Optional.empty();
    }
    return jdbc.sql(
            """
            SELECT s.user_id, s.standing, s.status_version,
                   ARRAY(SELECT r.restriction FROM account_lifecycle.account_restriction r
                          WHERE r.user_id = s.user_id ORDER BY r.restriction) AS restrictions
              FROM account_lifecycle.account_standing s
             WHERE s.user_id = ?::uuid
            """)
        .param(userId.toString())
        .query(
            (rs, n) ->
                new AccountRestrictions(
                    UUID.fromString(rs.getString("user_id")),
                    AccountStandingState.fromWire(rs.getString("standing")),
                    rs.getLong("status_version"),
                    restrictionSet(rs.getArray("restrictions"))))
        .optional();
  }

  @Override
  public AccountRestrictions change(
      UUID userId, long expectedVersion, AccountRestriction restriction, AccountRestrictionChange change, UUID staffUserId, String reason) {
    if (userId == null || expectedVersion < 0 || restriction == null || change == null || staffUserId == null) {
      throw new IllegalArgumentException("a user id, a non-negative expected version, a restriction, a change and a staff principal are required");
    }
    try {
      return tx.execute(
          status -> {
            AccountEventCorrelation.bindToCurrentTransaction(jdbc);
            return jdbc.sql(
                    "SELECT user_id, standing, status_version, restrictions"
                        + " FROM account_lifecycle.change_account_restriction(?::uuid, ?, ?, ?, ?::uuid, ?)")
                .params(userId.toString(), expectedVersion, restriction.wireValue(), change.wireValue(), staffUserId.toString(), reason)
                .query(
                    (rs, n) ->
                        new AccountRestrictions(
                            UUID.fromString(rs.getString("user_id")),
                            AccountStandingState.fromWire(rs.getString("standing")),
                            rs.getLong("status_version"),
                            restrictionSet(rs.getArray("restrictions"))))
                .single();
          });
    } catch (DataAccessException failure) {
      String state = AccountLifecycleSqlStates.of(failure);
      if (AccountLifecycleSqlStates.STALE_VERSION.equals(state)) {
        throw new StaleAccountStandingVersionException(
            "expected account status version " + expectedVersion + " does not match the current account version");
      }
      if (AccountLifecycleSqlStates.NOT_PERMITTED.equals(state)) {
        throw new AccountRestrictionChangeNotAllowedException();
      }
      if (AccountLifecycleSqlStates.RESTRICTION_UNCHANGED.equals(state)) {
        throw new AccountRestrictionUnchangedException();
      }
      if (AccountLifecycleSqlStates.NOT_STAFF.equals(state)) {
        throw new ForbiddenException("Access denied");
      }
      throw failure;
    }
  }

  @Override
  public List<AccountRestrictionTransition> transitionsFor(UUID userId) {
    return jdbc.sql(
            "SELECT transition_id, user_id, restriction, restriction_change, status_version, actor_reference, reason, occurred_at"
                + " FROM account_lifecycle.account_restriction_transition WHERE user_id = ?::uuid"
                + " ORDER BY status_version, occurred_at")
        .param(userId.toString())
        .query(
            (rs, n) ->
                new AccountRestrictionTransition(
                    UUID.fromString(rs.getString("transition_id")),
                    UUID.fromString(rs.getString("user_id")),
                    AccountRestriction.fromWire(rs.getString("restriction")),
                    AccountRestrictionChange.fromWire(rs.getString("restriction_change")),
                    rs.getLong("status_version"),
                    rs.getString("actor_reference"),
                    rs.getString("reason"),
                    rs.getObject("occurred_at", OffsetDateTime.class).toInstant()))
        .list();
  }

  private static Set<AccountRestriction> restrictionSet(Array array) throws SQLException {
    Set<AccountRestriction> out = EnumSet.noneOf(AccountRestriction.class);
    if (array == null) {
      return out;
    }
    try {
      for (Object wire : (Object[]) array.getArray()) {
        out.add(AccountRestriction.fromWire(String.valueOf(wire)));
      }
    } finally {
      array.free();
    }
    return out;
  }
}
