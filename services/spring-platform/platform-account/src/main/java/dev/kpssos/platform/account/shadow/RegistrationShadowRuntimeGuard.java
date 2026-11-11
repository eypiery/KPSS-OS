package dev.kpssos.platform.account.shadow;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import javax.sql.DataSource;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * A <b>VERIFY-ONLY</b> W2-D runtime privilege check (remediation of Codex
 * {@code W2_D_RECONCILER_RUNTIME_SELF_REGRANT}). It asserts, through the Account Lifecycle
 * runtime datasource, that the runtime role holds EXACTLY its canonical W2-D capability:
 *
 * <ul>
 *   <li>EXECUTE on {@code account_lifecycle.consume_account_registration(text,uuid,uuid,text)} and on its
 *       V013 digest-bound overload {@code (text,uuid,uuid,text,text)} — an operator containing the
 *       consume path revokes BOTH;
 *   <li>SELECT on {@code account_lifecycle.account_registration_receipt};
 *   <li>NO raw {@code INSERT} / {@code UPDATE} / {@code DELETE} on that receipt;
 *   <li>NO EXECUTE on the SECURITY DEFINER routine
 *       {@code account_lifecycle.reconcile_shadow_privileges()} — so the runtime can never
 *       restore an operator-revoked privilege.
 * </ul>
 *
 * <p>It <b>never</b> {@code GRANT}s, {@code REVOKE}s, runs DDL, or invokes an owner-definer
 * routine — it only reads {@code has_*_privilege(...)} from the catalog. It fails closed
 * (throws {@link PlatformConfigurationException}) when the capability is missing or excess;
 * the operator / schema owner is the only party that can repair it (via
 * {@code SELECT account_lifecycle.reconcile_shadow_privileges()} run as the schema owner).
 * The accepted W2-B {@code AccountLifecycleRuntimePrivilegeGuard} is untouched and still owns
 * the standing / transition excess-DML check.
 *
 * <p>W2-D ships no runtime trigger; a future Stage-4 execution entrypoint calls this once at
 * start (fail-closed), the same way W2-C's classes are unwired-but-ready.
 */
public final class RegistrationShadowRuntimeGuard {

  private static final String VERIFY_SQL =
      "SELECT"
          + "      COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.consume_account_registration(text,uuid,uuid,text)'), 'EXECUTE'), false)"
          // V013 — the digest-bound consume path the store uses (W2_D_RECEIPT_CONFLICTING_PAYLOAD_MASKING).
          + "  AND COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.consume_account_registration(text,uuid,uuid,text,text)'), 'EXECUTE'), false)"
          + "  AND COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_registration_receipt'), 'SELECT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_registration_receipt'), 'INSERT'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_registration_receipt'), 'UPDATE'), false)"
          + "  AND NOT COALESCE(has_table_privilege(to_regclass('account_lifecycle.account_registration_receipt'), 'DELETE'), false)"
          + "  AND NOT COALESCE(has_function_privilege("
          + "        to_regprocedure('account_lifecycle.reconcile_shadow_privileges()'), 'EXECUTE'), false)";

  private RegistrationShadowRuntimeGuard() {}

  /**
   * @throws PlatformConfigurationException when the W2-D runtime capability is missing OR
   *     over-broad. Never repairs.
   */
  public static void verify(DataSource accountRuntimeDataSource) {
    JdbcTemplate jdbc = new JdbcTemplate(accountRuntimeDataSource);
    jdbc.setQueryTimeout(5); // seconds — bounded, read-only

    Boolean adequate;
    try {
      adequate = jdbc.queryForObject(VERIFY_SQL, Boolean.class);
    } catch (DataAccessException verifyFailed) {
      throw new PlatformConfigurationException(
          "the Account Lifecycle registration-shadow runtime capability could not be verified —"
              + " the account_lifecycle schema / V006-V007 objects are missing or unreadable."
              + " Run the platform migrations, then"
              + " `SELECT account_lifecycle.reconcile_shadow_privileges()` as the account_lifecycle"
              + " schema owner, and restart.");
    }

    if (!Boolean.TRUE.equals(adequate)) {
      throw new PlatformConfigurationException(
          "the Account Lifecycle registration-shadow runtime role does not match its canonical"
              + " least-privilege boundary (expected: EXECUTE consume_account_registration + SELECT"
              + " account_registration_receipt; NO raw receipt INSERT/UPDATE/DELETE; NO EXECUTE"
              + " reconcile_shadow_privileges). Only the schema owner may repair it via"
              + " `SELECT account_lifecycle.reconcile_shadow_privileges()`.");
    }
  }
}
