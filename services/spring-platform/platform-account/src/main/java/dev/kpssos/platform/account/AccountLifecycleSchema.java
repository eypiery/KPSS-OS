package dev.kpssos.platform.account;

import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;

/**
 * The Account Lifecycle context is IMMUTABLY bound to one PostgreSQL schema
 * (Wave 2 W2-B remediation — W2_B_SCHEMA_CONFIGURATION_CONFLICT).
 *
 * <p>The canonical name is a compile-time constant: {@value #CANONICAL}. A configuration
 * property is retained only for framework compatibility (Spring binds
 * {@code kpss.platform.account.datasource.schema}); it is validated by EXACT EQUALITY to the
 * canonical name and any other value fails application startup. This is NOT a regex
 * sanitiser of an arbitrary schema value — the domain must never be able to point at
 * {@code public}, a sibling bounded-context schema, or an attacker-controlled schema
 * (§M28 "one SCHEMA + one ROLE per bounded context").
 */
public final class AccountLifecycleSchema {

  /** The one canonical Account Lifecycle schema (V003 {@code CREATE SCHEMA account_lifecycle}). */
  public static final String CANONICAL = "account_lifecycle";

  private AccountLifecycleSchema() {}

  /**
   * @param configured the value bound from configuration (may be {@code null} — the default)
   * @return {@link #CANONICAL}, always
   * @throws PlatformConfigurationException if {@code configured} is present and is anything
   *     other than exactly {@link #CANONICAL}
   */
  public static String requireCanonical(String configured) {
    if (configured == null || configured.equals(CANONICAL)) {
      return CANONICAL;
    }
    throw new PlatformConfigurationException(
        "the Account Lifecycle context is bound to the '"
            + CANONICAL
            + "' schema and that binding may not be changed by configuration. Unset"
            + " kpss.platform.account.datasource.schema (env"
            + " KPSS_PLATFORM_ACCOUNT_DATASOURCE_SCHEMA) or set it to exactly '"
            + CANONICAL
            + "'.");
  }
}
