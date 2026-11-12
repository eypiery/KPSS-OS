package dev.kpssos.platform.account;

import dev.kpssos.platform.account.deletion.PostgresAccountDeletionLifecycleStore;
import dev.kpssos.platform.account.deletion.PostgresAccountDeletionRequestStore;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.util.UUID;
import javax.sql.DataSource;

/**
 * Test-only seeding through the REAL V014 primitives, as the runtime role — never by raw DML and never through a
 * transition the W2-OWN-1 matrix forbids. Since V014 the generic {@code apply_standing_transition} performs only
 * {@code active <-> suspended}, so a test that needs {@code pending_deletion} / {@code terminated} reaches it the way
 * production would: the deletion request, then an explicit staff termination by a fresh synthetic staff principal.
 * Every identifier is synthetic.
 */
public final class AccountLifecycleSeeds {

  private AccountLifecycleSeeds() {}

  /** {@code active | suspended -> pending_deletion} through {@code request_account_deletion}. */
  public static AccountStanding requestDeletion(DataSource runtime, UUID user) {
    AccountStanding current = new PostgresAccountStandingRepository(runtime).findByUserId(user).orElseThrow();
    return new PostgresAccountDeletionRequestStore(runtime).requestDeletion(user, current.statusVersion(), "seed.request");
  }

  /**
   * A fresh, active synthetic staff principal on the V008 allow-list, whose OWN account standing is bootstrapped
   * {@code active} (V014 {@code active_staff_principal}: staff power requires the actor's own account to be active and
   * unlocked; a staff principal with no standing row fails closed).
   */
  public static UUID grantFreshStaff(DataSource runtime) {
    UUID staff = UUID.randomUUID();
    new PostgresAccountStandingRepository(runtime).bootstrapActive(staff, "seed.staff_account");
    new PostgresStaffAllowlistRepository(runtime).grant(staff, "test:seed", "seed.staff");
    return staff;
  }

  /** A fresh staff principal on the V008 allow-list WITHOUT any account standing row (the fail-closed case). */
  public static UUID grantStaffWithoutAccount(DataSource runtime) {
    UUID staff = UUID.randomUUID();
    new PostgresStaffAllowlistRepository(runtime).grant(staff, "test:seed", "seed.staff");
    return staff;
  }

  /** {@code pending_deletion -> terminated} through {@code terminate_account_by_staff} (requesting deletion first if needed). */
  public static AccountStanding terminate(DataSource runtime, UUID user) {
    PostgresAccountStandingRepository repo = new PostgresAccountStandingRepository(runtime);
    AccountStanding current = repo.findByUserId(user).orElseThrow();
    if (current.standing() != dev.kpssos.contracts.generated.AccountStandingState.PendingDeletion) {
      current = requestDeletion(runtime, user);
    }
    return new PostgresAccountDeletionLifecycleStore(runtime)
        .terminateByStaff(user, current.statusVersion(), grantFreshStaff(runtime), "seed.terminate");
  }

  /**
   * Test-only time travel for the W2-OWN-5 grace window (decided 2026-11-11 by delegated owner authority): the window is
   * measured in the database from the immutable audit row of the accepted deletion request, so a test that needs "the
   * request is N days old" moves THAT row's {@code occurred_at} back by {@code age}. The append-only trigger is suspended
   * for this one UPDATE only, inside one owner transaction (the schema owner owns the table); production has no such path
   * (the runtime holds no DML on the audit table and no trigger privilege).
   */
  public static void backdateDeletionRequest(DataSource owner, UUID user, Duration age) {
    try (Connection c = owner.getConnection()) {
      c.setAutoCommit(false);
      try (Statement st = c.createStatement();
          PreparedStatement ps =
              c.prepareStatement(
                  "UPDATE account_lifecycle.account_standing_transition t SET occurred_at = now() - make_interval(secs => ?)"
                      + " WHERE t.transition_id = (SELECT x.transition_id FROM account_lifecycle.account_standing_transition x"
                      + " WHERE x.user_id = ?::uuid AND x.new_standing = 'pending_deletion'"
                      + " ORDER BY x.status_version DESC, x.occurred_at DESC LIMIT 1)")) {
        st.execute("ALTER TABLE account_lifecycle.account_standing_transition DISABLE TRIGGER trg_account_standing_transition_immutable");
        ps.setDouble(1, age.toSeconds());
        ps.setString(2, user.toString());
        if (ps.executeUpdate() != 1) {
          throw new IllegalStateException("no accepted deletion request to backdate for " + user);
        }
        st.execute("ALTER TABLE account_lifecycle.account_standing_transition ENABLE TRIGGER trg_account_standing_transition_immutable");
        c.commit();
      } catch (SQLException | RuntimeException failure) {
        c.rollback();
        throw failure;
      }
    } catch (SQLException e) {
      throw new IllegalStateException("could not backdate the deletion request", e);
    }
  }
}
