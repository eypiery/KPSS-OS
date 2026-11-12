package dev.kpssos.platform.account.deletion;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountDeletionGracePeriod;
import dev.kpssos.platform.account.AccountEventCorrelation;
import dev.kpssos.platform.account.AccountGloballyLockedException;
import dev.kpssos.platform.account.AccountLifecycleSqlStates;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import dev.kpssos.platform.foundation.error.ForbiddenException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountDeletionCancellationStore} and {@link AccountTerminationStore}, bound to the Account
 * Lifecycle runtime datasource. Each command is ONE call of a V014 / V015 {@code SECURITY DEFINER} primitive in ONE
 * transaction;
 * the runtime role holds no raw DML anywhere. SQLSTATEs are classified ({@link AccountLifecycleSqlStates}), never English
 * messages. The expired-request listing is a plain read over tables the runtime may SELECT. The grace window (W2-OWN-5) is
 * the validated {@link AccountDeletionGracePeriod}, passed to the database as whole days.
 */
public final class PostgresAccountDeletionLifecycleStore implements AccountDeletionCancellationStore, AccountTerminationStore {

  private static final String STANDING_COLUMNS = "SELECT user_id, standing, status_version, created_at, updated_at";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountDeletionLifecycleStore(DataSource accountRuntimeDataSource) {
    this.jdbc = JdbcClient.create(accountRuntimeDataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(accountRuntimeDataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public AccountStanding cancelDeletion(UUID userId, long expectedVersion, String reason, AccountDeletionGracePeriod gracePeriod) {
    requireArguments(userId, expectedVersion);
    int graceDays = requireGrace(gracePeriod);
    return run(
        expectedVersion,
        () -> jdbc.sql(STANDING_COLUMNS + " FROM account_lifecycle.cancel_account_deletion(?::uuid, ?, ?, ?)")
            .params(userId.toString(), expectedVersion, reason, graceDays),
        AccountDeletionCancellationNotAllowedException::new,
        AccountDeletionGraceWindowException.Reason.EXPIRED);
  }

  @Override
  public AccountStanding terminateExpired(UUID userId, long expectedVersion, String reason, AccountDeletionGracePeriod gracePeriod) {
    requireArguments(userId, expectedVersion);
    int graceDays = requireGrace(gracePeriod);
    return run(
        expectedVersion,
        () -> jdbc.sql(STANDING_COLUMNS + " FROM account_lifecycle.terminate_expired_account_deletion(?::uuid, ?, ?, ?)")
            .params(userId.toString(), expectedVersion, reason, graceDays),
        AccountTerminationNotAllowedException::new,
        AccountDeletionGraceWindowException.Reason.NOT_EXPIRED);
  }

  @Override
  public AccountStanding terminateByStaff(UUID userId, long expectedVersion, UUID staffUserId, String reason) {
    requireArguments(userId, expectedVersion);
    if (staffUserId == null) {
      throw new IllegalArgumentException("a staff principal is required");
    }
    return run(
        expectedVersion,
        () -> jdbc.sql(STANDING_COLUMNS + " FROM account_lifecycle.terminate_account_by_staff(?::uuid, ?, ?::uuid, ?)")
            .params(userId.toString(), expectedVersion, staffUserId.toString(), reason),
        AccountTerminationNotAllowedException::new,
        AccountDeletionGraceWindowException.Reason.NOT_EXPIRED);
  }

  @Override
  public List<UUID> expiredPendingDeletions(AccountDeletionGracePeriod gracePeriod, int limit) {
    int graceDays = requireGrace(gracePeriod);
    int bounded = Math.max(1, Math.min(limit, 200));
    return jdbc.sql(
            """
            SELECT s.user_id
              FROM account_lifecycle.account_standing s
              JOIN LATERAL (
                    SELECT t.occurred_at
                      FROM account_lifecycle.account_standing_transition t
                     WHERE t.user_id = s.user_id
                       AND t.new_standing = 'pending_deletion'
                     ORDER BY t.status_version DESC, t.occurred_at DESC
                     LIMIT 1) r ON true
             WHERE s.standing = 'pending_deletion'
               AND now() >= r.occurred_at + make_interval(days => ?)
             ORDER BY r.occurred_at, s.user_id
             LIMIT ?
            """)
        .params(graceDays, bounded)
        .query((rs, n) -> UUID.fromString(rs.getString("user_id")))
        .list();
  }

  private AccountStanding run(
      long expectedVersion,
      Supplier<JdbcClient.StatementSpec> statement,
      Supplier<RuntimeException> notPermitted,
      AccountDeletionGraceWindowException.Reason graceRefusal) {
    try {
      return tx.execute(
          status -> {
            AccountEventCorrelation.bindToCurrentTransaction(jdbc);
            return statement.get().query(PostgresAccountDeletionLifecycleStore::mapStanding).single();
          });
    } catch (DataAccessException failure) {
      String state = AccountLifecycleSqlStates.of(failure);
      if (AccountLifecycleSqlStates.STALE_VERSION.equals(state)) {
        throw new StaleAccountStandingVersionException(
            "expected account status version " + expectedVersion + " does not match the current standing");
      }
      if (AccountLifecycleSqlStates.NOT_PERMITTED.equals(state)) {
        throw notPermitted.get();
      }
      if (AccountLifecycleSqlStates.GRACE_WINDOW.equals(state)) {
        throw new AccountDeletionGraceWindowException(graceRefusal);
      }
      if (AccountLifecycleSqlStates.GRACE_POLICY_UNDEFINED.equals(state)) {
        throw new AccountDeletionGracePolicyUndefinedException();
      }
      if (AccountLifecycleSqlStates.GLOBALLY_LOCKED.equals(state)) {
        throw new AccountGloballyLockedException();
      }
      if (AccountLifecycleSqlStates.NOT_STAFF.equals(state)) {
        throw new ForbiddenException("Access denied");
      }
      throw failure;
    }
  }

  private static int requireGrace(AccountDeletionGracePeriod gracePeriod) {
    if (gracePeriod == null) {
      throw new IllegalArgumentException("a validated deletion grace window is required");
    }
    return gracePeriod.days();
  }

  private static void requireArguments(UUID userId, long expectedVersion) {
    if (userId == null || expectedVersion < 0) {
      throw new IllegalArgumentException("a user id and a non-negative expected version are required");
    }
  }

  private static AccountStanding mapStanding(ResultSet rs, int rowNum) throws SQLException {
    return new AccountStanding(
        UUID.fromString(rs.getString("user_id")),
        AccountStandingState.fromWire(rs.getString("standing")),
        rs.getLong("status_version"),
        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
        rs.getObject("updated_at", OffsetDateTime.class).toInstant());
  }
}
