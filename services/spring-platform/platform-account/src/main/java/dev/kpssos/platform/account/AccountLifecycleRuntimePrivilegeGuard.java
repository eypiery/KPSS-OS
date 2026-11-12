package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.logging.StructuredLogger;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.Map;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.Ordered;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A deterministic runtime-privilege gate for the Account Lifecycle context (Wave 2 W2-B —
 * W2_B_PROVISIONING_ORDER_CONFLICT).
 *
 * <p>{@code V003} wires the runtime role only if it exists <b>at migration time</b> (install
 * order role-before-migrate). If the role is provisioned <b>after</b> the migration, V003's
 * grants never reach it and the runtime would silently start into an unusable state. This
 * gate closes that gap — it runs immediately AFTER the foundation migration gate at startup:
 *
 * <ol>
 *   <li>it calls the idempotent {@code account_lifecycle.reconcile_runtime_privileges()}
 *       provisioner (best effort — it works once the role has EXECUTE on it) to
 *       deterministically converge the role to its least-privilege baseline;
 *   <li>it then <b>verifies the EFFECTIVE privilege boundary</b> through the runtime
 *       datasource and <b>fails closed</b> (aborts startup) for EITHER an under-privileged
 *       OR an over-privileged runtime identity — a missing required grant, or a forbidden
 *       excess grant (raw standing / audit DML). The installation contract is never "silent
 *       success + unusable runtime" and never "silent success + over-broad runtime".
 * </ol>
 */
public final class AccountLifecycleRuntimePrivilegeGuard implements ApplicationRunner, Ordered {

