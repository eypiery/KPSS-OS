package dev.kpssos.platform.examcatalog;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Exam Catalog context configuration ({@code kpss.platform.examcatalog.*}).
 *
 * <p>The context's beans are wired only when {@code datasource.jdbc-url} is present (the same
 * discipline the foundation, Account Lifecycle and Curriculum Registry all use). Absent = the
 * context is not active and contributes no readiness check.
 */
@ConfigurationProperties(prefix = "kpss.platform.examcatalog")
public record ExamCatalogProperties(Datasource datasource) {

  public ExamCatalogProperties {
    datasource = datasource != null ? datasource : new Datasource(null, null, null, "exam_catalog", 4, 10, 30);
  }

  public boolean isConfigured() {
    return datasource != null && datasource.jdbcUrl() != null && !datasource.jdbcUrl().isBlank();
  }

  /**
   * The Exam Catalog runtime datastore boundary. {@code role} is the context's own
   * non-privileged application role — SELECT + INSERT on its three exam-catalog tables (no
   * UPDATE/DELETE — immutable-on-publish), plus SELECT/INSERT/UPDATE on its own outbox table.
   */
  public record Datasource(
      String jdbcUrl,
      String username,
      String password,
      @DefaultValue("exam_catalog") String schema,
      @DefaultValue("4") int maxPoolSize,
      @DefaultValue("10") int connectTimeoutSeconds,
      @DefaultValue("30") int socketTimeoutSeconds) {}
}
