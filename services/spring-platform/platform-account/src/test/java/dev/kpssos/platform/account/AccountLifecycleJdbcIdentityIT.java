package dev.kpssos.platform.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the Account Lifecycle bounded datasource identity cannot be
 * overridden by a JDBC-URL query property (Wave 2 W2-B — W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT).
 * pgjdbc gives a URL property higher effective precedence than a programmatic one, so a URL
 * carrying {@code user} / {@code password} / {@code options} / an SSL / override property is
 * rejected before the pool (and any physical connection) exists. Ordinary URLs are preserved.
 */
class AccountLifecycleJdbcIdentityIT {

  private ContextBoundDataSource.Spec spec(String url) {
    return new ContextBoundDataSource.Spec(
        "account-lifecycle",
        url,
        AccountLifecycleProvisioning.SCHEMA,
        AccountLifecycleProvisioning.RUNTIME_ROLE,
        AccountLifecycleProvisioning.RUNTIME_PW,
        2);
  }

  @Test
  void aUrlCarryingAnIdentityOrSecurityPropertyIsRejected() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String base = p.adminUrl.contains("?") ? p.adminUrl + "&" : p.adminUrl + "?";
      for (String hostile :
          new String[] {
            base + "user=someone_else",
            base + "password=hunter2",
            base + "USER=someone_else", // case variant (defence in depth)
            base + "%75ser=someone_else", // url-encoded 'user'
            base + "options=-c%20search_path%3Dpublic",
            base + "sslfactory=org.evil.Factory",
            base + "socketFactory=org.evil.Sock",
            base + "authenticationPluginClassName=org.evil.Auth",
            base + "sslmode=disable",
            base + "gssEncMode=disable"
          }) {
        assertThatThrownBy(() -> ContextBoundDataSource.create(spec(hostile)))
            .as("hostile URL property: %s", hostile)
            .isInstanceOf(PlatformConfigurationException.class)
            .satisfies(
                e -> {
                  assertThat(e.getMessage()).doesNotContain("jdbc:postgresql");
                  assertThat(e.getMessage()).doesNotContain("hunter2");
                  assertThat(e.getMessage()).doesNotContain("someone_else");
                });
      }
    }
  }

  @Test
  void anOrdinaryUrlIsPreservedAndConnectsAsTheConfiguredRole() {
    try (AccountLifecycleProvisioning p = AccountLifecycleProvisioning.migrated()) {
      String base = p.adminUrl.contains("?") ? p.adminUrl + "&" : p.adminUrl + "?";
      // ApplicationName / currentSchema / prepareThreshold are ordinary tuning knobs.
      try (ContextBoundDataSource ds =
          ContextBoundDataSource.create(spec(base + "ApplicationName=kpss-acct-it&prepareThreshold=0"))) {
        assertThat(ds.jdbc().sql("SELECT current_user").query(String.class).single())
            .isEqualTo(AccountLifecycleProvisioning.RUNTIME_ROLE);
      }
      assertThatCode(() -> ContextBoundDataSource.create(spec(p.adminUrl)).close())
          .doesNotThrowAnyException();
    }
  }

  @Test
  void theReservedBoundContextSetIncludesTheTimeoutIdentityAndSecurityProperties() {
    assertThat(
            dev.kpssos.platform.foundation.persistence.PostgresJdbcUrlSafety.RESERVED_BOUND_CONTEXT_PROPERTIES)
        .contains(
            "connectTimeout", "socketTimeout", "user", "password", "options", "sslfactory", "sslmode",
            "socketFactory", "authenticationPluginClassName", "gssEncMode");
  }
}
