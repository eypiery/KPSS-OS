package dev.kpssos.platform.account.deletion;

import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountEventCorrelation;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.StaleAccountStandingVersionException;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountDeletionRequestStore}, bound to the Account Lifecycle
 * runtime datasource. One call of the {@code SECURITY DEFINER} primitive in ONE transaction; the
 * runtime role holds no raw DML anywhere. SQLSTATEs are classified, never English messages.
 */
public final class PostgresAccountDeletionRequestStore implements AccountDeletionRequestStore {

  private static final String STALE_VERSION = "AS001";
  private static final String NOT_ALLOWED = "AS003";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresAccountDeletionRequestStore(DataSource accountRuntimeDataSource) {
    this.jdbc = JdbcClient.create(accountRuntimeDataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(accountRuntimeDataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public AccountStanding requestDeletion(UUID userId, long expectedVersion, String reason) {
    if (userId == null || expectedVersion < 0) {
      throw new IllegalArgumentException("a user id and a non-negative expected version are required");
    }
    try {
      return tx.execute(
          status -> {
            AccountEventCorrelation.bindToCurrentTransaction(jdbc);
            return jdbc.sql(
                    "SELECT user_id, standing, status_version, created_at, updated_at"
                        + " FROM account_lifecycle.request_account_deletion(?::uuid, ?, ?)")
                .params(userId.toString(), expectedVersion, reason)
                .query(
                    (rs, n) ->
                        new AccountStanding(
                            UUID.fromString(rs.getString("user_id")),
                            AccountStandingState.fromWire(rs.getString("standing")),
                            rs.getLong("status_version"),
                            rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                            rs.getObject("updated_at", OffsetDateTime.class).toInstant()))
                .single();
          });
    } catch (DataAccessException failure) {
      String state = sqlState(failure);
      if (STALE_VERSION.equals(state)) {
        throw new StaleAccountStandingVersionException(
            "expected account status version " + expectedVersion + " does not match the current standing");
      }
      if (NOT_ALLOWED.equals(state)) {
        throw new AccountDeletionRequestNotAllowedException();
      }
      throw failure;
    }
  }

  private static String sqlState(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
  }
}
