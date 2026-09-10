package dev.kpssos.platform.foundation.persistence;

import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Set;

/**
 * The narrow PostgreSQL JDBC-URL safety check for the Spring foundation (§M9.6 JDBC-URL
 * timeout-precedence remediation).
 *
 * <p>Foundation-owned finite {@code connectTimeout} / {@code socketTimeout} are validated,
 * clamped and applied as pgjdbc driver properties. But pgjdbc gives a value embedded in the
 * JDBC URL query string <b>higher effective precedence</b> than a programmatically-supplied
 * property — so {@code ...?socketTimeout=0} silently defeats the bound and the physical
 * connection blocks forever while Hikari still reports the finite value.
 *
 * <p>This class removes that ambiguity by <b>failing closed</b>: a JDBC URL used by the
 * foundation (the dedicated migration URL and the runtime URL) may not carry
 * {@code connectTimeout} or {@code socketTimeout} as a query property. Every other pgjdbc
 * URL property ({@code sslmode}, {@code ApplicationName}, {@code currentSchema}, …) is
 * untouched. There is exactly one source of truth for those two timeouts: the platform
 * timeout configuration.
 *
 * <p>Tokenisation mirrors pgjdbc's own {@code Driver.parseURL} — split the query on
 * {@code &}, split each token at the first {@code =}, then {@code URLDecoder.decode} the
 * name (UTF-8, {@code +} → space) — so an encoded or duplicated parameter cannot slip past.
 * Matching is case-insensitive (defence in depth; pgjdbc itself is case-sensitive here).
 */
public final class PostgresJdbcUrlSafety {

  /** pgjdbc query properties the foundation reserves — a URL may not set these. */
  public static final Set<String> RESERVED_TIMEOUT_PROPERTIES = Set.of("connectTimeout", "socketTimeout");

  /**
   * pgjdbc query properties a BOUND-CONTEXT datasource URL may not set (Wave 2 W2-B —
   * W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT). pgjdbc gives a URL query property higher
   * effective precedence than a programmatically-supplied one, so a URL carrying any of
   * these could silently replace the context's explicitly-supplied security identity or
   * connection-security policy. Matched case-insensitively (pgjdbc's own matching is
   * case-sensitive; this is defence in depth). Ordinary tuning properties
   * ({@code ApplicationName}, {@code currentSchema}, {@code sslmode}=verify-full upgrades via
   * platform config, …) are untouched.
   *
   * <ul>
   *   <li><b>identity</b> — {@code user}, {@code password};
   *   <li><b>connection-security policy</b> — {@code ssl}, {@code sslmode}, {@code sslfactory},
   *       {@code sslfactoryarg}, {@code sslpassword}, {@code sslkey}, {@code sslcert},
   *       {@code sslrootcert}, {@code sslhostnameverifier}, {@code sslpasswordcallback},
   *       {@code gssEncMode}, {@code gsslib}, {@code jaasApplicationName},
   *       {@code kerberosServerName}, {@code sspiServiceClass};
   *   <li><b>override vectors</b> — {@code options} (sets arbitrary server GUCs, incl.
   *       {@code search_path}), {@code socketFactory}, {@code socketFactoryArg},
   *       {@code authenticationPluginClassName}, {@code sslResponseTimeout}.
   * </ul>
   */
  public static final Set<String> RESERVED_BOUND_CONTEXT_PROPERTIES;

  static {
    java.util.Set<String> reserved = new java.util.HashSet<>(RESERVED_TIMEOUT_PROPERTIES);
    reserved.addAll(
        Set.of(
            "user",
            "password",
            "ssl",
            "sslmode",
            "sslfactory",
            "sslfactoryarg",
            "sslpassword",
            "sslpasswordcallback",
            "sslkey",
            "sslcert",
            "sslrootcert",
            "sslhostnameverifier",
            "sslResponseTimeout",
            "gssEncMode",
            "gsslib",
            "jaasApplicationName",
            "kerberosServerName",
            "sspiServiceClass",
            "options",
            "socketFactory",
            "socketFactoryArg",
            "authenticationPluginClassName"));
    RESERVED_BOUND_CONTEXT_PROPERTIES = Set.copyOf(reserved);
  }

  private PostgresJdbcUrlSafety() {}

  /**
   * @param jdbcUrl the configured JDBC URL (may be {@code null} / blank — then a no-op)
   * @param configSource a sanitised label for the config key / env var (NOT the URL)
   * @param typedConfigHint the platform config key(s) an operator should use instead
   * @throws PlatformConfigurationException if the URL query carries a reserved timeout property
   */
  public static void requireNoReservedTimeoutProperties(
      String jdbcUrl, String configSource, String typedConfigHint) {
    forbidQueryProperties(
        jdbcUrl,
        RESERVED_TIMEOUT_PROPERTIES,
        configSource,
        "connect/socket timeouts are a foundation-owned safety control and the JDBC URL must"
            + " not override them — configure " + typedConfigHint + " instead.");
  }

  /**
   * Fail closed if a BOUND-CONTEXT datasource JDBC URL carries a query property that could
   * materially override the context's explicitly-supplied security identity or
   * connection-security policy (Wave 2 W2-B — W2_B_JDBC_IDENTITY_PRECEDENCE_CONFLICT). An
   * ordinary URL (host / port / db name / {@code ApplicationName} / {@code currentSchema} /
   * …) is preserved.
   *
   * @param jdbcUrl the configured context JDBC URL (may be {@code null} / blank — a no-op)
   * @param configSource a sanitised label for the config key (NOT the URL / credential)
   */
  public static void requireNoBoundContextIdentityOverride(String jdbcUrl, String configSource) {
    forbidQueryProperties(
        jdbcUrl,
        RESERVED_BOUND_CONTEXT_PROPERTIES,
        configSource,
        "a bounded context's DB identity, timeouts and connection-security policy come from"
            + " its own explicit context configuration — the JDBC URL must not carry"
            + " credentials or security/override properties.");
  }

  private static void forbidQueryProperties(
      String jdbcUrl, Set<String> reservedProperties, String configSource, String remedy) {
    if (jdbcUrl == null || jdbcUrl.isBlank()) {
      return;
    }
    String url = jdbcUrl.strip();
    if (!url.regionMatches(true, 0, "jdbc:postgresql", 0, "jdbc:postgresql".length())) {
      return; // the foundation is PostgreSQL-only; a non-pg URL is not this check's concern
    }
    int queryStart = url.indexOf('?');
    if (queryStart < 0 || queryStart == url.length() - 1) {
      return;
    }
    for (String token : url.substring(queryStart + 1).split("&")) {
      if (token.isEmpty()) {
        continue;
      }
      int eq = token.indexOf('=');
      String rawName = eq >= 0 ? token.substring(0, eq) : token;
      String name = decode(rawName).strip();
      for (String reserved : reservedProperties) {
        if (reserved.equalsIgnoreCase(name)) {
          throw new PlatformConfigurationException(
              configSource + " contains the reserved pgjdbc property '" + reserved + "'. " + remedy);
        }
      }
    }
  }

  private static String decode(String raw) {
    try {
      return URLDecoder.decode(raw, StandardCharsets.UTF_8);
    } catch (IllegalArgumentException malformed) {
      // a malformed %-escape — pgjdbc would reject the URL too; be conservative and
      // compare the raw (lower-cased) token so an obfuscated attempt still fails closed.
      return raw.toLowerCase(Locale.ROOT);
    }
  }
}
