package dev.kpssos.platform.account;

import dev.kpssos.contracts.generated.AccountStandingState;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link AccountStandingRepository}, bound to the Account Lifecycle
 * context's OWN {@code ContextBoundDataSource} ({@code search_path = account_lifecycle},
 * non-privileged role). It never reaches the foundation {@code RuntimeDatabase} or a sibling
 * schema.
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. Multi-statement writes run
 * in one local transaction on THIS datasource (a dedicated {@link DataSourceTransactionManager},
 * the same pattern the foundation worker queue uses).
 */
public class PostgresAccountStandingRepository implements AccountStandingRepository {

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
                + " FROM account_standing WHERE user_id = ?::uuid")
        .param(userId.toString())
        .query(PostgresAccountStandingRepository::mapStanding)
        .optional();
  }

  @Override
  public AccountStanding bootstrapActive(UUID userId, String reason) {
    String safeReason = normaliseReason(reason);
    return tx.execute(
        status -> {
          int inserted =
              jdbc.sql(
                      "INSERT INTO account_standing (user_id, standing, status_version)"
                          + " VALUES (?::uuid, 'active', 0)"
                          + " ON CONFLICT (user_id) DO NOTHING")
                  .param(userId.toString())
                  .update();
          if (inserted == 1) {
            jdbc.sql(
                    "INSERT INTO account_standing_transition"
                        + " (user_id, previous_standing, new_standing, status_version, reason)"
                        + " VALUES (?::uuid, NULL, 'active', 0, ?)")
                .params(userId.toString(), safeReason)
                .update();
          }
          // The existing row when inserted == 0 — its standing is preserved, never forced active.
          return findByUserId(userId)
              .orElseThrow(() -> new IllegalStateException("account_standing row vanished mid-transaction"));
        });
  }

  @Override
  public AccountStanding applyTransition(
      UUID userId, long expectedVersion, AccountStandingState newStanding, String reason) {
    if (expectedVersion < 0) {
      throw new IllegalArgumentException("expectedVersion must not be negative");
    }
    String safeReason = normaliseReason(reason);
    return tx.execute(
        status -> {
          Optional<Row> current =
              jdbc.sql(
                      "SELECT standing, status_version FROM account_standing"
                          + " WHERE user_id = ?::uuid FOR UPDATE")
                  .param(userId.toString())
                  .query((rs, n) -> new Row(rs.getString("standing"), rs.getLong("status_version")))
                  .optional();

          if (current.isEmpty() || current.get().version() != expectedVersion) {
            throw new StaleAccountStandingVersionException(
                "expected account status version " + expectedVersion + " does not match the current standing");
          }

          long newVersion = expectedVersion + 1;
          int updated =
              jdbc.sql(
                      "UPDATE account_standing SET standing = ?, status_version = ?, updated_at = now()"
                          + " WHERE user_id = ?::uuid AND status_version = ?")
                  .params(newStanding.wireValue(), newVersion, userId.toString(), expectedVersion)
                  .update();
          if (updated != 1) {
            // A concurrent writer moved the version between the FOR UPDATE read and here is
            // impossible (row lock held), but fail closed on any surprise rather than
            // proceed to an inconsistent audit row.
            throw new StaleAccountStandingVersionException("account standing changed concurrently");
          }

          jdbc.sql(
                  "INSERT INTO account_standing_transition"
                      + " (user_id, previous_standing, new_standing, status_version, reason)"
                      + " VALUES (?::uuid, ?, ?, ?, ?)")
              .params(userId.toString(), current.get().standing(), newStanding.wireValue(), newVersion, safeReason)
              .update();

          return findByUserId(userId)
              .orElseThrow(() -> new IllegalStateException("account_standing row vanished mid-transaction"));
        });
  }

  @Override
  public List<AccountStandingTransition> transitionsFor(UUID userId) {
    return jdbc
        .sql(
            "SELECT transition_id, user_id, previous_standing, new_standing, status_version, reason, occurred_at"
                + " FROM account_standing_transition WHERE user_id = ?::uuid"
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
                    rs.getObject("occurred_at", OffsetDateTime.class).toInstant()))
        .list();
  }

  private static AccountStanding mapStanding(java.sql.ResultSet rs, int rowNum) throws java.sql.SQLException {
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

  /** A short technical marker — bounded to the column CHECK (1..100), never business metadata. */
  private static String normaliseReason(String reason) {
    String value = reason == null || reason.isBlank() ? "unspecified" : reason.strip();
    return value.length() > 100 ? value.substring(0, 100) : value;
  }

  private record Row(String standing, long version) {}
}
