package dev.kpssos.platform.account.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.account.AccountLifecycleProvisioning;
import dev.kpssos.platform.foundation.testsupport.PostgresSupport;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — W2-E / Stage 5 LOCAL VALIDATION: the consolidated PRIVILEGE MATRIX
 * (MIGRATION_ROADMAP.md §M12.4 Stage 5 "cross-user isolation + fail-closed tests"; §M34
 * "Authorization tests pass"). Every {role × capability} cell required by the Stage-5 audit
 * scope, in ONE readable table-driven proof, re-verified against the accepted V001-V007
 * schema (unchanged by W2-E). This is re-verification evidence, not new behavior — the
 * individual facts are already proven piecemeal across {@code AccountRegistrationShadowPrivilegeIT},
 * {@code RegistrationShadowIncidentContainmentIT}, and {@code RegistrationShadowRuntimeGuardIT}.
 *
 * <p>Every cell is a catalog fact ({@code has_schema_privilege} / {@code has_function_privilege}
 * / {@code has_table_privilege}) — the SAME mechanism {@link RegistrationShadowRuntimeGuard}
 * uses to verify itself, never a raw DML attempt (those are covered behaviorally elsewhere,
 * e.g. the append-only trigger test). The schema OWNER cell for receipt UPDATE/DELETE is
 * {@code true} (PostgreSQL ownership implies the privilege was never revoked from the owner
 * role) even though the append-only trigger still functionally rejects the DML — privilege
 * existing and the operation succeeding are different facts; see
 * {@code AccountRegistrationShadowPrivilegeIT#theReceiptTableRejectsUpdateAndDeleteEvenForThePrivilegedOwner}
 * for the behavioral proof.
 */
class Stage5PrivilegeMatrixIT {

  private enum Capability {
    SCHEMA_USAGE("has_schema_privilege(%s, 'account_lifecycle', 'USAGE')"),
    EXECUTE_CONSUME(
        "has_function_privilege(%s, 'account_lifecycle.consume_account_registration(text,uuid,uuid,text)', 'EXECUTE')"),
    EXECUTE_RECONCILE("has_function_privilege(%s, 'account_lifecycle.reconcile_shadow_privileges()', 'EXECUTE')"),
    RECEIPT_SELECT("has_table_privilege(%s, 'account_lifecycle.account_registration_receipt', 'SELECT')"),
    RECEIPT_INSERT("has_table_privilege(%s, 'account_lifecycle.account_registration_receipt', 'INSERT')"),
    RECEIPT_UPDATE("has_table_privilege(%s, 'account_lifecycle.account_registration_receipt', 'UPDATE')"),
    RECEIPT_DELETE("has_table_privilege(%s, 'account_lifecycle.account_registration_receipt', 'DELETE')"),
    RECEIPT_TRUNCATE("has_table_privilege(%s, 'account_lifecycle.account_registration_receipt', 'TRUNCATE')");

    final String probeTemplate;

    Capability(String probeTemplate) {
      this.probeTemplate = probeTemplate;
    }
  }

  private record Cell(Capability capability, boolean expected) {}

  @Test
  void theFullRoleByCapabilityMatrixMatchesTheAcceptedW2dGrantModel() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String foreign = "acct_foreign_matrix_" + Long.toHexString(System.nanoTime());
      PostgresSupport.execAdmin("CREATE ROLE " + foreign + " LOGIN PASSWORD 'syn_foreign_matrix_pw'");
      try {
        JdbcClient owner = JdbcClient.create(p.ownerConnection());

        // role literal -> expected cells. Every non-owner/non-PUBLIC role must be quoted as a
        // SQL string literal for has_*_privilege's `role` argument; PUBLIC is the bare keyword
        // 'public' quoted the same way (has_*_privilege treats the literal string 'public'
        // specially, matching the PUBLIC pseudo-role — this is the documented Postgres idiom).
        Map<String, List<Cell>> matrix = new TreeMap<>();
        matrix.put(
            "'" + AccountLifecycleProvisioning.RUNTIME_ROLE + "'", // the accepted W2-D consumer identity
            List.of(
                new Cell(Capability.SCHEMA_USAGE, true),
                new Cell(Capability.EXECUTE_CONSUME, true),
                new Cell(Capability.EXECUTE_RECONCILE, false), // W2_D_RECONCILER_RUNTIME_SELF_REGRANT fix
                new Cell(Capability.RECEIPT_SELECT, true),
                new Cell(Capability.RECEIPT_INSERT, false),
                new Cell(Capability.RECEIPT_UPDATE, false),
                new Cell(Capability.RECEIPT_DELETE, false),
                new Cell(Capability.RECEIPT_TRUNCATE, false)));
        matrix.put(
            "'" + AccountLifecycleProvisioning.BACKFILL_ROLE + "'", // W2-C role — NOT the event consumer
            List.of(
                new Cell(Capability.SCHEMA_USAGE, true), // needs USAGE for its OWN W2-C objects
                new Cell(Capability.EXECUTE_CONSUME, false),
                new Cell(Capability.EXECUTE_RECONCILE, false),
                new Cell(Capability.RECEIPT_SELECT, false),
                new Cell(Capability.RECEIPT_INSERT, false),
                new Cell(Capability.RECEIPT_UPDATE, false),
                new Cell(Capability.RECEIPT_DELETE, false),
                new Cell(Capability.RECEIPT_TRUNCATE, false)));
        matrix.put(
            "'" + p.ownerRole + "'", // schema owner / migration authority
            List.of(
                new Cell(Capability.SCHEMA_USAGE, true),
                new Cell(Capability.EXECUTE_CONSUME, true),
                new Cell(Capability.EXECUTE_RECONCILE, true),
                new Cell(Capability.RECEIPT_SELECT, true),
                new Cell(Capability.RECEIPT_INSERT, true),
                new Cell(Capability.RECEIPT_UPDATE, true), // privilege exists; the trigger still blocks the DML
                new Cell(Capability.RECEIPT_DELETE, true), // privilege exists; the trigger still blocks the DML
                new Cell(Capability.RECEIPT_TRUNCATE, true)));
        matrix.put(
            "'public'",
            List.of(
                new Cell(Capability.SCHEMA_USAGE, false),
                new Cell(Capability.EXECUTE_CONSUME, false), // explicit REVOKE ALL ... FROM PUBLIC (V006)
                new Cell(Capability.EXECUTE_RECONCILE, false), // explicit REVOKE ALL ... FROM PUBLIC (V007)
                new Cell(Capability.RECEIPT_SELECT, false),
                new Cell(Capability.RECEIPT_INSERT, false),
                new Cell(Capability.RECEIPT_UPDATE, false),
                new Cell(Capability.RECEIPT_DELETE, false),
                new Cell(Capability.RECEIPT_TRUNCATE, false)));
        matrix.put(
            "'" + foreign + "'", // an unrelated sibling-context-shaped role — zero grants
            List.of(
                new Cell(Capability.SCHEMA_USAGE, false),
                new Cell(Capability.EXECUTE_CONSUME, false),
                new Cell(Capability.EXECUTE_RECONCILE, false),
                new Cell(Capability.RECEIPT_SELECT, false),
                new Cell(Capability.RECEIPT_INSERT, false),
                new Cell(Capability.RECEIPT_UPDATE, false),
                new Cell(Capability.RECEIPT_DELETE, false),
                new Cell(Capability.RECEIPT_TRUNCATE, false)));

        int cellsChecked = 0;
        for (Map.Entry<String, List<Cell>> role : matrix.entrySet()) {
          for (Cell cell : role.getValue()) {
            String sql = "SELECT " + String.format(cell.capability().probeTemplate, role.getKey());
            Boolean actual = owner.sql(sql).query(Boolean.class).single();
            assertThat(Boolean.TRUE.equals(actual))
                .as("role %s, capability %s", role.getKey(), cell.capability())
                .isEqualTo(cell.expected());
            cellsChecked++;
          }
        }
        assertThat(cellsChecked).as("every declared matrix cell was actually checked").isEqualTo(40);
      } finally {
        PostgresSupport.execIgnore("DROP ROLE IF EXISTS " + foreign);
      }
    }
  }
}
