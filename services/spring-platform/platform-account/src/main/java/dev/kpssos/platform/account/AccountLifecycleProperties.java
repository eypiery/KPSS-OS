package dev.kpssos.platform.account;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Account Lifecycle context configuration ({@code kpss.platform.account.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline the foundation uses for the event backbone). Absent = the context is not active
 * and contributes no readiness check — a foundation-only deployment or integration test is
 * unaffected.
 *
 * <p>Provider-neutral: no host is hard-coded, no secret is committed. The datastore identity
 * is the context's OWN non-privileged runtime role (§M28); it authenticates as that role and
 * pins {@code search_path} to its OWN schema. It is NOT the foundation runtime DataSource and
 * NOT a schema owner.
 */
@ConfigurationProperties(prefix = "kpss.platform.account")
public record AccountLifecycleProperties(Datasource datasource, Deletion deletion) {

  public AccountLifecycleProperties {
    datasource = datasource != null ? datasource : new Datasource(null, null, null, "account_lifecycle", 4, 10, 30);
    deletion = deletion != null ? deletion : new Deletion(AccountDeletionGracePeriod.DEFAULT_DAYS);
  }

  public boolean isConfigured() {
    return datasource != null && datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  /**
   * The Account Lifecycle runtime datastore boundary. {@code role} is the context's own
   * non-privileged application role — DML on its own two tables only, and on the audit
   * transition table only {@code SELECT} + {@code INSERT}. {@code schema} defaults to the
   * canonical {@code account_lifecycle} name (M28 does not lock one; it is documented in
   * {@code platform-account/README.md}).
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("account_lifecycle") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}

  /**
   * The deletion lifecycle (owner decision W2-OWN-5, decided 2026-11-11 by delegated owner authority).
   * {@code grace-period-days} defaults to 30 and must be an integer in 1..365: anything else fails the binding, so the
   * context (and the application) refuses to start rather than run with a shortened, disabled or unbounded window.
   */
  public record Deletion(@DefaultValue("30") int gracePeriodDays) {

    public Deletion {
      new AccountDeletionGracePeriod(gracePeriodDays); // fail closed at bind time
    }

    public AccountDeletionGracePeriod gracePeriod() {
      return new AccountDeletionGracePeriod(gracePeriodDays);
    }
  }
}
