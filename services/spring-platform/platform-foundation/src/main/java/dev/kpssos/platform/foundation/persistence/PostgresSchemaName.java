package dev.kpssos.platform.foundation.persistence;

import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * SQL-safe handling of a PostgreSQL schema name for a {@link ContextBoundDataSource}
 * connection-init {@code SET search_path} (Wave 2 W2-B remediation —
 * W2_B_SCHEMA_CONFIGURATION_CONFLICT hardening of the search_path construction).
 *
 * <p>{@link #requireSafe} accepts ONLY a plain unqualified identifier
 * ({@code ^[a-z_][a-z0-9_]*$}, ≤ 63 bytes, not a reserved word); {@link #searchPathLiteral}
 * emits a double-quoted identifier so it can only ever be one schema name — a value carrying
 * {@code ,} / {@code ;} / whitespace / quotes is rejected before it reaches SQL, and a
 * legitimate name is still quoted defence-in-depth.
 */
public final class PostgresSchemaName {

  private static final Pattern PLAIN_IDENTIFIER = Pattern.compile("^[a-z_][a-z0-9_]*$");
  private static final int MAX_IDENTIFIER_BYTES = 63; // PostgreSQL NAMEDATALEN - 1

  /** A small deny-list of words that must never be a bounded-context schema name. */
  private static final Set<String> RESERVED =
      Set.of("public", "pg_catalog", "pg_temp", "pg_toast", "information_schema", "current_schema", "current_user");

  private PostgresSchemaName() {}

  /**
   * @param schema the configured schema name
   * @param contextLabel a sanitised label for the error message (never a URL / credential)
   * @return {@code schema} unchanged when it is a safe plain identifier
   * @throws PlatformConfigurationException otherwise
   */
  public static String requireSafe(String schema, String contextLabel) {
    if (schema == null || schema.isBlank()) {
      throw new PlatformConfigurationException(contextLabel + " requires a schema name");
    }
    String value = schema.strip();
    if (value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_IDENTIFIER_BYTES
        || !PLAIN_IDENTIFIER.matcher(value).matches()
        || RESERVED.contains(value.toLowerCase(Locale.ROOT))) {
      throw new PlatformConfigurationException(
          contextLabel
              + " schema name is not a safe plain identifier (expected ^[a-z_][a-z0-9_]*$,"
              + " ≤ 63 bytes, not a reserved schema).");
    }
    return value;
  }

  /** A double-quoted identifier literal for {@code SET search_path TO <literal>}. */
  public static String searchPathLiteral(String safeSchema) {
    // requireSafe already forbids a quote; escape defensively anyway (SQL identifier quoting).
    return '"' + safeSchema.replace("\"", "\"\"") + '"';
  }
}
