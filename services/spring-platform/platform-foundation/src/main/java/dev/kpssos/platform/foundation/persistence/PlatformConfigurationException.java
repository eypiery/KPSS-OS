package dev.kpssos.platform.foundation.persistence;

/**
 * A fail-closed configuration error raised during context creation, before any network
 * I/O. Distinct from the HTTP-mapped {@code dev.kpssos.platform.foundation.error} family:
 * this aborts application startup rather than shaping a client response. Its message is
 * sanitised — it never carries a JDBC URL, a credential or a query string.
 */
public class PlatformConfigurationException extends IllegalStateException {

  public PlatformConfigurationException(String message) {
    super(message);
  }
}
