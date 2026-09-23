package dev.kpssos.platform.account;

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
 * PostgreSQL adapter for {@link StaffAllowlistRepository}, bound to the Account Lifecycle
 * context's OWN {@code ContextBoundDataSource} (same schema, same runtime role as {@link
 * PostgresAccountStandingRepository} — no new schema, no new role, no cross-schema access).
 *
 * <p>The runtime role has <b>no raw DML</b> on {@code staff_allowlist_entry},
 * {@code staff_allowlist_transition}, or {@code outbox} — only {@code SELECT} plus {@code
 * EXECUTE} on the two {@code SECURITY DEFINER} primitives ({@code
 * account_lifecycle.grant_staff_allowlist_standing} / {@code
 * account_lifecycle.revoke_staff_allowlist_standing}, provisioned by {@code V008}), mirroring
 * V004's hardened Account Standing pattern exactly. Every grant/revoke is therefore
 * structurally inseparable, in the database, from exactly one immutable transition row AND one
 * transactional outbox audit-intent row — not merely a Java-level convention.
 *
 * <p>Explicit SQL only ({@link JdbcClient}); no JPA / Hibernate. Composition-absent: this class
 * is never a Spring bean and is not wired into {@code AccountLifecycleModule} this round (see
 * {@code StaffAllowlistNoProductionActivationTest}).
 */
public class PostgresStaffAllowlistRepository implements StaffAllowlistRepository {

  /** SQLSTATE the {@code revoke_staff_allowlist_standing} primitive raises for a stale expected version. */
  private static final String STALE_VERSION_SQLSTATE = "SA001";

  private final JdbcClient jdbc;
  private final TransactionTemplate tx;

  public PostgresStaffAllowlistRepository(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
    this.tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.tx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public Optional<StaffAllowlistEntry> findByUserId(UUID userId) {
    return jdbc
        .sql(
            "SELECT user_id, standing, status_version, created_at, updated_at"
                + " FROM account_lifecycle.staff_allowlist_entry WHERE user_id = ?::uuid")
        .param(userId.toString())
        .query(PostgresStaffAllowlistRepository::mapEntry)
        .optional();
  }

  @Override
  public StaffAllowlistEntry grant(UUID userId, String actorReference, String reason) {
    // The primitive is atomic: INSERT active@0 + its first transition row + its outbox
    // audit-intent row, ON CONFLICT DO NOTHING (an existing entry of any standing is returned
    // unchanged — no silent reactivation), then returns the resulting entry.
    return tx.execute(
        status ->
            jdbc.sql(
                    "SELECT user_id, standing, status_version, created_at, updated_at"
                        + " FROM account_lifecycle.grant_staff_allowlist_standing(?::uuid, ?, ?)")
                .params(userId.toString(), actorReference, reason)
                .query(PostgresStaffAllowlistRepository::mapEntry)
                .single());
  }

  @Override
  public StaffAllowlistEntry revoke(
      UUID userId, long expectedVersion, String actorReference, String reason) {
    if (expectedVersion < 0) {
      throw new IllegalArgumentException("expectedVersion must not be negative");
    }
    try {
      // The primitive validates expected == durable status_version (FOR UPDATE), advances to
      // expected + 1, appends exactly one immutable transition row and one outbox audit-intent
      // row, and returns the entry — atomically. A stale expected version raises SQLSTATE
      // SA001 and the current standing is never overwritten.
      return tx.execute(
          status ->
              jdbc.sql(
                      "SELECT user_id, standing, status_version, created_at, updated_at"
                          + " FROM account_lifecycle.revoke_staff_allowlist_standing(?::uuid, ?, ?, ?)")
                  .params(userId.toString(), expectedVersion, actorReference, reason)
                  .query(PostgresStaffAllowlistRepository::mapEntry)
                  .single());
    } catch (DataAccessException failure) {
      if (isStaleVersion(failure)) {
        throw new StaleStaffAllowlistVersionException(
            "expected staff allowlist status version "
                + expectedVersion
                + " does not match the current entry");
      }
      throw failure;
    }
  }

  @Override
  public List<StaffAllowlistTransition> transitionsFor(UUID userId) {
    return jdbc
        .sql(
            "SELECT transition_id, user_id, previous_standing, new_standing, status_version,"
                + " actor_reference, reason, occurred_at"
                + " FROM account_lifecycle.staff_allowlist_transition WHERE user_id = ?::uuid"
                + " ORDER BY status_version, occurred_at")
        .param(userId.toString())
        .query(
            (rs, n) ->
                new StaffAllowlistTransition(
                    UUID.fromString(rs.getString("transition_id")),
                    UUID.fromString(rs.getString("user_id")),
                    parseNullableStanding(rs.getString("previous_standing")),
                    StaffAllowlistStanding.fromWire(rs.getString("new_standing")),
                    rs.getLong("status_version"),
                    rs.getString("actor_reference"),
                    rs.getString("reason"),
                    rs.getObject("occurred_at", OffsetDateTime.class).toInstant()))
        .list();
  }

  private static StaffAllowlistEntry mapEntry(java.sql.ResultSet rs, int rowNum) throws SQLException {
    return new StaffAllowlistEntry(
        UUID.fromString(rs.getString("user_id")),
        StaffAllowlistStanding.fromWire(rs.getString("standing")),
        rs.getLong("status_version"),
        rs.getObject("created_at", OffsetDateTime.class).toInstant(),
        rs.getObject("updated_at", OffsetDateTime.class).toInstant());
  }

  private static StaffAllowlistStanding parseNullableStanding(String wire) {
    return wire == null ? null : StaffAllowlistStanding.fromWire(wire);
  }

  /** True iff the failure chain carries the {@code revoke_staff_allowlist_standing} stale-version SQLSTATE. */
  private static boolean isStaleVersion(Throwable failure) {
    for (Throwable t = failure; t != null; t = t.getCause()) {
      if (t instanceof SQLException sqlException
          && STALE_VERSION_SQLSTATE.equals(sqlException.getSQLState())) {
        return true;
      }
    }
    return false;
  }
}
