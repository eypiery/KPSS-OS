package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the Account Lifecycle context is IMMUTABLY bound to the
 * {@code account_lifecycle} schema (Wave 2 W2-B — W2_B_SCHEMA_CONFIGURATION_CONFLICT). A
 * configuration value other than exactly {@code account_lifecycle} fails closed; a value
 * that could inject into {@code SET search_path} is rejected before it reaches SQL; and even
 * with a perfect decoy table in {@code public} the reads resolve to {@code account_lifecycle}.
 */
class AccountLifecycleSchemaBindingIT {

  private AccountLifecycleProperties props(AccountLifecycleProvisioning p, String schema) {
    return new AccountLifecycleProperties(
        new AccountLifecycleProperties.Datasource(
            p.adminUrl,
            AccountLifecycleProvisioning.RUNTIME_ROLE,
            AccountLifecycleProvisioning.RUNTIME_PW,
            schema,
            4,
            10,
            30),
        null);
  }

  @Test
  void requireCanonicalAcceptsOnlyNullOrTheExactCanonicalName() {
    assertThat(AccountLifecycleSchema.requireCanonical(null)).isEqualTo("account_lifecycle");
    assertThat(AccountLifecycleSchema.requireCanonical("account_lifecycle")).isEqualTo("account_lifecycle");
    for (String hostile :
        new String[] {
          "public",
          "another_context",
          "account_lifecycle,public",
          "account_lifecycle;SELECT 1",
          "\"account_lifecycle\"",
          "Account_Lifecycle",
          " account_lifecycle ",
          "account_lifecycle\t"
        }) {
      assertThatThrownBy(() -> AccountLifecycleSchema.requireCanonical(hostile))
          .as("schema value '%s'", hostile)
          .isInstanceOf(PlatformConfigurationException.class);
    }
  }

  @Test
  void theModuleRefusesToConstructTheDatasourceForANonCanonicalSchema() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      AccountLifecycleModule module = new AccountLifecycleModule();
      for (String hostile :
          new String[] {"public", "another_context", "account_lifecycle, public", "account_lifecycle; SELECT 1"}) {
        assertThatThrownBy(() -> module.accountLifecycleDataSource(props(p, hostile)))
            .as("schema value '%s'", hostile)
            .isInstanceOf(PlatformConfigurationException.class)
            .satisfies(e -> assertThat(e.getMessage()).doesNotContain("jdbc:postgresql"));
      }
      // the canonical value constructs fine
      try (ContextBoundDataSource ds = module.accountLifecycleDataSource(props(p, "account_lifecycle"))) {
        assertThatCode(() -> ds.jdbc().sql("SELECT 1").query(Integer.class).single()).doesNotThrowAnyException();
      }
    }
  }

  @Test
  void theContextBoundDatasourceRejectsAnInjectionSchemaEvenIfTheModuleGuardIsBypassed() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      for (String hostile :
          new String[] {
            "account_lifecycle,public", "account_lifecycle; SELECT 1", "\"account_lifecycle\"", "public"
          }) {
        assertThatThrownBy(
                () ->
                    ContextBoundDataSource.create(
                        new ContextBoundDataSource.Spec(
                            "account-lifecycle",
                            p.adminUrl,
                            hostile,
                            AccountLifecycleProvisioning.RUNTIME_ROLE,
                            AccountLifecycleProvisioning.RUNTIME_PW,
                            2)))
            .as("schema value '%s'", hostile)
            .isInstanceOf(PlatformConfigurationException.class);
      }
    }
  }

  @Test
  void aPerfectDecoyTableInPublicIsNeverHit() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner
          .sql(
              "CREATE TABLE public.account_standing (user_id uuid PRIMARY KEY, standing text NOT NULL DEFAULT 'active',"
                  + " status_version bigint NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),"
                  + " updated_at timestamptz NOT NULL DEFAULT now())")
          .update();
      owner.sql("GRANT USAGE ON SCHEMA public TO " + AccountLifecycleProvisioning.RUNTIME_ROLE).update();
      owner
          .sql("GRANT SELECT, INSERT ON public.account_standing TO " + AccountLifecycleProvisioning.RUNTIME_ROLE)
          .update();

      try (ContextBoundDataSource ds = p.runtimeDataSource()) {
        PostgresAccountStandingRepository repo = new PostgresAccountStandingRepository(ds.dataSource());
        UUID user = UUID.randomUUID();
        repo.bootstrapActive(user, "bootstrap");

        assertThat(
                owner
                    .sql("SELECT count(*)::int FROM account_lifecycle.account_standing WHERE user_id = ?::uuid")
                    .param(user.toString())
                    .query(Integer.class)
                    .single())
            .as("the row landed in account_lifecycle")
            .isEqualTo(1);
        assertThat(owner.sql("SELECT count(*)::int FROM public.account_standing").query(Integer.class).single())
            .as("the public decoy stayed empty")
            .isZero();
      }
    }
  }
}