  /**
   * The whole expression must be {@code true}. Every object reference is schema-qualified to
   * {@code account_lifecycle}. It asserts BOTH the required grants (SELECT on the two tables,
   * EXECUTE on the two primitives) AND the absence of forbidden grants (any raw
   * INSERT/UPDATE/DELETE on the authoritative / audit table). Any missing object / grant, or
   * any forbidden grant, collapses it to {@code false} (or throws, which also fails closed).
   */
  private static final String VERIFY_SQL =
      "SELECT"
          + "  has_schema_privilege('account_lifecycle', 'USAGE')"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing_transition'), 'SELECT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing'), 'DELETE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing_transition'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing_transition'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_standing_transition'), 'DELETE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.bootstrap_active_standing(uuid,text)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.apply_standing_transition(uuid,bigint,text,text)'), 'EXECUTE'), false)"
          // Staff allow-list (V008) — same least-privilege discipline, extended to the three new
          // objects: SELECT-only on the tables, EXECUTE-only on the two sanctioned primitives.
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_entry'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_transition'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.outbox'), 'SELECT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_entry'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_entry'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_entry'), 'DELETE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_transition'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_transition'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.staff_allowlist_transition'), 'DELETE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.outbox'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.outbox'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.outbox'), 'DELETE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.grant_staff_allowlist_standing(uuid,text,text)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.revoke_staff_allowlist_standing(uuid,bigint,text,text)'), 'EXECUTE'), false)"
          // V013 — the narrow deletion request + the account.* event relay seams (EXECUTE only),
          // and NO direct EXECUTE on the internal transition / event-append helpers.
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.request_account_deletion(uuid,bigint,text)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.claim_account_event_outbox(integer)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.mark_account_event_outbox_processed(uuid)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.mark_account_event_outbox_failed(uuid,text)'), 'EXECUTE'), false)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.transition_standing_with_event(uuid,bigint,text,text,text)'), 'EXECUTE'), true)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.append_account_status_changed(uuid,text,bigint,text)'), 'EXECUTE'), true)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.append_account_deletion_requested(uuid,text)'), 'EXECUTE'), true)"
          // V014 — the W2-OWN-1 staff termination primitive and the W2-OWN-2 restriction primitive (EXECUTE only),
          // SELECT-only on the restriction tables, and NO EXECUTE on the new internal transition core / event appenders.
          // V015 (W2-OWN-5) — the cancellation / system-termination primitives take the validated grace window as an
          // argument (EXECUTE only); the V014 row-reading overloads and the policy table no longer exist; NO EXECUTE on
          // the internal window-bound helper.
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction'), 'SELECT'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction_transition'), 'SELECT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction'), 'DELETE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction_transition'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction_transition'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_restriction_transition'), 'DELETE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.cancel_account_deletion(uuid,bigint,text,integer)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.terminate_expired_account_deletion(uuid,bigint,text,integer)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.terminate_account_by_staff(uuid,bigint,uuid,text)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.change_account_restriction(uuid,bigint,text,text,uuid,text)'), 'EXECUTE'), false)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.transition_standing_audited(uuid,bigint,text,text,text,text)'), 'EXECUTE'), true)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.append_account_deletion_cancelled(uuid,text,bigint,text)'), 'EXECUTE'), true)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.append_account_restrictions_changed(uuid,text,text,text[],bigint)'), 'EXECUTE'), true)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.deletion_grace_window(integer)'), 'EXECUTE'), true)";

  private final ContextBoundDataSource dataSource;
  private final StructuredLogger log;

  public AccountLifecycleRuntimePrivilegeGuard(ContextBoundDataSource dataSource, StructuredLogger log) {
    this.dataSource = dataSource;
    this.log = log;
  }

  @Override
  public int getOrder() {
    // Just after the foundation migration gate (MigrationStartupRunner, HIGHEST_PRECEDENCE).
    return Ordered.HIGHEST_PRECEDENCE + 100;
  }

  @Override
  public void run(ApplicationArguments args) {
    enforce();
  }

  /** Reconcile then verify — throws {@link PlatformConfigurationException} if not usable OR over-broad. */
  public void enforce() {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource.dataSource());
    jdbc.setQueryTimeout(5); // seconds — startup gate, bounded

    try {
      jdbc.execute("SELECT account_lifecycle.reconcile_runtime_privileges()");
    } catch (DataAccessException reconcileUnavailable) {
      // the reconciler is not executable yet (role provisioned after migrate and not yet
      // reconciled by the schema owner), an older schema, or a transient error — the
      // verification below is the authority and fails closed if the role is not usable.
    }
    try {
      jdbc.execute("SELECT account_lifecycle.reconcile_staff_allowlist_privileges()");
    } catch (DataAccessException reconcileUnavailable) {
      // same reasoning as above, for the V008 staff allow-list reconciler.
    }

    Boolean adequate;
    try {
      adequate = jdbc.queryForObject(VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Account Lifecycle runtime role could not be verified against its schema — the"
              + " account_lifecycle schema / mutation primitives are missing or unreadable."
              + " Run the platform migrations, then"
              + " `SELECT account_lifecycle.reconcile_runtime_privileges()` and"
              + " `SELECT account_lifecycle.reconcile_staff_allowlist_privileges()` as the"
              + " account_lifecycle schema owner, and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Account Lifecycle runtime role does not match its canonical least-privilege"
              + " boundary (expected: schema USAGE + SELECT on the standing / transition /"
              + " staff-allowlist-entry / staff-allowlist-transition / outbox tables + EXECUTE"
              + " on bootstrap_active_standing / apply_standing_transition /"
              + " grant_staff_allowlist_standing / revoke_staff_allowlist_standing /"
              + " request_account_deletion / cancel_account_deletion / terminate_expired_account_deletion /"
              + " terminate_account_by_staff / change_account_restriction / the account-event relay primitives"
              + " + SELECT on the restriction tables + NO EXECUTE on the"
              + " internal transition / event-append helpers + NO raw"
              + " INSERT/UPDATE/DELETE on any of those tables). Provision the role BEFORE"
              + " running the platform migrations, or run"
              + " `SELECT account_lifecycle.reconcile_runtime_privileges()` and"
              + " `SELECT account_lifecycle.reconcile_staff_allowlist_privileges()` as the"
              + " account_lifecycle schema owner, and restart.");
    }

    log.info(
        "account.runtime.privileges.verified",
        "Account Lifecycle runtime role provisioned with least privilege",
        Map.of("schema", dataSource.schema()));
  }
}
