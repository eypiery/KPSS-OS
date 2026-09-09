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

  private PostgresJdbcUrlSafety() {}

  /**
   * @param jdbcUrl the configured JDBC URL (may be {@code null} / blank — then a no-op)
   * @param configSource a sanitised label for the config key / env var (NOT the URL)
   * @param typedConfigHint the platform config key(s) an operator should use instead
   * @throws PlatformConfigurationException if the URL query carries a reserved timeout property
   */
  public static void requireNoReservedTimeoutProperties(
      String jdbcUrl, String configSource, String typedConfigHint) {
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
      for (String reserved : RESERVED_TIMEOUT_PROPERTIES) {
        if (reserved.equalsIgnoreCase(name)) {
          throw new PlatformConfigurationException(
              configSource
                  + " contains the reserved pgjdbc property '"
                  + reserved
                  + "'. connect/socket timeouts are a foundation-owned safety control and the"
                  + " JDBC URL must not override them — configure "
                  + typedConfigHint
                  + " instead.");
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
