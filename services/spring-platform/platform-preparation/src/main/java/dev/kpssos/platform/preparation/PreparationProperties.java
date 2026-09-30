package dev.kpssos.platform.preparation;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Preparation context configuration ({@code kpss.platform.preparation.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline the foundation, Account Lifecycle, Curriculum Registry and Exam Catalog all use).
 * Absent = the context is not active and contributes no readiness check.
 */
@ConfigurationProperties(prefix = "kpss.platform.preparation")
public record PreparationProperties(Datasource datasource) {

  public PreparationProperties {
    datasource = datasource != null ? datasource : new Datasource(null, null, null, "preparation", 4, 10, 30);
  }

  public boolean isConfigured() {
    return datasource != null && datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  /**
   * The Preparation runtime datastore boundary. {@code username} is the context's own
   * non-privileged application role — see V011 for its exact, least-privilege grants.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("preparation") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}
}
